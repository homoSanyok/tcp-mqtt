package main

import (
	"bufio"
	"errors"
	"io"
	"net"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

const (
	mqttConnAckHeader = 0x20
	mqttAuthHeader    = 0xf0
)

type mqttTunnel struct {
	socket           *websocket.Conn
	broker           net.Conn
	traffic          *mqttTraffic
	messages         *mqttMessageLog
	closeOnce        sync.Once
	requestedVersion atomic.Uint32
	confirmedVersion atomic.Uint32
}

type mqttTraffic struct {
	sent     atomic.Uint64
	received atomic.Uint64
}

type mqttTrafficSnapshot struct {
	Sent     uint64 `json:"sent"`
	Received uint64 `json:"received"`
}

func (t *mqttTraffic) snapshot() *mqttTrafficSnapshot {
	return &mqttTrafficSnapshot{Sent: t.sent.Load(), Received: t.received.Load()}
}

type mqttWebSocketReader struct {
	socket  *websocket.Conn
	message io.Reader
}

func (s *webSocketSession) serveMQTT(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	ready := s.ready && !s.closed
	s.mu.Unlock()
	if !ready {
		http.Error(w, "MQTT bridge unavailable", http.StatusServiceUnavailable)
		return
	}

	dialer := net.Dialer{Timeout: connectTimeout}
	broker, err := dialer.DialContext(r.Context(), "tcp", s.broker)
	if err != nil {
		http.Error(w, "MQTT broker unavailable", http.StatusBadGateway)
		return
	}
	defer broker.Close()

	upgrader := websocket.Upgrader{
		HandshakeTimeout: webSocketTimeout,
		Subprotocols:     []string{"mqtt", "mqttv3.1"},
		// The local listener accepts MQTT clients hosted on external sites.
		CheckOrigin: func(*http.Request) bool { return true },
	}
	socket, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	tunnel := &mqttTunnel{socket: socket, broker: broker, traffic: &s.traffic, messages: &s.messages}
	defer tunnel.close()

	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	s.tunnels[tunnel] = struct{}{}
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.tunnels, tunnel)
		s.mu.Unlock()
	}()

	tunnel.relay(s.connectConfig)
}

func (s *webSocketSession) mqttVersions() []string {
	names := [...]string{mqttVersion31: "3.1", mqttVersion311: "3.1.1", mqttVersion5: "5.0"}
	var active [len(names)]bool
	s.mu.Lock()
	for tunnel := range s.tunnels {
		if version := tunnel.confirmedVersion.Load(); version != 0 {
			active[version] = true
		}
	}
	s.mu.Unlock()

	var versions []string
	for version, name := range names {
		if active[version] {
			versions = append(versions, name)
		}
	}
	return versions
}

func (t *mqttTunnel) relay(config mqttConfig) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		defer t.close()
		t.writeToSocket()
	}()

	t.writeToBroker(config)
	t.close()
	<-done
}

func (t *mqttTunnel) writeToSocket() {
	reader := bufio.NewReader(t.broker)
	buffer := make([]byte, 32*1024)
	if err := t.forwardHandshake(reader, buffer); err != nil {
		return
	}
	monitor := t.messages.observe(t.confirmedVersion.Load(), mqttFromBroker)
	defer monitor.close()
	_ = t.forwardToSocket(reader, buffer, monitor)
}

func (t *mqttTunnel) forwardHandshake(reader *bufio.Reader, buffer []byte) error {
	for {
		header, headerSize, remaining, err := peekMQTTPacket(reader)
		if err != nil {
			return nil
		}
		switch header {
		case mqttAuthHeader:
			// MQTT 5 may exchange AUTH packets before the broker sends CONNACK.
			packet := io.LimitReader(reader, int64(headerSize+remaining))
			if err := t.forwardToSocket(packet, buffer, nil); err != nil {
				return err
			}
		case mqttConnAckHeader:
			version := t.requestedVersion.Load()
			if version == 0 || !acceptedMQTTConnAck(reader, headerSize, remaining, version) {
				return nil
			}
			packet := &io.LimitedReader{R: reader, N: int64(headerSize + remaining)}
			if err := t.forwardToSocket(packet, buffer, nil); err != nil {
				return err
			}
			if packet.N == 0 {
				t.confirmedVersion.Store(version)
			}
			return nil
		default:
			return nil
		}
	}
}

func (t *mqttTunnel) forwardToSocket(reader io.Reader, buffer []byte, monitor *mqttObservation) error {
	for {
		n, err := reader.Read(buffer)
		if n > 0 {
			t.traffic.received.Add(uint64(n))
			if err := t.socket.SetWriteDeadline(time.Now().Add(webSocketTimeout)); err != nil {
				return err
			}
			if err := t.socket.WriteMessage(websocket.BinaryMessage, buffer[:n]); err != nil {
				return err
			}
			monitor.enqueue(buffer[:n])
		}
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
	}
}

func (t *mqttTunnel) writeToBroker(config mqttConfig) {
	stream := bufio.NewReader(&mqttWebSocketReader{socket: t.socket})
	if config.ClientID != "" || config.Username != "" {
		if err := t.writeConnect(stream, config); err != nil {
			return
		}
	} else {
		t.requestedVersion.Store(peekMQTTConnectVersion(stream))
	}

	monitor := t.messages.observe(t.requestedVersion.Load(), mqttFromClient)
	defer monitor.close()
	buffer := make([]byte, 32*1024)
	for {
		n, err := stream.Read(buffer)
		if n > 0 {
			if err := t.writeBroker(buffer[:n]); err != nil {
				return
			}
			monitor.enqueue(buffer[:n])
		}
		if err != nil {
			return
		}
	}
}

func (t *mqttTunnel) writeConnect(reader *bufio.Reader, config mqttConfig) error {
	if err := t.socket.SetReadDeadline(time.Now().Add(connectTimeout)); err != nil {
		return err
	}
	t.requestedVersion.Store(peekMQTTConnectVersion(reader))
	packet, err := readMQTTConnect(reader, config)
	if err != nil {
		message := websocket.FormatCloseMessage(websocket.CloseProtocolError, "Invalid MQTT CONNECT packet")
		_ = t.socket.WriteControl(websocket.CloseMessage, message, time.Now().Add(webSocketTimeout))
		return err
	}
	if err := t.socket.SetReadDeadline(time.Time{}); err != nil {
		return err
	}
	return t.writeBroker(packet)
}

func (t *mqttTunnel) writeBroker(data []byte) error {
	if err := t.broker.SetWriteDeadline(time.Now().Add(webSocketTimeout)); err != nil {
		return err
	}
	n, err := t.broker.Write(data)
	t.traffic.sent.Add(uint64(n))
	return err
}

func (r *mqttWebSocketReader) Read(buffer []byte) (int, error) {
	for {
		if r.message == nil {
			messageType, reader, err := r.socket.NextReader()
			if err != nil {
				return 0, err
			}
			if messageType != websocket.BinaryMessage {
				message := websocket.FormatCloseMessage(websocket.CloseUnsupportedData, "MQTT requires binary messages")
				_ = r.socket.WriteControl(websocket.CloseMessage, message, time.Now().Add(webSocketTimeout))
				return 0, errors.New("expected a binary WebSocket message")
			}
			r.message = reader
		}
		n, err := r.message.Read(buffer)
		if err != io.EOF {
			return n, err
		}
		r.message = nil
		if n > 0 {
			return n, nil
		}
	}
}

func (t *mqttTunnel) close() {
	t.closeOnce.Do(func() {
		_ = t.broker.Close()
		_ = t.socket.Close()
	})
}
