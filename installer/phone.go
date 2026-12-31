package main

// The web launcher cannot listen for HTTP. Only paired TV network interfaces
// get this isolated phone endpoint. It never routes requests to Setup's API.
import (
	"bytes"
	"context"
	"crypto/hmac"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"net"
	"net/http"
	"regexp"
	"sync"
	"time"
)

const phonePort = 48628

var phonePath = regexp.MustCompile("^/(open|close)/([A-Za-z0-9_-]{22})$")

type photoDashboard struct {
	owner   *server
	address string
	subnet  *net.IPNet
	srv     *http.Server
	mu      sync.Mutex
	session *phoneSession
}

type phoneSession struct {
	id, token string
	expires   time.Time
	busy      bool
	cancel    chan struct{}
}

func (s *server) refreshPhoneListeners() {
	s.phoneMu.Lock()
	defer s.phoneMu.Unlock()
	if s.phoneListeners == nil {
		s.phoneListeners = map[string]*photoDashboard{}
	}
	desired := map[string]*net.IPNet{}
	interfaces, _ := net.InterfaceAddrs()
	s.Lock()
	for _, tv := range s.tvs {
		if tv.PhotoInbox == nil || !photoKey.MatchString(tv.PhotoInbox.Key) {
			continue
		}
		for _, iface := range interfaces {
			n, ok := iface.(*net.IPNet)
			if !ok || n.IP.To4() == nil || !n.IP.IsPrivate() || !n.Contains(net.ParseIP(tv.IP)) {
				continue
			}
			if fmt.Sprintf("%s:%d", n.IP, inboxPort) == tv.PhotoInbox.Address {
				desired[fmt.Sprintf("%s:%d", n.IP, phonePort)] = n
			}
		}
	}
	s.Unlock()
	for addr, d := range s.phoneListeners {
		d.mu.Lock()
		d.clearLocked()
		d.mu.Unlock()
		if desired[addr] == nil {
			d.srv.Close()
			delete(s.phoneListeners, addr)
		}
	}
	for addr, n := range desired {
		if s.phoneListeners[addr] != nil {
			continue
		}
		ln, err := net.Listen("tcp4", addr)
		if err != nil {
			continue
		}
		d := &photoDashboard{owner: s, address: addr, subnet: n}
		d.srv = &http.Server{Handler: d, ReadTimeout: 90 * time.Second, WriteTimeout: 240 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 8192}
		s.phoneListeners[addr] = d
		go d.srv.Serve(ln)
	}
}

func (d *photoDashboard) clearLocked() {
	if d.session != nil {
		close(d.session.cancel)
		d.session = nil
	}
}

