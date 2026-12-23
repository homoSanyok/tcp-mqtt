package main

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const (
	localWSSHost          = "localhost"
	localWSSIdentity      = "tcp-mqtt localhost"
	localWSSLifetime      = 365 * 24 * time.Hour
	localWSSRenewal       = 7 * 24 * time.Hour
	localWSSTimeout       = 2 * time.Minute
	localNSSVerifyTimeout = 5 * time.Second
)

func localWSSFile() (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("locate the installed host: %w", err)
	}
	return filepath.Join(filepath.Dir(executable), localWSSKeyFile), nil
}

func loadLocalWSSCertificate(path string) (*x509.Certificate, error) {
	pair, err := tls.LoadX509KeyPair(path, path)
	if err != nil {
		return nil, err
	}
	return parseLocalWSSCertificate(pair.Certificate[0])
}

func parseLocalWSSCertificate(der []byte) (*x509.Certificate, error) {
	certificate, err := x509.ParseCertificate(der)
	if err != nil {
		return nil, err
	}
	if certificate.IsCA || certificate.Subject.CommonName != localWSSIdentity ||
		len(certificate.DNSNames) != 1 || certificate.DNSNames[0] != localWSSHost ||
		len(certificate.IPAddresses) != 0 || len(certificate.URIs) != 0 || len(certificate.EmailAddresses) != 0 ||
		len(certificate.ExtKeyUsage) != 1 || certificate.ExtKeyUsage[0] != x509.ExtKeyUsageServerAuth ||
		certificate.KeyUsage != x509.KeyUsageDigitalSignature {
		return nil, errors.New("expected a tcp-mqtt server certificate for localhost")
	}
	return certificate, nil
}

func localWebSocketTLS() (*webSocketTLSConfig, error) {
	path, err := localWSSFile()
	if err != nil {
		return nil, err
	}
	certificate, err := loadLocalWSSCertificate(path)
	if err != nil {
		return nil, fmt.Errorf("load local WSS certificate: %w", err)
	}
	if err := verifyLocalWSSTrust(certificate); err != nil {
		return nil, fmt.Errorf("verify local WSS certificate trust: %w", err)
	}
	return &webSocketTLSConfig{CertFile: path, KeyFile: path}, nil
}

func setupLocalWSS() error {
	path, err := localWSSFile()
	if err != nil {
		return err
	}
	certificate, err := prepareLocalWSSCertificate(path)
	if err != nil {
		return err
	}
	if err := verifyLocalWSSTrust(certificate); err == nil {
		return nil
	}
	return trustLocalWSSCertificate(certificate)
}

func verifyLocalWSSTrust(certificate *x509.Certificate) error {
	if runtime.GOOS == "linux" {
		nss, err := localNSSDatabase()
		if err != nil {
			return err
		}
		ctx, cancel := context.WithTimeout(context.Background(), localNSSVerifyTimeout)
		defer cancel()
		nickname := localNSSNickname(certificate)
		if !nss.contains(ctx, nickname, certificate) {
			return errors.New("localhost certificate is missing from Chromium's NSS database")
		}
		_, err = nss.run(ctx, "-V", "-n", nickname, "-u", "V")
		return err
	}
	_, err := certificate.Verify(x509.VerifyOptions{DNSName: localWSSHost})
	return err
}

func prepareLocalWSSCertificate(path string) (*x509.Certificate, error) {
	certificate, err := loadLocalWSSCertificate(path)
	if err == nil {
		if err := archiveLocalWSSCertificate(path, certificate); err != nil {
			return nil, err
		}
		now := time.Now()
		if !now.Before(certificate.NotBefore) && now.Add(localWSSRenewal).Before(certificate.NotAfter) {
			return certificate, nil
		}
	}
	if err := createLocalWSSCertificate(path); err != nil {
		return nil, fmt.Errorf("create local WSS certificate: %w", err)
	}
	certificate, err = loadLocalWSSCertificate(path)
	if err != nil {
		return nil, err
	}
	if err := archiveLocalWSSCertificate(path, certificate); err != nil {
		return nil, err
	}
	return certificate, nil
}

func localWSSCertificateName(certificate *x509.Certificate) string {
	return fmt.Sprintf("%x.pem", sha256.Sum256(certificate.Raw))
}

func archiveLocalWSSCertificate(path string, certificate *x509.Certificate) error {
	publicPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: certificate.Raw})
	archivePath := filepath.Join(filepath.Dir(path), "certificates", localWSSCertificateName(certificate))
	if err := writeInstallFile(archivePath, publicPEM); err != nil {
		return fmt.Errorf("archive local WSS certificate: %w", err)
	}
	return nil
}

