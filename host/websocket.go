package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	mqtt "github.com/eclipse/paho.mqtt.golang"
	"github.com/gorilla/websocket"
)

const (
	webSocketPath      = "/mqtt"
	webSocketTimeout   = 5 * time.Second
	webSocketQueueSize = 32
)

type webSocketSession struct {
	server              *http.Server
	url                 string
	secureURL           string
	token               string
	broker              mqttBroker
	clientIDOverride    string
	allowedOrigins      originAllowlist
	traffic             mqttTraffic
	messages            mqttMessageLog
	reportBrokerFailure func(string)
	stopBrokerMonitor   context.CancelFunc

	mu          sync.Mutex
	client      mqtt.Client
	peer        *webSocketPeer
	tunnels     map[*mqttTunnel]struct{}
	brokerError string
	ready       bool
	closed      bool
}

type webSocketTLSConfig struct {
	CertFile string `json:"certFile"`
	KeyFile  string `json:"keyFile"`
}

type webSocketPeer struct {
	conn      *websocket.Conn
	outbox    chan any
	done      chan struct{}
	closeOnce sync.Once
}

type webSocketEvent struct {
	Type    string `json:"type"`
	Topic   string `json:"topic"`
	Payload string `json:"payload"`
}

type originAllowlist map[string]struct{}

func newOriginAllowlist(origins []string) (originAllowlist, error) {
	allowed := make(originAllowlist, len(origins))
	for _, origin := range origins {
		if parseWebOrigin(origin) == nil {
			return nil, fmt.Errorf("invalid allowed WebSocket origin %q", origin)
		}
		allowed[origin] = struct{}{}
	}
	return allowed, nil
}

func parseWebOrigin(origin string) *url.URL {
	site, err := url.Parse(origin)
	if err != nil || (site.Scheme != "http" && site.Scheme != "https") ||
		site.Hostname() == "" || strings.ContainsAny(site.Host, "*,") || origin != site.Scheme+"://"+site.Host {
		return nil
	}
	return site
}

func (origins originAllowlist) allows(r *http.Request) bool {
	values := r.Header.Values("Origin")
	if len(values) != 1 {
		return false
	}
	origin := values[0]
	if _, allowed := origins[origin]; allowed {
		return true
	}
	site := parseWebOrigin(origin)
	if site == nil {
		return false
	}
	host := site.Hostname()
	if host != "localhost" && host != "127.0.0.1" {
		return false
	}
	if site.Host == host {
		return true
	}
	port, err := strconv.ParseUint(site.Port(), 10, 16)
	return err == nil && site.Host == net.JoinHostPort(host, strconv.FormatUint(port, 10))
}

func startWebSocket(broker mqttBroker, config *webSocketTLSConfig, bridgeOnly bool, clientIDOverride string, origins originAllowlist, reportBrokerFailure func(string)) (*webSocketSession, error) {
	tlsConfig, secureHost, err := loadWebSocketTLS(config)
	if err != nil {
		return nil, err
	}

	if bridgeOnly && tlsConfig == nil {
		return nil, errors.New("the local WebSocket listener requires TLS")
	}
	listener, err := listenForWebSocket(broker.address, bridgeOnly)
	if err != nil {
		return nil, fmt.Errorf("listen for WebSocket connections: %w", err)
	}

	session := &webSocketSession{
		broker:              broker,
		allowedOrigins:      origins,
		ready:               bridgeOnly,
		tunnels:             make(map[*mqttTunnel]struct{}),
		reportBrokerFailure: reportBrokerFailure,
	}
	if bridgeOnly {
		session.clientIDOverride = clientIDOverride
		port := strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)
		session.secureURL = "wss://" + net.JoinHostPort(secureHost, port)
		listener = tls.NewListener(listener, tlsConfig)
	} else {
		session.token = rand.Text()
		endpoint := webSocketPath + "?token=" + session.token
		session.url = "ws://" + listener.Addr().String() + endpoint
		if tlsConfig != nil {
			port := strconv.Itoa(listener.Addr().(*net.TCPAddr).Port)
			session.secureURL = "wss://" + net.JoinHostPort(secureHost, port) + endpoint
			listener = &webSocketListener{Listener: listener, tlsConfig: tlsConfig}
		}
	}
	session.server = &http.Server{
		Handler:           http.HandlerFunc(session.serveHTTP),
		ReadHeaderTimeout: webSocketTimeout,
	}
	if bridgeOnly {
		ctx, cancel := context.WithCancel(context.Background())
		session.stopBrokerMonitor = cancel
		go session.monitorIdleBroker(ctx)
	}
	go func() {
		_ = session.server.Serve(listener)
		session.close()
	}()
	return session, nil
}

func (s *webSocketSession) monitorIdleBroker(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.mu.Lock()
			idle := len(s.tunnels) == 0
			s.mu.Unlock()
			if !idle {
				continue
			}
			if err := s.broker.probe(ctx); err != nil {
				if ctx.Err() == nil {
					s.failBroker(err)
				}
				return
			}
		}
	}
}

