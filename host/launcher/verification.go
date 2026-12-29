package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/sigstore/sigstore-go/pkg/bundle"
	"github.com/sigstore/sigstore-go/pkg/root"
	"github.com/sigstore/sigstore-go/pkg/verify"
)

const releaseRepository = "https://github.com/homoSanyok/tcp-mqtt"

// The release workflow sets these values when linking the launcher.
var (
	expectedCommit    string
	expectedDigest    string
	expectedWorkflow  string
	provenanceBase64  string
	trustedRootBase64 string
)

func verifyHost(path string) error {
	host, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open native host: %w", err)
	}
	defer host.Close()

	hash := sha256.New()
	if _, err := io.Copy(hash, host); err != nil {
		return fmt.Errorf("hash native host: %w", err)
	}
	digest := hash.Sum(nil)
	if hex.EncodeToString(digest) != expectedDigest {
		return errors.New("native host SHA-256 does not match the release")
	}

	data, err := base64.StdEncoding.DecodeString(provenanceBase64)
	if err != nil {
		return fmt.Errorf("decode release provenance: %w", err)
	}
	var provenance bundle.Bundle
	if err := json.Unmarshal(data, &provenance); err != nil {
		return fmt.Errorf("read release provenance: %w", err)
	}

	trustedRoots, err := readTrustedRoots()
	if err != nil {
		return err
	}
	options := []verify.VerifierOption{verify.WithObserverTimestamps(1)}
	if len(provenance.GetVerificationMaterial().GetTlogEntries()) != 0 {
		options = append(options, verify.WithTransparencyLog(1))
	}
	verifier, err := verify.NewVerifier(trustedRoots, options...)
	if err != nil {
		return err
	}
	identity, err := verify.NewShortCertificateIdentity(
		"https://token.actions.githubusercontent.com", "", "https://github.com/"+expectedWorkflow, "",
	)
	if err != nil {
		return err
	}
	result, err := verifier.Verify(&provenance, verify.NewPolicy(
		verify.WithArtifactDigest("sha256", digest),
		verify.WithCertificateIdentity(identity),
	))
	if err != nil {
		return fmt.Errorf("verify native host provenance: %w", err)
	}
	if result.Statement.GetPredicateType() != "https://slsa.dev/provenance/v1" ||
		result.Signature == nil || result.Signature.Certificate == nil {
		return errors.New("expected signed SLSA build provenance")
	}
	certificate := result.Signature.Certificate
	if expectedCommit == "" || certificate.SourceRepositoryDigest != expectedCommit ||
		!strings.EqualFold(certificate.SourceRepositoryURI, releaseRepository) {
		return errors.New("native host provenance does not match the expected repository and commit")
	}
	return nil
}

func readTrustedRoots() (root.TrustedMaterialCollection, error) {
	data, err := base64.StdEncoding.DecodeString(trustedRootBase64)
	if err != nil {
		return nil, fmt.Errorf("decode trusted roots: %w", err)
	}
	var roots root.TrustedMaterialCollection
	scanner := bufio.NewScanner(bytes.NewReader(data))
	scanner.Buffer(make([]byte, 4096), 1024*1024)
	for scanner.Scan() {
		line := bytes.TrimSpace(scanner.Bytes())
		if len(line) == 0 {
			continue
		}
		trustedRoot, err := root.NewTrustedRootFromJSON(line)
		if err != nil {
			return nil, fmt.Errorf("read trusted root: %w", err)
		}
		roots = append(roots, trustedRoot)
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	if len(roots) == 0 {
		return nil, errors.New("no Sigstore roots embedded in the launcher")
	}
	return roots, nil
}
