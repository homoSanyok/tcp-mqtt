package main

import (
	"bufio"
	"crypto/tls"
	"errors"
	"net"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
)

const (
	localWebSocketIP            = "127.0.0.1"
	preferredLocalWebSocketPort = 1883
	minLocalWebSocketPort       = 1024
	maxLocalWebSocketPort       = 65535
	windowsAddressInUse         = syscall.Errno(10048)
)

func listenForWebSocket(broker string, bridgeOnly bool) (net.Listener, error) {
	if !bridgeOnly {
		return net.Listen("tcp4", net.JoinHostPort(localWebSocketIP, "0"))
	}

	host, brokerPort, err := net.SplitHostPort(broker)
	if err != nil {
		return nil, err
	}
	if !strings.EqualFold(strings.TrimSuffix(host, "."), localWSSHost) &&
		!net.ParseIP(host).Equal(net.ParseIP(localWebSocketIP)) {
		brokerPort = ""
	}

	for distance := 0; preferredLocalWebSocketPort+distance <= maxLocalWebSocketPort; distance++ {
		candidates := []int{preferredLocalWebSocketPort + distance}
		if lower := preferredLocalWebSocketPort - distance; distance > 0 && lower >= minLocalWebSocketPort {
			candidates = append(candidates, lower)
		}
		for _, candidate := range candidates {
			port := strconv.Itoa(candidate)
			if port == brokerPort {
				continue
			}
			listener, err := net.Listen("tcp4", net.JoinHostPort(localWebSocketIP, port))
			if err == nil {
				return listener, nil
			}
			if !errors.Is(err, syscall.EADDRINUSE) &&
				!(runtime.GOOS == "windows" && errors.Is(err, windowsAddressInUse)) {
				return nil, err
			}
		}
	}
	return nil, errors.New("no free local WebSocket port")
}

type webSocketListener struct {
	net.Listener
	tlsConfig *tls.Config
}

func (l *webSocketListener) Accept() (net.Conn, error) {
	conn, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	return &webSocketConn{Conn: conn, tlsConfig: l.tlsConfig}, nil
}

type webSocketConn struct {
	net.Conn
	tlsConfig *tls.Config
	once      sync.Once
	stream    net.Conn
	err       error
}

func (c *webSocketConn) detectProtocol() {
	// Detect the protocol on the HTTP server's connection goroutine, after it sets
	// the header deadline. Keep the first byte available to the chosen transport.
	reader := bufio.NewReader(c.Conn)
	prefix, err := reader.Peek(1)
	if err != nil {
		c.err = err
		return
	}
	c.stream = &bufferedConn{Conn: c.Conn, reader: reader}
	const tlsHandshakeRecord = 0x16
	if prefix[0] == tlsHandshakeRecord {
		c.stream = tls.Server(c.stream, c.tlsConfig)
	}
}

func (c *webSocketConn) Read(p []byte) (int, error) {
	c.once.Do(c.detectProtocol)
	if c.err != nil {
		return 0, c.err
	}
	return c.stream.Read(p)
}

func (c *webSocketConn) Write(p []byte) (int, error) {
	c.once.Do(c.detectProtocol)
	if c.err != nil {
		return 0, c.err
	}
	return c.stream.Write(p)
}

type bufferedConn struct {
	net.Conn
	reader *bufio.Reader
}

func (c *bufferedConn) Read(p []byte) (int, error) {
	return c.reader.Read(p)
}
