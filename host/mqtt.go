package main

import (
	"context"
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
	if bridgeOnly {
		if err := cfg.validateConnectFields(); err != nil {
			return err
		}
	}

	broker, err := url.Parse(cfg.Broker)
	if err != nil || broker.Scheme != "tcp" || broker.Hostname() == "" ||
		broker.User != nil || broker.Path != "" || broker.ForceQuery ||
		broker.RawQuery != "" || broker.Fragment != "" {
		return errors.New("broker must be a tcp://host[:port] address")
	}
	if broker.Port() == "" {
		broker.Host = net.JoinHostPort(broker.Hostname(), defaultBrokerPort)
	}
	s.disconnect()
	if bridgeOnly {
		// The web client sends the MQTT CONNECT after the bridge starts.
		// Check the broker's TCP address before reporting the bridge as ready.
		if err := probeBroker(context.Background(), broker.Host); err != nil {
			return fmt.Errorf("connect to MQTT broker: %w", err)
		}
	}

	socket, err := startWebSocket(broker.Host, tlsConfig, bridgeOnly, cfg, origins, s.reportBrokerFailure)
	if err != nil {
		return err
	}
	if bridgeOnly {
		s.socket = socket
		return nil
	}

	opts := mqttOptions(broker, cfg)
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

func probeBroker(ctx context.Context, address string) error {
	dialer := net.Dialer{Timeout: connectTimeout}
	conn, err := dialer.DialContext(ctx, "tcp", address)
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
