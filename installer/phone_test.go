package main

import (
	"bytes"
	"encoding/json"
	"net"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// No real interfaces or TV sockets. The setup handler can only serve the
// phone page during a signed session on the paired TV's subnet.
func TestPhoneDashboard(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	inbox := newPhotoInbox("192.168.10.8")
	if inbox == nil || newPhotoInbox("203.0.113.1") != nil || inbox.Key == newPhotoInbox("192.168.10.8").Key {
		t.Fatal("pairing scope")
	}
	s := &server{tvs: []installed{{ID: "fixture", IP: "192.168.10.20", PhotoInbox: inbox}}}
	state, err := s.state()
	if err != nil {
		t.Fatal(err)
	}
	public, _ := json.Marshal(state)
	if bytes.Contains(public, []byte(inbox.Key)) {
		t.Fatal("pairing key exposed to setup UI")
	}
	app := map[string][]byte{"config.xml": []byte(`<tizen:application id="ClnHome001.Launcher"/>`)}
	var stamp string
	for _, pair := range []*photoInbox{inbox, newPhotoInbox("192.168.10.8")} {
		_, err = personalise(app, choices{Name: "Clean Home", Icon: "home"}, secrets{}, pair)
		if err != nil {
			t.Fatal(err)
		}
		var cfg struct {
			Stamp      string
			PhotoInbox *photoInbox
		}
		encoded := strings.TrimSuffix(strings.TrimPrefix(string(app["config.js"]), "window.TV_CONFIG="), ";\n")
		if json.Unmarshal([]byte(encoded), &cfg) != nil || cfg.PhotoInbox == nil || *cfg.PhotoInbox != *pair || cfg.Stamp == "" || stamp != "" && stamp != cfg.Stamp {
			t.Fatal("incorrect pairing or stamp")
		}
		stamp = cfg.Stamp
	}
	d := &photoDashboard{owner: s, address: "192.168.10.8:48628", subnet: &net.IPNet{IP: net.ParseIP("192.168.10.8").To4(), Mask: net.CIDRMask(24, 32)}}
	const code = "abcdefghijklmnopqrstuv"
	check := func(method, path, peer, key, token string, want int) {
		t.Helper()
		r := httptest.NewRequest(method, "http://"+d.address+path, nil)
		r.RemoteAddr = peer + ":3333"
		r.Header.Set("Authorization", "CleanHome "+transferMAC(key, []byte(method+" "+path)))
		r.Header.Set("X-Session", token)
		w := httptest.NewRecorder()
		d.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d expected %d", method, path, w.Code, want)
		}
	}
	tv, phone := "192.168.10.20", "192.168.10.23"
	check("GET", "/", phone, "", "", 404)
	check("POST", "/open/"+code, tv, "wrong", "", 403)
	check("POST", "/open/"+code, phone, inbox.Key, "", 403)
	check("POST", "/open/"+code, tv, inbox.Key, "", 204)
	check("GET", "/", "192.168.11.20", "", "", 404)
	check("GET", "/", "203.0.113.8", "", "", 404)
	check("POST", "/photos", phone, "", "wrong", 403)
	check("POST", "/close/"+code, tv, inbox.Key, "", 204)
	check("POST", "/photos", phone, "", code, 404)
	check("POST", "/open/"+code, tv, inbox.Key, "", 204)
	d.session.expires = time.Now().Add(-1 * time.Second)
	check("POST", "/photos", phone, "", code, 404)
}
