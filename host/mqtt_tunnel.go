package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
)

const (
	mqttConnAckHeader    = 0x20
	mqttDisconnectHeader = 0xe0
	mqttAuthHeader       = 0xf0
)

type mqttTunnel struct {
	socket           *websocket.Conn
	broker           net.Conn
	session          *webSocketSession
	closeOnce        sync.Once
	clientDisconnect atomic.Bool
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

type mqttDisconnectDetector struct {
	payloadBytes int
	lengthBytes  int
	disconnect   bool
}

func (d *mqttDisconnectDetector) observe(data []byte) bool {
	for len(data) > 0 {
		if d.lengthBytes == 0 {
			skip := min(d.payloadBytes, len(data))
			d.payloadBytes -= skip
			data = data[skip:]
			if len(data) == 0 {
				break
			}
			d.disconnect = data[0] == mqttDisconnectHeader
			d.lengthBytes = 1
		} else {
			if d.lengthBytes > 4 {
				return false
			}
			digit := data[0]
			d.payloadBytes |= int(digit&127) << (7 * (d.lengthBytes - 1))
			d.lengthBytes++
			if digit&128 == 0 {
				d.lengthBytes = 0
				if d.disconnect {
					return true
				}
			}
		}
		data = data[1:]
	}
	return false
}

func (s *webSocketSession) serveMQTT(w http.ResponseWriter, r *http.Request) {
	// Reject untrusted clients before opening a broker connection.
	if !s.allowedOrigins.allows(r) {
		http.Error(w, "WebSocket origin is not allowed", http.StatusForbidden)
		return
	}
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
		if r.Context().Err() == nil {
			_ = http.NewResponseController(w).Flush()
			s.failBroker(err)
		}
		return
	}
	defer broker.Close()

	upgrader := websocket.Upgrader{
		HandshakeTimeout: webSocketTimeout,
		Subprotocols:     []string{"mqtt", "mqttv3.1"},
		CheckOrigin:      s.allowedOrigins.allows,
	}
	socket, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	tunnel := &mqttTunnel{socket: socket, broker: broker, session: s}
	defer tunnel.close()

	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	s.tunnels[tunnel] = struct{}{}
	s.mu.Unlock()
	tunnel.relay()
}

func (s *webSocketSession) failBroker(err error) {
	if errors.Is(err, io.EOF) {
		s.closeWithBrokerError(fmt.Sprintf("The MQTT broker at %s closed the connection.", s.broker))
		return
	}
	s.closeWithBrokerError(fmt.Sprintf("MQTT connection to %s failed: %v", s.broker, err))
}

func (s *webSocketSession) mqttStatus() ([]string, string) {
	names := [...]string{mqttVersion31: "3.1", mqttVersion311: "3.1.1", mqttVersion5: "5.0"}
	var active [len(names)]bool
	s.mu.Lock()
	defer s.mu.Unlock()
	for tunnel := range s.tunnels {
		if version := tunnel.confirmedVersion.Load(); version != 0 {
			active[version] = true
		}
	}
	var versions []string
	for version, name := range names {
		if active[version] {
			versions = append(versions, name)
		}
	}
	return versions, s.brokerError
}

func (t *mqttTunnel) relay() {
	done := make(chan struct{})
	go func() {
		defer close(done)
		t.finish(t.writeToSocket())
	}()

	t.finish(t.writeToBroker(t.session.connectConfig))
	<-done
}

func (t *mqttTunnel) writeToSocket() error {
	if err := t.broker.SetReadDeadline(time.Now().Add(connectTimeout)); err != nil {
		return err
	}
	reader := bufio.NewReader(t.broker)
	buffer := make([]byte, 32*1024)
	brokerError, socketError := t.forwardHandshake(reader, buffer)
	if socketError != nil {
		return nil
	}
	if brokerError != nil {
		return brokerError
	}
	if err := t.broker.SetReadDeadline(time.Time{}); err != nil {
		return err
	}
	monitor := t.session.messages.observe(t.confirmedVersion.Load(), mqttFromBroker)
	defer monitor.close()
	brokerError, _ = t.forwardToSocket(reader, buffer, monitor)
	return brokerError
}

