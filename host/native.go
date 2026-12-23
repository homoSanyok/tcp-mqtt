package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
)

const maxMessageSize = 1 << 20

func readFrame(in io.Reader) ([]byte, error) {
	var size uint32
	if err := binary.Read(in, binary.NativeEndian, &size); err != nil {
		return nil, err
	}
	if size == 0 || size > maxMessageSize {
		return nil, fmt.Errorf("invalid native message size: %d bytes", size)
	}

	body := make([]byte, size)
	if _, err := io.ReadFull(in, body); err != nil {
		return nil, fmt.Errorf("read native message: %w", err)
	}
	return body, nil
}

func writeFrame(out io.Writer, reply response) error {
	body, err := json.Marshal(reply)
	if err != nil {
		return err
	}
	if len(body) > maxMessageSize {
		return fmt.Errorf("native response exceeds %d bytes", maxMessageSize)
	}
	if err := binary.Write(out, binary.NativeEndian, uint32(len(body))); err != nil {
		return fmt.Errorf("write native message size: %w", err)
	}
	if _, err := out.Write(body); err != nil {
		return fmt.Errorf("write native message: %w", err)
	}
	return nil
}
