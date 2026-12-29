package main

import (
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		log.New(os.Stderr, "tcp-mqtt-host: ", 0).Fatal(err)
	}
}

func run(args []string) error {
	executable, err := os.Executable()
	if err != nil {
		return err
	}

	if len(args) > 0 && args[0] == "--install-release" {
		if len(args) != 3 {
			return errors.New("usage: --install-release <host-binary> <installed-launcher>")
		}
		destination := args[2]
		if err := os.MkdirAll(filepath.Dir(destination), 0700); err != nil {
			return err
		}
		if err := installExecutable(args[1], installedPayload(destination), verifyHost); err != nil {
			return err
		}
		return installExecutable(executable, destination, nil)
	}

	host := installedPayload(executable)
	if len(args) > 0 && args[0] == "--run-host" {
		if len(args) < 2 {
			return errors.New("usage: --run-host <host-binary> [host-argument ...]")
		}
		host, args = args[1], args[2:]
	}
	if err := verifyHost(host); err != nil {
		return err
	}
	cmd := exec.Command(host, args...)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}

func installedPayload(launcher string) string {
	name := "tcp-mqtt-payload-" + expectedDigest
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return filepath.Join(filepath.Dir(launcher), name)
}

func installExecutable(source, destination string, verify func(string) error) error {
	input, err := os.Open(source)
	if err != nil {
		return err
	}
	defer input.Close()

	staged, err := os.CreateTemp(filepath.Dir(destination), ".tcp-mqtt-*")
	if err != nil {
		return err
	}
	defer os.Remove(staged.Name())
	defer staged.Close()

	if _, err := io.Copy(staged, input); err != nil {
		return err
	}
	if err := staged.Chmod(0755); err != nil {
		return err
	}
	if err := staged.Close(); err != nil {
		return err
	}
	if verify != nil {
		if err := verify(staged.Name()); err != nil {
			return err
		}
	}
	return os.Rename(staged.Name(), destination)
}
