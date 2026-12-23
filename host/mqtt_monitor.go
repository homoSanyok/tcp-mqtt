package main

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	mqttPublishType        = 3
	mqttTopicAliasProperty = 0x23
	mqttMessageHistorySize = 50
	mqttMessageBudget      = maxMessageSize - (16 << 10)
	mqttPayloadLimit       = 64 << 10
	mqttPayloadPreviewSize = 512
	mqttTopicAliasBudget   = maxMessageSize
	mqttMonitorQueueSize   = 32
)

type mqttMessageSource string

const (
	mqttFromBroker mqttMessageSource = "broker"
	mqttFromClient mqttMessageSource = "client"
)

type mqttMessage struct {
	ID               uint64            `json:"id"`
	Time             int64             `json:"time"`
	Source           mqttMessageSource `json:"source"`
	Topic            string            `json:"topic"`
	TopicAlias       uint16            `json:"topicAlias,omitempty"`
	Payload          string            `json:"payload"`
	PayloadEncoding  string            `json:"payloadEncoding,omitempty"`
	PayloadTruncated bool              `json:"payloadTruncated,omitempty"`
}

type mqttMessageLog struct {
	mu       sync.Mutex
	latestID uint64
	messages [mqttMessageHistorySize]mqttMessage
}

func (log *mqttMessageLog) record(message mqttMessage) {
	log.mu.Lock()
	defer log.mu.Unlock()

	log.latestID++
	message.ID = log.latestID
	message.Time = time.Now().UnixMilli()
	log.messages[(log.latestID-1)%mqttMessageHistorySize] = message
}

func (log *mqttMessageLog) snapshot() *[]mqttMessage {
	log.mu.Lock()
	defer log.mu.Unlock()

	messages := make([]mqttMessage, 0, min(log.latestID, mqttMessageHistorySize))
	budget := mqttMessageBudget
	for id := log.latestID; id != 0 && len(messages) < mqttMessageHistorySize; id-- {
		message := log.messages[(id-1)%mqttMessageHistorySize]
		// A byte in either string can expand to six bytes when escaped as JSON.
		size := 6 * (len(message.Topic) + len(message.Payload))
		if size > budget {
			break
		}
		messages = append(messages, message)
		budget -= size
	}
	return &messages
}

func (log *mqttMessageLog) observe(version uint32, source mqttMessageSource) *mqttObservation {
	if log == nil || version == 0 {
		return nil
	}
	observation := &mqttObservation{
		chunks: make(chan []byte, mqttMonitorQueueSize),
		done:   make(chan struct{}),
	}
	go func() {
		defer close(observation.done)
		reader := &mqttObservationReader{chunks: observation.chunks}
		log.readMessages(bufio.NewReader(reader), version, source)
	}()
	return observation
}

type mqttObservation struct {
	chunks chan []byte
	done   chan struct{}
	closed bool
}

func (o *mqttObservation) enqueue(data []byte) {
	if o == nil || o.closed {
		return
	}
	select {
	case <-o.done:
		o.close()
		return
	default:
	}
	select {
	case o.chunks <- bytes.Clone(data):
	default:
		// After a gap, later bytes cannot reliably be identified as MQTT packet boundaries.
		o.close()
	}
}

func (o *mqttObservation) close() {
	if o != nil && !o.closed {
		o.closed = true
		close(o.chunks)
	}
}

type mqttObservationReader struct {
	chunks  <-chan []byte
	pending []byte
}

func (r *mqttObservationReader) Read(buffer []byte) (int, error) {
	if len(buffer) == 0 {
		return 0, nil
	}
	if len(r.pending) == 0 {
		chunk, ok := <-r.chunks
		if !ok {
			return 0, io.EOF
		}
		r.pending = chunk
	}
	n := copy(buffer, r.pending)
	r.pending = r.pending[n:]
	return n, nil
}

func (log *mqttMessageLog) readMessages(stream *bufio.Reader, version uint32, source mqttMessageSource) {
	aliases := make(map[uint16]string)
	aliasBytes := 0
	for {
		header, err := stream.ReadByte()
		if err != nil {
			return
		}
		remaining, err := readMQTTLength(stream)
		if err != nil {
			return
		}
		packet := mqttMonitorReader{LimitedReader: io.LimitedReader{R: stream, N: int64(remaining)}}
		var message mqttMessage
		var messageErr error
		if header>>4 == mqttPublishType {
			message, messageErr = readMQTTMessage(&packet, header, version)
		}
		if _, err := io.Copy(io.Discard, &packet); err != nil || packet.N != 0 {
			return
		}
		if header>>4 != mqttPublishType || messageErr != nil {
			continue
		}

		topic, alias := message.Topic, message.TopicAlias
		if alias != 0 && topic != "" {
			aliasBytes -= len(aliases[alias])
			if aliasBytes+len(topic) > mqttTopicAliasBudget {
				clear(aliases)
				aliasBytes = 0
			}
			aliases[alias] = topic
			aliasBytes += len(topic)
		}
		if topic == "" {
			message.Topic = aliases[alias]
		}
		if message.Topic != "" {
			message.TopicAlias = 0
		}
		if message.Topic != "" || message.TopicAlias != 0 {
			message.Source = source
			log.record(message)
		}
	}
}