func loadWebSocketTLS(config *webSocketTLSConfig) (*tls.Config, string, error) {
	if config == nil {
		return nil, "", nil
	}
	if !filepath.IsAbs(config.CertFile) || !filepath.IsAbs(config.KeyFile) {
		return nil, "", errors.New("WSS requires absolute paths to the certificate and key")
	}
	certificate, err := tls.LoadX509KeyPair(config.CertFile, config.KeyFile)
	if err != nil {
		return nil, "", fmt.Errorf("load WSS certificate and key: %w", err)
	}
	leaf, err := x509.ParseCertificate(certificate.Certificate[0])
	if err != nil {
		return nil, "", fmt.Errorf("read WSS certificate: %w", err)
	}
	now := time.Now()
	if now.Before(leaf.NotBefore) || now.After(leaf.NotAfter) {
		return nil, "", errors.New("WSS certificate is expired or not yet valid")
	}
	host := "127.0.0.1"
	if leaf.VerifyHostname(host) != nil {
		host = "localhost"
		if leaf.VerifyHostname(host) != nil {
			return nil, "", errors.New("WSS certificate must be valid for 127.0.0.1 or localhost")
		}
	}
	return &tls.Config{
		Certificates: []tls.Certificate{certificate},
		MinVersion:   tls.VersionTLS12,
		NextProtos:   []string{"http/1.1"},
	}, host, nil
}

func (s *webSocketSession) isOpen() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return !s.closed
}

func (s *webSocketSession) activate(client mqtt.Client) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return errors.New("WebSocket server closed during MQTT connection")
	}
	if !client.IsConnectionOpen() {
		return errors.New("MQTT connection closed during setup")
	}
	s.client = client
	s.ready = true
	return nil
}

func (s *webSocketSession) serveHTTP(w http.ResponseWriter, r *http.Request) {
	if s.token == "" {
		if !websocket.IsWebSocketUpgrade(r) {
			http.Error(w, "WebSocket upgrade required", http.StatusUpgradeRequired)
			return
		}
		s.serveMQTT(w, r)
		return
	}
	if r.URL.Path != webSocketPath {
		http.NotFound(w, r)
		return
	}
	if subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("token")), []byte(s.token)) != 1 {
		http.Error(w, "invalid WebSocket token", http.StatusForbidden)
		return
	}
	protocols := websocket.Subprotocols(r)
	if slices.Contains(protocols, "mqtt") || slices.Contains(protocols, "mqttv3.1") {
		s.serveMQTT(w, r)
		return
	}

	peer, client := s.accept(w, r)
	if peer == nil {
		return
	}
	defer func() {
		peer.close()
		s.mu.Lock()
		s.peer = nil
		s.mu.Unlock()
	}()

	go peer.writeMessages()
	peer.readCommands(client)
}

func (s *webSocketSession) accept(w http.ResponseWriter, r *http.Request) (*webSocketPeer, mqtt.Client) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || s.client == nil || !s.client.IsConnectionOpen() {
		http.Error(w, "MQTT connection unavailable", http.StatusServiceUnavailable)
		return nil, nil
	}
	if s.peer != nil {
		http.Error(w, "a WebSocket client is already connected", http.StatusConflict)
		return nil, nil
	}

	upgrader := websocket.Upgrader{
		HandshakeTimeout: webSocketTimeout,
		CheckOrigin:      s.allowedOrigins.allows,
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return nil, nil
	}
	conn.SetReadLimit(maxMessageSize)
	s.peer = &webSocketPeer{
		conn:   conn,
		outbox: make(chan any, webSocketQueueSize),
		done:   make(chan struct{}),
	}
	return s.peer, s.client
}

func (s *webSocketSession) forward(_ mqtt.Client, msg mqtt.Message) {
	s.mu.Lock()
	peer := s.peer
	s.mu.Unlock()
	if peer != nil {
		peer.send(webSocketEvent{Type: "message", Topic: msg.Topic(), Payload: string(msg.Payload())})
	}
}

func (s *webSocketSession) close() {
	s.closeWithBrokerError("")
}

func (s *webSocketSession) closeWithBrokerError(message string) {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	s.closed = true
	s.brokerError = message
	if s.stopBrokerMonitor != nil {
		s.stopBrokerMonitor()
	}
	peer := s.peer
	tunnels := s.tunnels
	s.tunnels = nil
	s.mu.Unlock()

	if peer != nil {
		peer.close()
	}
	for tunnel := range tunnels {
		tunnel.close()
	}
	_ = s.server.Close()
	if message != "" && s.reportBrokerFailure != nil {
		s.reportBrokerFailure(message)
	}
}

func (p *webSocketPeer) readCommands(client mqtt.Client) {
	for {
		messageType, body, err := p.conn.ReadMessage()
		if err != nil {
			return
		}
		var req request
		if messageType != websocket.TextMessage || json.Unmarshal(body, &req) != nil {
			p.send(response{Error: "expected a JSON command in a text message"})
			continue
		}

		reply := response{ID: req.ID, OK: true}
		if err := handleWebSocketCommand(client, req); err != nil {
			reply.OK = false
			reply.Error = err.Error()
		}
		p.send(reply)
	}
}

func handleWebSocketCommand(client mqtt.Client, req request) error {
	switch req.Type {
	case "publish":
		return publish(client, req.Topic, req.Payload)
	case "subscribe", "unsubscribe":
		return updateSubscription(client, req.Type, req.Topic)
	default:
		return errors.New("unknown WebSocket command")
	}
}

func (p *webSocketPeer) send(message any) {
	select {
	case <-p.done:
	case p.outbox <- message:
	default:
		p.close()
	}
}

func (p *webSocketPeer) writeMessages() {
	defer p.close()
	for {
		select {
		case <-p.done:
			return
		case message := <-p.outbox:
			if err := p.conn.SetWriteDeadline(time.Now().Add(webSocketTimeout)); err != nil {
				return
			}
			if err := p.conn.WriteJSON(message); err != nil {
				return
			}
		}
	}
}

func (p *webSocketPeer) close() {
	p.closeOnce.Do(func() {
		close(p.done)
		_ = p.conn.Close()
	})
}
