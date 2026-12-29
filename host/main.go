package main

import (
	"encoding/json"
	"io"
	"log"
	"os"
	"sync"
)

type request struct {
	ID             string              `json:"id"`
	Type           string              `json:"type"`
	Connection     mqttConfig          `json:"connection"`
	BridgeOnly     bool                `json:"bridgeOnly"`
	LocalWSS       bool                `json:"localWss"`
	AuthorizeWSS   bool                `json:"authorizeLocalWss"`
	WebSocketTLS   *webSocketTLSConfig `json:"webSocketTLS"`
	AllowedOrigins []string            `json:"allowedOrigins"`
	Topic          string              `json:"topic"`
	Payload        string              `json:"payload"`
}

type response struct {
	ID                string               `json:"id,omitempty"`
	OK                bool                 `json:"ok"`
	Error             string               `json:"error,omitempty"`
	ErrorCode         string               `json:"errorCode,omitempty"`
	WSURL             string               `json:"wsUrl,omitempty"`
	WSSURL            string               `json:"wssUrl,omitempty"`
	Connected         *bool                `json:"connected,omitempty"`
	MQTTOverWS        bool                 `json:"mqttOverWs,omitempty"`
	BridgeClientID    bool                 `json:"bridgeClientId,omitempty"`
	BridgeCredentials bool                 `json:"bridgeCredentials,omitempty"`
	OriginAllowlist   bool                 `json:"originAllowlist,omitempty"`
	BrokerTLS         bool                 `json:"brokerTLS,omitempty"`
	MQTTVersions      []string             `json:"mqttVersions,omitempty"`
	Traffic           *mqttTrafficSnapshot `json:"traffic,omitempty"`
	Messages          *[]mqttMessage       `json:"messages,omitempty"`
}

func main() {
	handled, err := runInstallCommand(os.Args[1:])
	if err != nil {
		log.New(os.Stderr, "tcp-mqtt-host: ", 0).Fatal(err)
	}
	if handled {
		return
	}
	if err := serve(os.Stdin, os.Stdout); err != nil {
		log.New(os.Stderr, "tcp-mqtt-host: ", 0).Fatal(err)
	}
}

func serve(in io.Reader, out io.Writer) error {
	var outputMu sync.Mutex
	send := func(reply response) error {
		outputMu.Lock()
		defer outputMu.Unlock()
		return writeFrame(out, reply)
	}
	session := mqttSession{reportBrokerFailure: func(message string) {
		_ = send(response{ID: "brokerFailure", Error: message})
	}}
	defer session.disconnect()

	for {
		body, err := readFrame(in)
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}

		reply := handleRequest(&session, body)
		if err := send(reply); err != nil {
			return err
		}
	}
}

func handleRequest(session *mqttSession, body []byte) response {
	var req request
	if err := json.Unmarshal(body, &req); err != nil {
		return response{ID: req.ID, Error: "invalid request JSON"}
	}

	switch req.Type {
	case "hello":
		return response{ID: req.ID, OK: true, OriginAllowlist: true, BrokerTLS: true}
	case "connect", "startBridge":
		origins, err := newOriginAllowlist(req.AllowedOrigins)
		if err != nil {
			return response{ID: req.ID, Error: err.Error()}
		}
		bridgeOnly := req.Type == "startBridge" || req.BridgeOnly
		tlsConfig := req.WebSocketTLS
		if req.LocalWSS || (bridgeOnly && tlsConfig == nil) {
			tlsConfig, err = localWebSocketTLS()
			if err != nil && req.AuthorizeWSS {
				if err := setupLocalWSS(); err != nil {
					return response{ID: req.ID, ErrorCode: "local_wss_setup_failed", Error: err.Error()}
				}
				tlsConfig, err = localWebSocketTLS()
				if err != nil {
					return response{ID: req.ID, ErrorCode: "local_wss_setup_failed", Error: err.Error()}
				}
			}
			if err != nil {
				return response{ID: req.ID, ErrorCode: "local_wss_setup_required", Error: err.Error()}
			}
		}
		if err := session.connect(req.Connection, tlsConfig, bridgeOnly, origins); err != nil {
			return response{ID: req.ID, Error: err.Error()}
		}
		reply := response{
			ID:             req.ID,
			OK:             true,
			WSURL:          session.socket.url,
			WSSURL:         session.socket.secureURL,
			MQTTOverWS:     true,
			BridgeClientID: bridgeOnly,
		}
		if bridgeOnly {
			// Older extensions also check bridgeCredentials when they only set a Client ID.
			reply.BridgeCredentials = req.Connection.Username == "" && req.Connection.Password == ""
			reply.Traffic = session.socket.traffic.snapshot()
			reply.Messages = session.socket.messages.snapshot()
		}
		return reply
	case "status":
		connected := session.isConnected()
		reply := response{ID: req.ID, OK: true, Connected: &connected}
		if session.socket != nil {
			versions, brokerError := session.socket.mqttStatus()
			if brokerError != "" {
				return response{ID: req.ID, Error: brokerError}
			}
			if connected && session.client == nil {
				reply.MQTTVersions = versions
				reply.Traffic = session.socket.traffic.snapshot()
				reply.Messages = session.socket.messages.snapshot()
			}
		}
		return reply
	case "publish":
		if err := publish(session.client, req.Topic, req.Payload); err != nil {
			return response{ID: req.ID, Error: err.Error()}
		}
	case "disconnect":
		session.disconnect()
	default:
		return response{ID: req.ID, Error: "unknown request type"}
	}
	return response{ID: req.ID, OK: true}
}
