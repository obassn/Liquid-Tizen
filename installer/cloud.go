package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base32"
	"encoding/base64"
	"encoding/json"
	"errors"
	"regexp"
	"strings"

	"github.com/zalando/go-keyring"
)

const cloudVault = "CleanHomeSetup.PrivateOAuth"

type cloudInput struct{ Provider, Origin, Device string }

func connectCloud(in cloudInput) (map[string]string, error) {
	origin, err := haOrigin(in.Origin)
	if err != nil {
		return nil, errors.New("Enter your private authorization service HTTPS origin.")
	}
	if (in.Provider != "samsung" && in.Provider != "nest") || !regexp.MustCompile("^[A-Za-z0-9_-]{43}$").MatchString(in.Device) {
		return nil, errors.New("Paste the 43-character device key from your private authorization service.")
	}
	grant := map[string]string{"origin": origin, "device": in.Device}
	// Only ciphertext enters the installable app. The separate pairing key
	// is displayed once and never included in the saved TV profile.
	code := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(randomBytes(15))
	key := sha256.Sum256([]byte(code))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := randomBytes(gcm.NonceSize())
	raw, _ := json.Marshal(grant)
	ref := randomText(24)
	sealed := base64.StdEncoding.EncodeToString(gcm.Seal(nonce, nonce, raw, []byte(in.Provider+":"+ref)))
	if err = keyring.Set(cloudVault, ref, in.Provider+":"+sealed); err != nil {
		return nil, errors.New("Could not save this connection in the system keyring.")
	}
	return map[string]string{"ref": ref, "pair": code}, nil
}
func randomBytes(n int) []byte { b := make([]byte, n); rand.Read(b); return b }
func cloudConfig(provider, ref string) (map[string]string, error) {
	if regexp.MustCompile("^[a-f0-9]{48}$").MatchString(ref) {
		raw, e := keyring.Get(cloudVault, ref)
		if e == nil && strings.HasPrefix(raw, provider+":") {
			return map[string]string{"provider": provider, "token": ref, "sealed": strings.TrimPrefix(raw, provider+":")}, nil
		}
	}
	return nil, errors.New("Sign in to the selected smart home provider in Connections.")
}
