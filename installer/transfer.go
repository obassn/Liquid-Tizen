package main

// Desktop-only controls start a short-lived LAN server. The LAN handler
// exposes the selected JPEGs and a signed manifest, never the setup API.
import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base32"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const transferLifetime = 10 * time.Minute

type transferImage struct {
	ID     string `json:"id"`
	SHA256 string `json:"sha256"`
	Name   string `json:"name"`
	Size   int    `json:"size"`
}
type transferManifest struct {
	Schema     int             `json:"schema"`
	TransferID string          `json:"transferId"`
	Pictures   []transferImage `json:"pictures"`
}
type transferState struct {
	TransferID string `json:"transferId"`
	Address    string `json:"address,omitempty"`
	Code       string `json:"code,omitempty"`
	Status     string `json:"status"`
	Sent       int    `json:"sent"`
	Total      int    `json:"total"`
	Seconds    int    `json:"seconds"`
	Problem    string `json:"problem,omitempty"`
}

type photoTransfer struct {
	owner          *server
	tvID, ip, code string
	manifest       []byte
	byID           map[string]string
	server         *http.Server
	expires        time.Time

	mu       sync.Mutex
	state    transferState
	pictures []picture
	sent     map[string]bool
	timer    *time.Timer
}

// The local setup API requires an explicit empty array to clear photos.
func (s *server) manageTransfer(r *http.Request) (transferState, error) {
	var q struct {
		Op         string    `json:"op"`
		TV         string    `json:"tv"`
		TransferID string    `json:"transferId"`
		Pictures   []picture `json:"pictures"`
	}
	var empty transferState
	body, err := io.ReadAll(io.LimitReader(r.Body, (2<<20)+1))
	if r.Method != "POST" || err != nil || len(body) > 2<<20 || json.Unmarshal(body, &q) != nil || q.TV == "" {
		return empty, errors.New("Invalid photo request.")
	}
	s.photoMu.Lock()
	defer s.photoMu.Unlock()
	t := s.transfer
	if q.Op == "start" {
		if t != nil && t.snapshot().Code != "" {
			return empty, errors.New("A background transfer is already open. Finish or cancel it first.")
		}
		s.Lock()
		var ip string
		for _, tv := range s.tvs {
			if tv.ID == q.TV {
				ip = tv.IP
				break
			}
		}
		s.Unlock()
		addr := net.ParseIP(ip).To4()
		if addr == nil || !addr.IsPrivate() {
			return empty, errors.New("Select a saved TV on a private home network.")
		}
		t, err = newPhotoTransfer(s, q.TV, ip, q.Pictures)
		if err != nil {
			return empty, err
		}
		// UDP connect selects the interface without sending a packet.
		route, e := net.DialUDP("udp4", nil, &net.UDPAddr{IP: addr, Port: 80})
		if e != nil {
			return empty, errors.New("Connect this computer to the TV’s home network.")
		}
		local := route.LocalAddr().(*net.UDPAddr).IP
		route.Close()
		if !local.IsPrivate() || local.Equal(addr) {
			return empty, errors.New("Check the TV address and connect to the same private network.")
		}
		ln, e := net.ListenTCP("tcp4", &net.TCPAddr{IP: local})
		if e != nil {
			return empty, errors.New("Unable to start a local transfer. Check the network and retry.")
		}
		t.listen(ln)
		s.transfer = t
	} else {
		if t == nil || q.TV != t.tvID || q.TransferID != t.snapshot().TransferID {
			return empty, errors.New("This transfer has ended. Try again.")
		}
		switch q.Op {
		case "cancel":
			t.stop("cancelled")
		case "status":
		default:
			return empty, errors.New("Invalid transfer action.")
		}
	}
	return t.snapshot(), nil
}

func readTransferImage(id string) ([]byte, error) {
	f, err := os.Open(picturePath(id))
	if err != nil {
		return nil, errors.New("The original photo is missing.")
	}
	defer f.Close()
	raw, err := io.ReadAll(io.LimitReader(f, maxPhotoBytes+1))
	if err != nil || len(raw) > maxPhotoBytes || digestPhoto(raw) != id {
		return nil, errors.New("The original photo changed.")
	}
	return raw, nil
}
func newPhotoTransfer(s *server, id, ip string, pics []picture) (*photoTransfer, error) {
	if pics == nil || len(pics) > maxPhotos {
		return nil, errors.New("Choose up to 24 backgrounds.")
	}
	var secret [16]byte
	rand.Read(secret[:])
	m := transferManifest{Schema: 1, TransferID: randomText(16), Pictures: []transferImage{}}
	t := &photoTransfer{owner: s, tvID: id, ip: ip, pictures: pics, code: base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(secret[:]), byID: map[string]string{}, sent: map[string]bool{}}
	for _, p := range pics {
		if !photoKey.MatchString(p.ID) || len(p.Name) > 256 || len(p.Thumb) > 64<<10 {
			return nil, errors.New("Invalid photo entry. Remove and add it again.")
		}
		key := "user-" + p.ID[:20]
		if _, duplicate := t.byID[key]; duplicate {
			return nil, errors.New("Remove duplicate photos and try again.")
		}
		raw, err := readTransferImage(p.ID)
		if err != nil {
			return nil, fmt.Errorf("%s Add %q again.", err, p.Name)
		}
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(raw))
		if err != nil || cfg.Width != 1920 || cfg.Height != 1080 {
			return nil, fmt.Errorf("Add %q again as a 1080p photo.", p.Name)
		}
		if _, err = jpeg.Decode(bytes.NewReader(raw)); err != nil {
			return nil, fmt.Errorf("Incomplete photo. Add %q again.", p.Name)
		}
		t.byID[key] = p.ID
		m.Pictures = append(m.Pictures, transferImage{key, p.ID, p.Name, len(raw)})
	}
	t.manifest, _ = json.Marshal(m)
	t.state = transferState{Status: "waiting", Total: len(pics), Code: t.code, TransferID: m.TransferID}
	return t, nil
}

