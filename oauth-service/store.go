package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"runtime"
)

type grant struct {
	KeyHash         [32]byte
	Access, Refresh string
	Expires         int64
}
type vault struct {
	folder  string
	box     cipher.AEAD
	context []byte
}

func randomKey() string {
	key := make([]byte, 32)
	rand.Read(key)
	return base64.RawURLEncoding.EncodeToString(key)
}

func openVault(c config) (vault, grant, error) {
	var empty grant
	v := vault{folder: c.dir, context: []byte("v1\x00" + c.provider + "\x00" + c.origin + "\x00" + c.clientID + "\x00" + c.project)}
	key, err := base64.RawURLEncoding.DecodeString(c.storageKey)
	if err != nil || len(key) != 32 || c.storageKey == c.admin {
		return v, empty, errors.New("use a separate random 32-byte base64url BROKER_STORAGE_KEY")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return v, empty, err
	}
	v.box, err = cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return v, empty, err
	}
	if err = os.MkdirAll(c.dir, 0700); err != nil {
		return v, empty, err
	}
	data, err := os.ReadFile(filepath.Join(c.dir, "grant.bin"))
	if errors.Is(err, os.ErrNotExist) {
		return v, empty, nil
	}
	if err != nil {
		return v, empty, err
	}
	plain, err := v.box.Open(nil, nil, data, v.context)
	var stored grant
	if err != nil || json.Unmarshal(plain, &stored) != nil {
		return v, empty, errors.New("cannot open saved connection")
	}
	return v, stored, nil
}

// Write to the same filesystem and synchronize before replacing the old grant.
// An empty encrypted record is a revocation tombstone.
func (v vault) save(g grant) error {
	raw, err := json.Marshal(g)
	if err != nil {
		return err
	}
	sealed := v.box.Seal(nil, nil, raw, v.context)
	f, err := os.CreateTemp(v.folder, ".broker-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(sealed); err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err = os.Rename(f.Name(), filepath.Join(v.folder, "grant.bin")); err != nil {
		return err
	}
	if runtime.GOOS == "windows" {
		return nil
	}
	dir, err := os.Open(v.folder)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func digest(value string) [32]byte { return sha256.Sum256([]byte(value)) }
