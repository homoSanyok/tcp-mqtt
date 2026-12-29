package main

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
	"time"

	mqtt "github.com/eclipse/paho.mqtt.golang"
)

const (
	connectTimeout          = 10 * time.Second
	defaultBrokerPort       = "1883"
	defaultTLSBrokerPort    = "8883"
	maxTopicSize            = 65535
	mqttVersion311          = 4
	mqttQoS                 = 1
	mqttAckTimeout          = 10 * time.Second
	disconnectQuiesceMillis = 250
)

type mqttConfig struct {
	Broker   string `json:"broker"`
	ClientID string `json:"clientId"`
	Username string `json:"username"`
	Password string `json:"password"`
	BrokerCA []byte `json:"brokerCA"`
}

type mqttBroker struct {
	address   string
	tlsConfig *tls.Config
}

type mqttSession struct {
	client              mqtt.Client
	socket              *webSocketSession
	reportBrokerFailure func(string)
}

func (s *mqttSession) isConnected() bool {
	return s.socket != nil && s.socket.isOpen() && (s.client == nil || s.client.IsConnectionOpen())
}

func (s *mqttSession) connect(cfg mqttConfig, tlsConfig *webSocketTLSConfig, bridgeOnly bool, origins originAllowlist) error {
	if s.isConnected() {
		return errors.New("an MQTT connection is already open")
	}
	if !bridgeOnly && cfg.ClientID == "" {
		return errors.New("clientId is required")
	}
	if bridgeOnly && len(cfg.ClientID) > maxMQTTConnectField {
		return errors.New("MQTT client ID must fit in 65535 bytes")
	}

	brokerURL, err := url.Parse(cfg.Broker)
	if err != nil || (brokerURL.Scheme != "tcp" && brokerURL.Scheme != "tls") || brokerURL.Hostname() == "" ||
		brokerURL.User != nil || brokerURL.Path != "" || brokerURL.ForceQuery ||
		brokerURL.RawQuery != "" || brokerURL.Fragment != "" {
		return errors.New("broker must be a tcp://host[:port] or tls://host[:port] address")
	}
	host := brokerURL.Hostname()
	port := brokerURL.Port()
	var brokerTLS *tls.Config
	if brokerURL.Scheme == "tls" {
		brokerTLS, err = newBrokerTLSConfig(host, cfg.BrokerCA)
		if err != nil {
			return err
		}
		if port == "" {
			port = defaultTLSBrokerPort
		}
	} else if cfg.BrokerCA != nil {
		return errors.New("a broker certificate requires TLS")
	}
	if port == "" {
		port = defaultBrokerPort
	}
	brokerURL.Host = net.JoinHostPort(host, port)
	broker := mqttBroker{address: brokerURL.Host, tlsConfig: brokerTLS}
	s.disconnect()
	if bridgeOnly {
		// The web client sends the MQTT CONNECT after the bridge starts.
		// Verify the transport before reporting the bridge as ready.
		if err := broker.probe(context.Background()); err != nil {
			return fmt.Errorf("connect to MQTT broker: %w", err)
		}
	}

	socket, err := startWebSocket(broker, tlsConfig, bridgeOnly, cfg.ClientID, origins, s.reportBrokerFailure)
	if err != nil {
		return err
	}
	if bridgeOnly {
		s.socket = socket
		return nil
	}

	opts := mqttOptions(brokerURL, cfg)
	if brokerTLS != nil {
		opts.SetTLSConfig(brokerTLS)
	}
	opts.SetDefaultPublishHandler(socket.forward)
	opts.SetConnectionLostHandler(func(_ mqtt.Client, err error) {
		socket.failBroker(err)
	})

	client, err := dialMQTT(opts)
	if err != nil {
		socket.close()
		return err
	}
	if err := socket.activate(client); err != nil {
		socket.close()
		client.Disconnect(disconnectQuiesceMillis)
		return err
	}

	s.client = client
	s.socket = socket
	return nil
}

func newBrokerTLSConfig(host string, certificateData []byte) (*tls.Config, error) {
	config := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	if certificateData == nil {
		return config, nil
	}
	config.RootCAs = x509.NewCertPool()
	if !config.RootCAs.AppendCertsFromPEM(certificateData) {
		certificate, err := x509.ParseCertificate(certificateData)
		if err != nil {
			return nil, errors.New("choose a valid X.509 broker certificate in PEM or DER format")
		}
		config.RootCAs.AddCert(certificate)
	}
	return config, nil
}

