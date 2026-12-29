package main

import (
	"crypto/sha256"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
)

const (
	nativeHostName       = "com.tcp_mqtt.verified_host"
	legacyNativeHostName = "com.tcp_mqtt.host"
	devNativeHostName    = "com.tcp_mqtt.dev_host"
	localWSSKeyFile      = "localhost-tls.pem"
)

var extensionIDPattern = regexp.MustCompile(`^[a-p]{32}$`)

type nativeManifest struct {
	Name           string   `json:"name"`
	Description    string   `json:"description"`
	Path           string   `json:"path"`
	Type           string   `json:"type"`
	AllowedOrigins []string `json:"allowed_origins"`
}

func runInstallCommand(args []string) (bool, error) {
	if len(args) == 0 {
		return false, nil
	}
	switch args[0] {
	case "--prepare-install-certificate":
		path, err := localWSSFile()
		if err != nil {
			return true, err
		}
		certificate, err := prepareLocalWSSCertificate(path)
		if err != nil {
			return true, err
		}
		_, err = fmt.Fprintln(os.Stdout, localWSSCertificateName(certificate))
		return true, err
	case "--archive-install-certificate":
		if len(args) != 2 {
			return true, errors.New("usage: --archive-install-certificate <installed-host>")
		}
		path := filepath.Join(filepath.Dir(args[1]), localWSSKeyFile)
		return true, archiveInstalledCertificate(path)
	case "--install-native-manifest":
		if len(args) == 4 {
			return true, installNativeManifest(args[1], args[2], args[3])
		}
		if len(args) != 3 {
			return true, errors.New("usage: --install-native-manifest <extension-id> <manifest-path> [launcher-path]")
		}
		executable, err := os.Executable()
		if err != nil {
			return true, err
		}
		return true, installNativeManifest(args[1], args[2], executable)
	case "--remove-native-manifests":
		if len(args) < 2 {
			return true, errors.New("usage: --remove-native-manifests <installed-host> [manifest-path ...]")
		}
		return true, removeNativeManifests(args[1], args[2:])
	default:
		return false, nil
	}
}

func archiveInstalledCertificate(path string) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for len(data) > 0 {
		block, rest := pem.Decode(data)
		if block == nil {
			break
		}
		data = rest
		if block.Type != "CERTIFICATE" {
			continue
		}
		certificate, err := parseLocalWSSCertificate(block.Bytes)
		if err != nil {
			return err
		}
		return archiveLocalWSSCertificate(path, certificate)
	}
	return fmt.Errorf("no localhost certificate found in %s", path)
}

func installNativeManifest(extensionID, path, executable string) error {
	if !extensionIDPattern.MatchString(extensionID) {
		return errors.New("the Chrome extension ID must contain 32 letters from a to p")
	}
	path, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	name, err := nativeManifestName(path)
	if err != nil {
		return err
	}
	executable, err = filepath.Abs(executable)
	if err != nil {
		return err
	}
	launcherName := filepath.Base(executable)
	if name == nativeHostName && launcherName != "tcp-mqtt-launcher" && launcherName != "tcp-mqtt-launcher.exe" {
		return errors.New("the verified native host must be registered with the release launcher")
	}
	manifest, err := json.MarshalIndent(nativeManifest{
		Name:           name,
		Description:    "tcp-mqtt native host",
		Path:           executable,
		Type:           "stdio",
		AllowedOrigins: []string{"chrome-extension://" + extensionID + "/"},
	}, "", "  ")
	if err != nil {
		return err
	}
	registrations := filepath.Join(filepath.Dir(executable), "registrations")
	record := filepath.Join(registrations, fmt.Sprintf("%x.path", sha256.Sum256([]byte(path))))
	if err := writeInstallFile(record, []byte(path)); err != nil {
		return err
	}
	return writeInstallFile(path, append(manifest, '\n'))
}

func removeNativeManifests(executable string, additionalPaths []string) error {
	registrations := filepath.Join(filepath.Dir(executable), "registrations")
	records, err := os.ReadDir(registrations)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	for _, record := range records {
		if !record.Type().IsRegular() || filepath.Ext(record.Name()) != ".path" {
			continue
		}
		recordPath := filepath.Join(registrations, record.Name())
		path, err := os.ReadFile(recordPath)
		if err != nil {
			return err
		}
		if err := removeNativeManifest(executable, string(path)); err != nil {
			return err
		}
		if err := removeIfPresent(recordPath); err != nil {
			return err
		}
	}
	for _, path := range additionalPaths {
		if err := removeNativeManifest(executable, path); err != nil {
			return err
		}
	}
	return nil
}

func removeNativeManifest(executable, path string) error {
	if !filepath.IsAbs(path) {
		return fmt.Errorf("invalid native manifest path: %q", path)
	}
	name, err := nativeManifestName(path)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var manifest nativeManifest
	if err := json.Unmarshal(data, &manifest); err != nil {
		return fmt.Errorf("read native manifest %s: %w", path, err)
	}
	if manifest.Name != name || !matchesInstalledHost(manifest.Path, executable) {
		return nil
	}
	return removeIfPresent(path)
}

func matchesInstalledHost(registered, executable string) bool {
	registered = filepath.Clean(registered)
	if registered == filepath.Clean(executable) {
		return true
	}
	switch filepath.Base(executable) {
	case "tcp-mqtt-launcher":
		return registered == filepath.Join(filepath.Dir(executable), "tcp-mqtt-host")
	case "tcp-mqtt-launcher.exe":
		return registered == filepath.Join(filepath.Dir(executable), "tcp-mqtt-host.exe")
	default:
		return false
	}
}

func nativeManifestName(path string) (string, error) {
	switch filepath.Base(path) {
	case nativeHostName + ".json":
		return nativeHostName, nil
	case legacyNativeHostName + ".json":
		return legacyNativeHostName, nil
	case devNativeHostName + ".json":
		return devNativeHostName, nil
	default:
		return "", fmt.Errorf("invalid native manifest path: %q", path)
	}
}

func removeIfPresent(path string) error {
	err := os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func writeInstallFile(path string, data []byte) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	file, err := os.CreateTemp(dir, ".tcp-mqtt-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()

	if _, err := file.Write(data); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), path)
}