func (t *photoTransfer) listen(ln net.Listener) {
	t.state.Address = ln.Addr().String()
	t.expires = time.Now().Add(transferLifetime)
	t.server = &http.Server{Handler: t, ReadTimeout: 8 * time.Second, WriteTimeout: 45 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192}
	t.timer = time.AfterFunc(transferLifetime, func() { t.stop("expired") })
	go func() {
		if err := t.server.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			t.stop("failed")
		}
	}()
}
func (t *photoTransfer) snapshot() transferState {
	t.mu.Lock()
	defer t.mu.Unlock()
	state := t.state
	if state.Code != "" {
		state.Seconds = max(0, int(time.Until(t.expires).Seconds()))
	}
	return state
}
func (t *photoTransfer) stop(reason string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.state.Code == "" {
		return
	}
	t.finishLocked(reason)
}
func (t *photoTransfer) finishLocked(reason string) {
	t.state.Status = reason
	t.state.Code = ""
	t.pictures = nil
	t.timer.Stop()
	if reason == "done" {
		// Flush the acknowledgment response before closing active connections.
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if t.server.Shutdown(ctx) != nil {
				t.server.Close()
			}
		}()
	} else {
		t.server.Close()
	}
}

func (t *photoTransfer) mac(b []byte) string {
	mac := hmac.New(sha256.New, []byte(t.code))
	mac.Write(b)
	return hex.EncodeToString(mac.Sum(nil))
}

// Encrypted responses use nonce || ciphertext || tag. Binding the route as
// associated data prevents exchanging two valid responses within one session.
func (t *photoTransfer) send(w http.ResponseWriter, path string, data []byte) bool {
	key := sha256.Sum256([]byte("pictures:" + t.code))
	block, err := aes.NewCipher(key[:])
	if err != nil {
		http.Error(w, "Encryption failed", 500)
		return false
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		http.Error(w, "Encryption failed", 500)
		return false
	}
	sealed := aead.Seal(nil, nil, data, []byte(path))
	w.Header().Set("Content-Type", "application/octet-stream")
	n, err := w.Write(sealed)
	return err == nil && n == len(sealed)
}
func (t *photoTransfer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || host != t.ip {
		http.Error(w, "Forbidden", 403)
		return
	}
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("X-Content-Type-Options", "nosniff")
	if r.Method == "OPTIONS" {
		h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		h.Set("Access-Control-Allow-Private-Network", "true")
		w.WriteHeader(204)
		return
	}
	p := r.URL.Path
	signed := r.Method + " " + p
	state := t.snapshot()
	if state.Code == "" || time.Now().After(t.expires) {
		http.Error(w, "Expired", 410)
		return
	}
	if r.Method == "POST" && p == "/v1/ack" {
		var ack struct {
			TransferID string `json:"transferId"`
		}
		body, e := io.ReadAll(io.LimitReader(r.Body, 1025))
		if e != nil || len(body) > 1024 || json.Unmarshal(body, &ack) != nil || ack.TransferID != state.TransferID {
			http.Error(w, "Invalid acknowledgment", 400)
			return
		}
		signed += " " + ack.TransferID
	} else if r.Method != "GET" {
		http.Error(w, "Unsupported method", 405)
		return
	}
	if !hmac.Equal([]byte(r.Header.Get("Authorization")), []byte("CleanHome "+t.mac([]byte(signed)))) {
		http.Error(w, "Forbidden", 403)
		return
	}
	switch {
	case p == "/v1/manifest":
		t.mu.Lock()
		if t.state.Status == "waiting" {
			t.state.Status = "receiving"
		}
		t.mu.Unlock()
		t.send(w, p, t.manifest)
	case strings.HasPrefix(p, "/v1/images/"):
		key := strings.TrimPrefix(p, "/v1/images/")
		id, ok := t.byID[key]
		if !ok {
			http.NotFound(w, r)
			return
		}
		raw, e := readTransferImage(id)
		if e != nil {
			http.Error(w, "Photo unavailable", 409)
			return
		}
		if t.send(w, p, raw) {
			t.mu.Lock()
			t.sent[key] = true
			t.state.Sent = len(t.sent)
			t.mu.Unlock()
		}
	case p == "/v1/ack" && r.Method == "POST":
		if err := t.confirm(); err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		h.Set("Content-Type", "application/json")
		io.WriteString(w, `{"ok":true}`)
	default:
		http.NotFound(w, r)
	}
}

// Only a signed acknowledgment commits the new photo list. Other TV
// settings may have changed while the transfer was running.
func (t *photoTransfer) confirm() error {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.state.Code == "" || time.Now().After(t.expires) {
		return errors.New("Transfer ended.")
	}
	s := t.owner
	s.Lock()
	defer s.Unlock()
	for i, entry := range s.tvs {
		if entry.ID != t.tvID || entry.IP != t.ip {
			continue
		}
		updated := append([]installed(nil), s.tvs...)
		updated[i].Pick.Pictures = t.pictures
		if err := writeJSON("tvs.json", updated); err != nil {
			t.state.Problem = "The TV confirmed receipt, but Setup could not save the selection. Check available disk space and retry."
			return errors.New("Save failed.")
		}
		s.tvs = updated
		t.state.Problem = ""
		t.finishLocked("done")
		return nil
	}
	return errors.New("The selected TV changed.")
}
