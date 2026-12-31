package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/jpeg"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

// Run through an actual loopback listener. The client implements the same
// message format as Web Crypto independently of the server helpers.
func TestBackgroundTransfer(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	var raw bytes.Buffer
	if err := jpeg.Encode(&raw, image.NewRGBA(image.Rect(0, 0, 1920, 1080)), nil); err != nil {
		t.Fatal(err)
	}
	saved, err := savePhoto(bytes.NewReader(raw.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	p := picture{ID: saved["id"], Name: "Hills & sea", Thumb: "preview"}
	tv := installed{ID: "tv1", IP: "127.0.0.1", Pick: choices{Name: "My Home", SmartToken: "preserve"}, DeviceKey: "keep"}
	s := &server{tvs: []installed{tv}}
	start := func(pics []picture) *photoTransfer {
		tr, err := newPhotoTransfer(s, tv.ID, tv.IP, pics)
		if err != nil {
			t.Fatal(err)
		}
		ln, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		tr.listen(ln)
		t.Cleanup(func() { tr.stop("cancelled") })
		return tr
	}
	tr := start([]picture{p})
	state := tr.snapshot()
	if len(state.Code) != 26 || state.Seconds > 600 || state.Seconds < 590 {
		t.Fatal("pairing state")
	}
	req := func(method, path, id, secret string, want int) []byte {
		text := method + " " + path
		body := ""
		if id != "" {
			text += " " + id
			body = `{"transferId":"` + id + `"}`
		}
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(text))
		r, err := http.NewRequest(method, "http://"+state.Address+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Authorization", "CleanHome "+hex.EncodeToString(mac.Sum(nil)))
		resp, err := (&http.Client{Timeout: 3 * time.Second}).Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		wire, err := io.ReadAll(resp.Body)
		if err != nil || resp.StatusCode != want || resp.Header.Get("Access-Control-Allow-Origin") != "*" {
			t.Fatalf("HTTP %s %d expected %d, %v", path, resp.StatusCode, want, err)
		}
		if method != "GET" || want != 200 {
			return wire
		}
		if len(wire) < 28 || bytes.Contains(wire, []byte(p.Name)) || bytes.Contains(wire, []byte("preserve")) {
			t.Fatal("payload exposed")
		}
		key := sha256.Sum256([]byte("pictures:" + state.Code))
		block, _ := aes.NewCipher(key[:])
		aead, _ := cipher.NewGCM(block)
		clear, err := aead.Open(nil, wire[:12], wire[12:], []byte(path))
		if err != nil {
			t.Fatal(err)
		}
		return clear
	}
	rw := httptest.NewRecorder()
	tr.ServeHTTP(rw, httptest.NewRequest("GET", "/v1/manifest", nil))
	if rw.Code != 403 {
		t.Fatal("wrong peer allowed")
	}
	req("OPTIONS", "/v1/manifest", "", "", 204)
	req("GET", "/v1/manifest", "", "wrong", 403)
	req("GET", "/api/state", "", state.Code, 404)
	payload := req("GET", "/v1/manifest", "", state.Code, 200)
	var m transferManifest
	if json.Unmarshal(payload, &m) != nil || m.Schema != 1 || m.TransferID != state.TransferID || len(m.Pictures) != 1 {
		t.Fatal("manifest")
	}
	entry := m.Pictures[0]
	if entry.Name != p.Name || entry.Size != raw.Len() || entry.ID != "user-"+p.ID[:20] || entry.SHA256 != p.ID || bytes.Contains(payload, []byte("preview")) {
		t.Fatal("manifest fields")
	}
	for i := 0; i < 2; i++ {
		if !bytes.Equal(req("GET", "/v1/images/"+entry.ID, "", state.Code, 200), raw.Bytes()) {
			t.Fatal("invalid image")
		}
	}
	if tr.snapshot().Sent != 1 {
		t.Fatal("duplicate count")
	}
	req("POST", "/v1/ack", "wrong", state.Code, 400)
	req("POST", "/v1/ack", state.TransferID, "wrong", 403)
	if len(s.tvs[0].Pick.Pictures) != 0 {
		t.Fatal("saved before confirmation")
	}
	req("POST", "/v1/ack", state.TransferID, state.Code, 200)
	if tr.snapshot().Status != "done" || tr.snapshot().Code != "" {
		t.Fatal("still active")
	}
	var got []installed
	readJSON("tvs.json", &got)
	if len(got) != 1 || len(got[0].Pick.Pictures) != 1 || got[0].Pick.Pictures[0] != p || got[0].Pick.SmartToken != "preserve" || got[0].DeviceKey != "keep" {
		t.Fatal("unrelated data changed")
	}
	for _, reason := range []string{"expired", "cancelled"} {
		test := start([]picture{})
		test.stop(reason)
		if test.snapshot().Status != reason || test.confirm() == nil || len(s.tvs[0].Pick.Pictures) != 1 {
			t.Fatal("inactive transfer changed selection")
		}
	}
	clear := start([]picture{})
	state = clear.snapshot()
	req("GET", "/v1/manifest", "", state.Code, 200)
	req("POST", "/v1/ack", state.TransferID, state.Code, 200)
	if len(s.tvs[0].Pick.Pictures) != 0 {
		t.Fatal("clear")
	}
	if err := os.WriteFile(picturePath(p.ID), []byte("changed"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, pics := range [][]picture{nil, {p}, {{ID: "invalid"}}, make([]picture, maxPhotos+1)} {
		if _, err := newPhotoTransfer(s, tv.ID, tv.IP, pics); err == nil {
			t.Fatal("invalid selection accepted")
		}
	}
}