func (d *photoDashboard) control(r *http.Request, peer string, parts []string) bool {
	d.owner.Lock()
	var id string
	for _, tv := range d.owner.tvs {
		if tv.IP != peer || tv.PhotoInbox == nil || tv.PhotoInbox.Address != fmt.Sprintf("%s:%d", d.subnet.IP, inboxPort) {
			continue
		}
		expected := "CleanHome " + transferMAC(tv.PhotoInbox.Key, []byte("POST "+r.URL.Path))
		if hmac.Equal([]byte(r.Header.Get("Authorization")), []byte(expected)) {
			id = tv.ID
			break
		}
	}
	d.owner.Unlock()
	if id == "" {
		return false
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if parts[1] == "close" {
		if d.session != nil && d.session.id == id && d.session.token == parts[2] {
			d.clearLocked()
		}
		return true
	}
	if d.session != nil && d.session.busy {
		return false
	}
	d.clearLocked()
	d.session = &phoneSession{id: id, token: parts[2], expires: time.Now().Add(5 * time.Minute), cancel: make(chan struct{})}
	return true
}

func (d *photoDashboard) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	peer := net.ParseIP(host)
	if r.Host != d.address || !peer.IsPrivate() || !d.subnet.Contains(peer) {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; frame-ancestors 'none'")
	if parts := phonePath.FindStringSubmatch(r.URL.Path); parts != nil {
		h.Set("Access-Control-Allow-Origin", "*")
		h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		h.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		h.Set("Access-Control-Allow-Private-Network", "true")
		if r.Method == "OPTIONS" || r.Method == "POST" && d.control(r, host, parts) {
			w.WriteHeader(204)
			return
		}
		http.Error(w, "Forbidden", 403)
		return
	}
	d.mu.Lock()
	session := d.session
	if session == nil || time.Now().After(session.expires) {
		d.mu.Unlock()
		http.NotFound(w, r)
		return
	}
	if r.Method == "GET" && r.URL.Path == "/" {
		d.mu.Unlock()
		page, err := files.ReadFile("ui/phone.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		h.Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
		return
	}
	if session.busy || r.Method != "POST" || r.URL.Path != "/photos" || !hmac.Equal([]byte(r.Header.Get("X-Session")), []byte(session.token)) {
		d.mu.Unlock()
		http.Error(w, "Forbidden", 403)
		return
	}
	session.busy = true
	d.mu.Unlock()
	defer func() {
		d.mu.Lock()
		if d.session == session {
			d.clearLocked()
		}
		d.mu.Unlock()
	}()
	ctx, cancel := context.WithDeadline(r.Context(), session.expires)
	defer cancel()
	go func() {
		select {
		case <-session.cancel:
			cancel()
			r.Body.Close()
		case <-ctx.Done():
		}
	}()
	status := d.appendPhotos(ctx, session.id, r.Body)
	if status != 200 {
		http.Error(w, "Transfer failed", status)
		return
	}
	h.Set("Content-Type", "application/json")
	io.WriteString(w, `{"ok":true}`)
}

func phonePicture(raw []byte, index int) (picture, error) {
	stored, err := savePhoto(bytes.NewReader(raw))
	if err != nil {
		return picture{}, err
	}
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return picture{}, err
	}
	mini := image.NewRGBA(image.Rect(0, 0, 192, 108))
	for y := 0; y < 108; y++ {
		for x := 0; x < 192; x++ {
			mini.Set(x, y, img.At(x*10, y*10))
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, mini, nil); err != nil {
		return picture{}, err
	}
	return picture{ID: stored["id"], Name: fmt.Sprintf("Phone photo %d", index), Thumb: "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())}, nil
}

func (d *photoDashboard) appendPhotos(ctx context.Context, id string, r io.Reader) int {
	// Bound file count and length independently. Only the validated JPEGs are
	// staged locally. The saved TV list changes after the signed receipt.
	incoming := []picture{}
	for {
		var length uint32
		if e := binary.Read(r, binary.BigEndian, &length); e == io.EOF {
			break
		} else if e != nil {
			return 400
		}
		if length == 0 || length > maxPhotoBytes || len(incoming) >= maxPhotos {
			return 413
		}
		raw := make([]byte, length)
		if _, e := io.ReadFull(r, raw); e != nil || ctx.Err() != nil {
			return 400
		}
		p, e := phonePicture(raw, len(incoming)+1)
		if e != nil {
			return 400
		}
		incoming = append(incoming, p)
	}
	if len(incoming) == 0 {
		return 400
	}
	s := d.owner
	s.photoMu.Lock()
	s.Lock()
	photos := []picture{}
	seen := map[string]bool{}
	for _, tv := range s.tvs {
		if tv.ID == id {
			for _, p := range tv.Pick.Pictures {
				photos = append(photos, p)
				seen[p.ID] = true
			}
			break
		}
	}
	s.Unlock()
	for _, p := range incoming {
		if !seen[p.ID] {
			p.Name = fmt.Sprintf("Phone photo %d", len(photos)+1)
			photos = append(photos, p)
			seen[p.ID] = true
		}
	}
	if len(photos) > maxPhotos || ctx.Err() != nil {
		s.photoMu.Unlock()
		return 409
	}
	t, err := s.startPhotoTransfer(id, photos, "phone")
	s.photoMu.Unlock()
	if err != nil {
		return 503
	}
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			t.stop("cancelled")
		case <-ticker.C:
		}
		state := t.snapshot()
		if state.Status == "done" {
			return 200
		}
		if state.Code == "" {
			return 504
		}
	}
}