func (t *mqttTunnel) forwardHandshake(reader *bufio.Reader, buffer []byte) (brokerError, socketError error) {
	for {
		header, headerSize, remaining, err := peekMQTTPacket(reader)
		if err != nil {
			return fmt.Errorf("waiting for MQTT CONNACK: %w", err), nil
		}
		// MQTT 5 may exchange AUTH packets before the broker sends CONNACK.
		if header != mqttAuthHeader && header != mqttConnAckHeader {
			return fmt.Errorf("unexpected MQTT packet 0x%02x before CONNACK", header), nil
		}
		version := t.requestedVersion.Load()
		var reason byte
		if header == mqttConnAckHeader {
			reason, err = mqttConnAckReason(reader, headerSize, remaining, version)
			if err != nil {
				return err, nil
			}
		}
		packet := &io.LimitedReader{R: reader, N: int64(headerSize + remaining)}
		brokerError, socketError := t.forwardToSocket(packet, buffer, nil)
		if socketError != nil {
			return nil, socketError
		}
		if brokerError != io.EOF {
			return brokerError, nil
		}
		if packet.N != 0 {
			return io.ErrUnexpectedEOF, nil
		}
		if header == mqttConnAckHeader {
			if reason != 0 {
				return fmt.Errorf("broker rejected MQTT CONNECT (CONNACK code 0x%02x)", reason), nil
			}
			t.confirmedVersion.Store(version)
			return nil, nil
		}
	}
}

func (t *mqttTunnel) forwardToSocket(reader io.Reader, buffer []byte, monitor *mqttObservation) (brokerError, socketError error) {
	for {
		n, err := reader.Read(buffer)
		if n > 0 {
			t.session.traffic.received.Add(uint64(n))
			if err := t.socket.SetWriteDeadline(time.Now().Add(webSocketTimeout)); err != nil {
				return nil, err
			}
			if err := t.socket.WriteMessage(websocket.BinaryMessage, buffer[:n]); err != nil {
				return nil, err
			}
			monitor.enqueue(buffer[:n])
		}
		if err != nil {
			return err, nil
		}
	}
}

func (t *mqttTunnel) writeToBroker(config mqttConfig) error {
	stream := bufio.NewReader(&mqttWebSocketReader{socket: t.socket})
	if config.ClientID != "" || config.Username != "" {
		packet, err := t.readConnect(stream, config)
		if err != nil {
			return nil
		}
		if err := t.writeBroker(packet); err != nil {
			return err
		}
	} else {
		t.requestedVersion.Store(peekMQTTConnectVersion(stream))
	}

	version := t.requestedVersion.Load()
	monitor := t.session.messages.observe(version, mqttFromClient)
	defer monitor.close()
	buffer := make([]byte, 32*1024)
	var disconnect mqttDisconnectDetector
	for {
		n, err := stream.Read(buffer)
		if n > 0 {
			if version != 0 && !t.clientDisconnect.Load() && disconnect.observe(buffer[:n]) {
				// The broker may close its connection as soon as it receives DISCONNECT.
				t.clientDisconnect.Store(true)
			}
			if err := t.writeBroker(buffer[:n]); err != nil {
				return err
			}
			monitor.enqueue(buffer[:n])
		}
		if err != nil {
			return nil
		}
	}
}

func (t *mqttTunnel) readConnect(reader *bufio.Reader, config mqttConfig) ([]byte, error) {
	if err := t.socket.SetReadDeadline(time.Now().Add(connectTimeout)); err != nil {
		return nil, err
	}
	t.requestedVersion.Store(peekMQTTConnectVersion(reader))
	packet, err := readMQTTConnect(reader, config)
	if err != nil {
		message := websocket.FormatCloseMessage(websocket.CloseProtocolError, "Invalid MQTT CONNECT packet")
		_ = t.socket.WriteControl(websocket.CloseMessage, message, time.Now().Add(webSocketTimeout))
		return nil, err
	}
	if err := t.socket.SetReadDeadline(time.Time{}); err != nil {
		return nil, err
	}
	return packet, nil
}

func (t *mqttTunnel) writeBroker(data []byte) error {
	if err := t.broker.SetWriteDeadline(time.Now().Add(webSocketTimeout)); err != nil {
		return err
	}
	n, err := t.broker.Write(data)
	t.session.traffic.sent.Add(uint64(n))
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
	t.finish(nil)
}

func (t *mqttTunnel) finish(brokerError error) {
	failed := brokerError != nil && !errors.Is(brokerError, net.ErrClosed) && !t.clientDisconnect.Load()
	t.closeOnce.Do(func() {
		t.session.mu.Lock()
		delete(t.session.tunnels, t)
		t.session.mu.Unlock()
		_ = t.broker.Close()
		if failed {
			message := websocket.FormatCloseMessage(websocket.CloseInternalServerErr, "MQTT broker connection failed")
			_ = t.socket.WriteControl(websocket.CloseMessage, message, time.Now().Add(250*time.Millisecond))
		}
		_ = t.socket.Close()
	})
	if failed {
		t.session.failBroker(brokerError)
	}
}