func readMQTTMessage(packet *mqttMonitorReader, header byte, version uint32) (mqttMessage, error) {
	topic, alias, err := readMQTTPublishTopic(packet, header, version)
	if err != nil {
		return mqttMessage{}, err
	}

	size := packet.N
	truncated := size > mqttPayloadLimit
	if truncated {
		size = mqttPayloadPreviewSize
	}
	payload := make([]byte, size)
	if _, err := io.ReadFull(packet, payload); err != nil {
		return mqttMessage{}, err
	}
	message := mqttMessage{Topic: topic, TopicAlias: alias, PayloadTruncated: truncated}
	if utf8.Valid(payload) {
		message.Payload = string(payload)
	} else {
		message.Payload = base64.StdEncoding.EncodeToString(payload)
		message.PayloadEncoding = "base64"
	}
	return message, nil
}

type mqttMonitorReader struct {
	io.LimitedReader
	scratch [2]byte
}

func (r *mqttMonitorReader) ReadByte() (byte, error) {
	_, err := io.ReadFull(r, r.scratch[:1])
	return r.scratch[0], err
}

func (r *mqttMonitorReader) readUint16() (uint16, error) {
	_, err := io.ReadFull(r, r.scratch[:])
	return binary.BigEndian.Uint16(r.scratch[:]), err
}

func (r *mqttMonitorReader) skip(length int64) error {
	_, err := io.CopyN(io.Discard, r, length)
	return err
}

func readMQTTPublishTopic(packet *mqttMonitorReader, header byte, version uint32) (string, uint16, error) {
	size, err := packet.readUint16()
	if err != nil {
		return "", 0, err
	}
	if int64(size) > packet.N {
		return "", 0, io.ErrUnexpectedEOF
	}
	topic := make([]byte, size)
	if _, err := io.ReadFull(packet, topic); err != nil {
		return "", 0, err
	}
	if header&0x06 != 0 {
		if _, err := packet.readUint16(); err != nil {
			return "", 0, err
		}
	}
	if version != mqttVersion5 {
		return string(topic), 0, nil
	}
	alias, err := readMQTTTopicAlias(packet)
	return string(topic), alias, err
}

func readMQTTTopicAlias(packet *mqttMonitorReader) (uint16, error) {
	length, err := readMQTTLength(packet)
	if err != nil {
		return 0, err
	}
	if int64(length) > packet.N {
		return 0, io.ErrUnexpectedEOF
	}
	properties := mqttMonitorReader{LimitedReader: io.LimitedReader{R: packet, N: int64(length)}}
	for properties.N > 0 {
		property, err := readMQTTLength(&properties)
		if err != nil {
			return 0, err
		}
		if property == mqttTopicAliasProperty {
			alias, err := properties.readUint16()
			if err != nil {
				return 0, err
			}
			return alias, properties.skip(properties.N)
		}
		if err := skipMQTTPublishProperty(&properties, property); err != nil {
			return 0, err
		}
	}
	return 0, nil
}

func skipMQTTPublishProperty(properties *mqttMonitorReader, property int) error {
	switch property {
	case 0x01: // Payload Format Indicator.
		return properties.skip(1)
	case 0x02: // Message Expiry Interval.
		return properties.skip(4)
	case 0x0b: // Subscription Identifier.
		_, err := readMQTTLength(properties)
		return err
	case 0x26: // User Property has a key and a value.
		if err := skipMQTTPublishField(properties); err != nil {
			return err
		}
		return skipMQTTPublishField(properties)
	case 0x03, 0x08, 0x09: // Content Type, Response Topic, Correlation Data.
		return skipMQTTPublishField(properties)
	default:
		return errors.New("unknown MQTT PUBLISH property")
	}
}

func skipMQTTPublishField(properties *mqttMonitorReader) error {
	length, err := properties.readUint16()
	if err != nil {
		return err
	}
	return properties.skip(int64(length))
}