func createLocalWSSCertificate(path string) error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return err
	}
	serial.Add(serial, big.NewInt(1))
	now := time.Now()
	leaf := &x509.Certificate{
		SerialNumber:          serial,
		Subject:               pkix.Name{CommonName: localWSSIdentity},
		NotBefore:             now.Add(-time.Hour),
		NotAfter:              now.Add(localWSSLifetime),
		DNSNames:              []string{localWSSHost},
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	certificate, err := x509.CreateCertificate(rand.Reader, leaf, leaf, &key.PublicKey, key)
	if err != nil {
		return err
	}
	privateKey, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(path), ".localhost-tls-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	defer file.Close()
	if err := pem.Encode(file, &pem.Block{Type: "CERTIFICATE", Bytes: certificate}); err != nil {
		return err
	}
	if err := pem.Encode(file, &pem.Block{Type: "PRIVATE KEY", Bytes: privateKey}); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), path)
}

func trustLocalWSSCertificate(certificate *x509.Certificate) error {
	if !bytes.Equal(certificate.RawSubject, certificate.RawIssuer) ||
		certificate.CheckSignature(certificate.SignatureAlgorithm, certificate.RawTBSCertificate, certificate.Signature) != nil {
		return errors.New("expected a self-signed tcp-mqtt localhost certificate")
	}
	publicPEM, err := os.CreateTemp("", "tcp-mqtt-localhost-*.pem")
	if err != nil {
		return err
	}
	defer os.Remove(publicPEM.Name())
	defer publicPEM.Close()
	if err := pem.Encode(publicPEM, &pem.Block{Type: "CERTIFICATE", Bytes: certificate.Raw}); err != nil {
		return err
	}
	if err := publicPEM.Close(); err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), localWSSTimeout)
	defer cancel()
	switch runtime.GOOS {
	case "darwin":
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		keychain := filepath.Join(home, "Library", "Keychains", "login.keychain-db")
		_, err = runLocalTrustCommand(ctx, "/usr/bin/security", "add-trusted-cert", "-r", "trustRoot", "-p", "ssl", "-k", keychain, publicPEM.Name())
		return err
	case "windows":
		systemRoot := os.Getenv("SystemRoot")
		if !filepath.IsAbs(systemRoot) {
			return errors.New("could not locate Windows System32")
		}
		certutil := filepath.Join(systemRoot, "System32", "certutil.exe")
		_, err := runLocalTrustCommand(ctx, certutil, "-user", "-f", "-addstore", "Root", publicPEM.Name())
		return err
	case "linux":
		nss, err := localNSSDatabase()
		if err != nil {
			return err
		}
		return nss.trust(ctx, certificate, publicPEM.Name())
	default:
		return errors.New("run the tcp-mqtt installer to configure local WSS trust")
	}
}

func runLocalTrustCommand(ctx context.Context, executable string, args ...string) ([]byte, error) {
	output, err := exec.CommandContext(ctx, executable, args...).CombinedOutput()
	if ctx.Err() != nil {
		return nil, fmt.Errorf("certificate trust command timed out: %w", ctx.Err())
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w (%s)", filepath.Base(executable), err, strings.TrimSpace(string(output)))
	}
	return output, nil
}

type nssDatabase struct {
	certutil string
	dir      string
}

func localNSSDatabase() (nssDatabase, error) {
	certutil, err := exec.LookPath("certutil")
	if err != nil {
		return nssDatabase{}, errors.New("install certutil (libnss3-tools on Debian/Ubuntu, nss-tools on Fedora/RHEL) and try again")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return nssDatabase{}, err
	}
	legacy := filepath.Join(home, ".pki", "nssdb")
	current := filepath.Join(home, ".local", "share", "pki", "nssdb")
	// Use the legacy path for older Chromium versions if neither database exists.
	if _, err := os.Stat(filepath.Join(legacy, "cert9.db")); errors.Is(err, os.ErrNotExist) {
		if _, err := os.Stat(filepath.Join(current, "cert9.db")); err == nil {
			return nssDatabase{certutil: certutil, dir: current}, nil
		}
	}
	return nssDatabase{certutil: certutil, dir: legacy}, nil
}

func localNSSNickname(certificate *x509.Certificate) string {
	return fmt.Sprintf("%s %x", localWSSIdentity, sha256.Sum256(certificate.Raw))
}

func (nss nssDatabase) run(ctx context.Context, args ...string) ([]byte, error) {
	return runLocalTrustCommand(ctx, nss.certutil, append(args, "-d", "sql:"+nss.dir)...)
}

func (nss nssDatabase) contains(ctx context.Context, nickname string, certificate *x509.Certificate) bool {
	output, err := nss.run(ctx, "-L", "-n", nickname, "-r")
	return err == nil && bytes.Equal(output, certificate.Raw)
}

func (nss nssDatabase) trust(ctx context.Context, certificate *x509.Certificate, publicPEM string) error {
	if err := os.MkdirAll(nss.dir, 0700); err != nil {
		return err
	}
	if _, err := os.Stat(filepath.Join(nss.dir, "cert9.db")); errors.Is(err, os.ErrNotExist) {
		if _, err := nss.run(ctx, "-N", "--empty-password"); err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	nickname := localNSSNickname(certificate)
	if nss.contains(ctx, nickname, certificate) {
		_, err := nss.run(ctx, "-M", "-n", nickname, "-t", "P,,")
		return err
	}
	_, err := nss.run(ctx, "-A", "-n", nickname, "-t", "P,,", "-i", publicPEM)
	return err
}