func (b mqttBroker) dial(ctx context.Context) (net.Conn, error) {
	dialer := &net.Dialer{Timeout: connectTimeout}
	if b.tlsConfig == nil {
		return dialer.DialContext(ctx, "tcp", b.address)
	}
	secureDialer := tls.Dialer{NetDialer: dialer, Config: b.tlsConfig}
	conn, err := secureDialer.DialContext(ctx, "tcp", b.address)
	if err == nil {
		return conn, nil
	}
	var unknownAuthority x509.UnknownAuthorityError
	if errors.As(err, &unknownAuthority) {
		if b.tlsConfig.RootCAs == nil {
			return nil, errors.New("the system does not trust the broker certificate. Choose the broker's CA certificate in Connection settings")
		}
		return nil, errors.New("the selected certificate could not verify the broker's certificate chain")
	}
	return nil, fmt.Errorf("TLS connection failed: %w", err)
}

func (b mqttBroker) probe(ctx context.Context) error {
	conn, err := b.dial(ctx)
	if err != nil {
		return err
	}
	_ = conn.Close()
	return nil
}

func mqttOptions(broker *url.URL, cfg mqttConfig) *mqtt.ClientOptions {
	opts := mqtt.NewClientOptions()
	opts.AddBroker(broker.String())
	opts.SetClientID(cfg.ClientID)
	opts.SetUsername(cfg.Username)
	opts.SetPassword(cfg.Password)
	opts.SetProtocolVersion(mqttVersion311)
	opts.SetConnectTimeout(connectTimeout)
	opts.SetAutoReconnect(false)
	return opts
}

func dialMQTT(opts *mqtt.ClientOptions) (mqtt.Client, error) {
	client := mqtt.NewClient(opts)
	token := client.Connect()
	token.Wait()
	if err := token.Error(); err != nil {
		return nil, fmt.Errorf("connect to MQTT broker: %w", err)
	}
	return client, nil
}

func publish(client mqtt.Client, topic, payload string) error {
	if client == nil || !client.IsConnectionOpen() {
		return errors.New("connect to an MQTT broker before publishing")
	}
	if topic == "" || len(topic) > maxTopicSize || strings.ContainsAny(topic, "+#\x00") {
		return errors.New("invalid MQTT topic name")
	}

	token := client.Publish(topic, mqttQoS, false, payload)
	if !token.WaitTimeout(mqttAckTimeout) {
		return errors.New("timed out waiting for MQTT publish confirmation")
	}
	if err := token.Error(); err != nil {
		return fmt.Errorf("publish to MQTT topic %q: %w", topic, err)
	}
	return nil
}

func updateSubscription(client mqtt.Client, command, filter string) error {
	if filter == "" || len(filter) > maxTopicSize || strings.ContainsRune(filter, '\x00') {
		return errors.New("invalid MQTT topic filter")
	}
	levels := strings.Split(filter, "/")
	for i, level := range levels {
		if strings.ContainsAny(level, "+#") && level != "+" && (level != "#" || i != len(levels)-1) {
			return errors.New("invalid MQTT topic filter")
		}
	}

	var token mqtt.Token
	if command == "subscribe" {
		token = client.Subscribe(filter, mqttQoS, nil)
	} else {
		token = client.Unsubscribe(filter)
	}
	if !token.WaitTimeout(mqttAckTimeout) {
		return fmt.Errorf("timed out waiting for MQTT %s confirmation", command)
	}
	if err := token.Error(); err != nil {
		return fmt.Errorf("%s MQTT topic %q: %w", command, filter, err)
	}
	if subscription, ok := token.(*mqtt.SubscribeToken); ok {
		for _, grantedQoS := range subscription.Result() {
			if grantedQoS == 0x80 {
				return fmt.Errorf("MQTT broker rejected subscription to %q", filter)
			}
		}
	}
	return nil
}

func (s *mqttSession) disconnect() {
	if s.socket != nil {
		s.socket.close()
		s.socket = nil
	}
	if s.client != nil {
		s.client.Disconnect(disconnectQuiesceMillis)
		s.client = nil
	}
}
