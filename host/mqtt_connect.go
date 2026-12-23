package main

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"errors"
	"io"
)

const (
	mqttConnectHeader      = 0x10
	mqttVersion31          = 3
	mqttVersion5           = 5
	mqttWillFlag           = 1 << 2
	mqttPasswordFlag       = 1 << 6
	mqttUsernameFlag       = 1 << 7
	maxMQTTConnectField    = 1<<16 - 1
	maxMQTTRemainingLength = 1<<28 - 1
)

func (cfg mqttConfig) validateConnectFields() error {
	if len(cfg.ClientID) > maxMQTTConnectField || len(cfg.Username) > maxMQTTConnectField || len(cfg.Password) > maxMQTTConnectField {
		return errors.New("MQTT client ID, username and password must each fit in 65535 bytes")
	}
	if cfg.Password != "" && cfg.Username == "" {
		return errors.New("MQTT username is required when a password is configured")
	}
	return nil
}

func readMQTTConnect(stream *bufio.Reader, cfg mqttConfig) ([]byte, error) {
	header, err := stream.ReadByte()
	if err != nil {
		return nil, err
	}
	if header != mqttConnectHeader {
		return nil, errors.New("expected MQTT CONNECT")
	}
	remaining, err := readMQTTLength(stream)
	if err != nil {
		return nil, err
	}
	body, err := io.ReadAll(io.LimitReader(stream, int64(remaining)))
	if err != nil {
		return nil, err
	}
	if len(body) != remaining {
		return nil, io.ErrUnexpectedEOF
	}
	return applyMQTTConnectFields(body, cfg)
}

func applyMQTTConnectFields(body []byte, cfg mqttConfig) ([]byte, error) {
	payload := bytes.NewReader(body)
	if err := skipMQTTField(payload); err != nil {
		return nil, err
	}
	version, err := payload.ReadByte()
	if err != nil {
		return nil, err
	}
	if version != mqttVersion31 && version != mqttVersion311 && version != mqttVersion5 {
		return nil, errors.New("unsupported MQTT protocol level")
	}
	flagsIndex := len(body) - payload.Len()
	if err := skipMQTTBytes(payload, 3); err != nil {
		return nil, err
	}
	if version == mqttVersion5 {
		if err := skipMQTTProperties(payload); err != nil {
			return nil, err
		}
	}

	clientIDStart := len(body) - payload.Len()
	if err := skipMQTTField(payload); err != nil {
		return nil, err
	}
	clientIDEnd := len(body) - payload.Len()
	clientID := body[clientIDStart:clientIDEnd]
	if cfg.ClientID != "" {
		clientID = appendMQTTField(nil, cfg.ClientID)
	}

	tail := body[clientIDEnd:]
	var credentials []byte
	if cfg.Username != "" {
		flags := body[flagsIndex]
		if flags&mqttWillFlag != 0 {
			if version == mqttVersion5 {
				if err := skipMQTTProperties(payload); err != nil {
					return nil, err
				}
			}
			for range 2 { // Will Topic and Will Payload.
				if err := skipMQTTField(payload); err != nil {
					return nil, err
				}
			}
		}
		tail = body[clientIDEnd : len(body)-payload.Len()]
		body[flagsIndex] = flags&^mqttPasswordFlag | mqttUsernameFlag
		credentials = appendMQTTField(credentials, cfg.Username)
		if cfg.Password != "" {
			body[flagsIndex] |= mqttPasswordFlag
			credentials = appendMQTTField(credentials, cfg.Password)
		}
	}

	remaining := clientIDStart + len(clientID) + len(tail) + len(credentials)
	if remaining > maxMQTTRemainingLength {
		return nil, errors.New("MQTT CONNECT exceeds the protocol size limit")
	}
	packet := make([]byte, 1, remaining+5)
	packet[0] = mqttConnectHeader
	for remaining >= 128 {
		packet = append(packet, byte(remaining&127)|128)
		remaining >>= 7
	}
	packet = append(packet, byte(remaining))
	packet = append(packet, body[:clientIDStart]...)
	packet = append(packet, clientID...)
	packet = append(packet, tail...)
	return append(packet, credentials...), nil
}

func readMQTTLength(reader io.ByteReader) (int, error) {
	var length int
	for shift := 0; shift < 28; shift += 7 {
		digit, err := reader.ReadByte()
		if err != nil {
			return 0, err
		}
		length |= int(digit&127) << shift
		if digit&128 == 0 {
			return length, nil
		}
	}
	return 0, errors.New("invalid MQTT variable byte integer")
}

func peekMQTTPacket(reader *bufio.Reader) (byte, int, int, error) {
	for size := 2; size <= 5; size++ {
		prefix, err := reader.Peek(size)
		if err != nil {
			return 0, 0, 0, err
		}
		if prefix[size-1]&128 == 0 {
			remaining, err := readMQTTLength(bytes.NewReader(prefix[1:]))
			return prefix[0], size, remaining, err
		}
	}
	return 0, 0, 0, errors.New("invalid MQTT variable byte integer")
}

func peekMQTTConnectVersion(reader *bufio.Reader) uint32 {
	header, size, remaining, err := peekMQTTPacket(reader)
	if err != nil || header != mqttConnectHeader || remaining < 7 {
		return 0
	}
	prefix, err := reader.Peek(size + min(remaining, 9))
	if err != nil {
		return 0
	}
	body := prefix[size:]
	nameLength := int(binary.BigEndian.Uint16(body))
	if nameLength > len(body)-3 {
		return 0
	}
	name := string(body[2 : 2+nameLength])
	level := uint32(body[2+nameLength])
	if (name == "MQIsdp" && level == mqttVersion31) ||
		(name == "MQTT" && (level == mqttVersion311 || level == mqttVersion5)) {
		return level
	}
	return 0
}

func mqttConnAckReason(reader *bufio.Reader, size, remaining int, version uint32) (byte, error) {
	if version == 0 || (version == mqttVersion5 && remaining < 3) || (version != mqttVersion5 && remaining != 2) {
		return 0, errors.New("invalid MQTT CONNACK")
	}
	prefix, err := reader.Peek(size + 2)
	if err != nil {
		return 0, err
	}
	if prefix[size]&0xfe != 0 {
		return 0, errors.New("invalid MQTT CONNACK flags")
	}
	return prefix[size+1], nil
}

func skipMQTTProperties(reader *bytes.Reader) error {
	length, err := readMQTTLength(reader)
	if err != nil {
		return err
	}
	return skipMQTTBytes(reader, length)
}

func skipMQTTField(reader *bytes.Reader) error {
	var length [2]byte
	if _, err := io.ReadFull(reader, length[:]); err != nil {
		return err
	}
	return skipMQTTBytes(reader, int(binary.BigEndian.Uint16(length[:])))
}

func skipMQTTBytes(reader *bytes.Reader, length int) error {
	if length > reader.Len() {
		return io.ErrUnexpectedEOF
	}
	_, err := reader.Seek(int64(length), io.SeekCurrent)
	return err
}

func appendMQTTField(dst []byte, value string) []byte {
	dst = binary.BigEndian.AppendUint16(dst, uint16(len(value)))
	return append(dst, value...)
}
