package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/base64"
	"github.com/zalando/go-keyring"
	"strings"
	"testing"
)

func TestPrivateGrant(t *testing.T) {
	keyring.MockInit()
	device := strings.Repeat("x", 43)
	for _, provider := range []string{"samsung", "nest"} {
		if _, err := connectCloud(cloudInput{provider, "http://example.org", device}); err == nil {
			t.Fatal("accepted HTTP")
		}
		result, err := connectCloud(cloudInput{provider, "https://example.org", device})
		if err != nil {
			t.Fatal(err)
		}
		cfg, err := cloudConfig(provider, result["ref"])
		if err != nil || len(result["pair"]) != 24 || strings.Contains(cfg["sealed"], device) {
			t.Fatal("bad grant")
		}
		key := sha256.Sum256([]byte(result["pair"]))
		block, _ := aes.NewCipher(key[:])
		aead, _ := cipher.NewGCM(block)
		raw, err := base64.StdEncoding.DecodeString(cfg["sealed"])
		if err != nil || len(raw) < 28 {
			t.Fatal("bad envelope")
		}
		grant, err := aead.Open(nil, raw[:12], raw[12:], []byte(provider+":"+cfg["token"]))
		if err != nil || !strings.Contains(string(grant), device) {
			t.Fatal("cannot pair")
		}
		if _, err = aead.Open(nil, raw[:12], raw[12:], []byte("other:"+cfg["token"])); err == nil {
			t.Fatal("cross-provider decryption")
		}
	}
}
