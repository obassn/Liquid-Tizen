package main

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

type spotifyTransport func(*http.Request) (*http.Response, error)

func (fn spotifyTransport) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

// No external browser or live account. Only use the loopback callback after
// Setup has successfully acquired the registered redirect port.
func TestSpotifyGuide(t *testing.T) {
	s := &server{}
	client := strings.Repeat("a", 32)
	opened := make(chan string, 1)
	launch := func(address string) error { opened <- address; return nil }
	if s.startSpotify("invalid", launch, time.Second) == nil {
		t.Fatal("invalid Client ID accepted")
	}
	start := func(timeout time.Duration) *url.URL {
		t.Helper()
		if err := s.startSpotify(client, launch, timeout); err != nil {
			t.Fatal(err)
		}
		select {
		case addr := <-opened:
			u, err := url.Parse(addr)
			if err != nil || u.Scheme != "https" || u.Host != "accounts.spotify.com" || u.Path != "/authorize" {
				t.Fatal("wrong authorization URL")
			}
			q := u.Query()
			if q.Get("client_id") != client || q.Get("redirect_uri") != spotifyRedirect || q.Get("state") == "" || q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") == "" || q.Has("client_secret") {
				t.Fatal("invalid authorization options")
			}
			return u
		case <-time.After(3 * time.Second):
			t.Fatal("browser was not opened")
		}
		return nil
	}
	finished := func(reason string) {
		t.Helper()
		end := time.Now().Add(4 * time.Second)
		for s.busy() && time.Now().Before(end) {
			time.Sleep(10 * time.Millisecond)
		}
		s.Lock()
		defer s.Unlock()
		if s.job.Running || s.job.Kind != "spotify" || !strings.Contains(s.job.Error, reason) || s.keep.SpotifyRefresh != "" {
			t.Fatalf("expected %q, got %+v", reason, s.job)
		}
	}
	u := start(15 * time.Second)
	callback := func(state string, want int) {
		t.Helper()
		r, err := (&http.Client{Timeout: 2 * time.Second}).Get(spotifyRedirect + "?error=access_denied&state=" + url.QueryEscape(state))
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		if r.StatusCode != want {
			t.Fatalf("response %d", r.StatusCode)
		}
	}
	callback("wrong", 404)
	callback(u.Query().Get("state"), 200)
	finished("declined")
	start(15 * time.Second)
	s.api(httptest.NewRecorder(), httptest.NewRequest("POST", "/api/spotify-cancel", nil))
	finished("cancelled")
	start(120 * time.Millisecond)
	finished("timed out")
	if err := s.startSpotify(client, func(string) error { return errors.New("browser unavailable") }, time.Second); err != nil {
		t.Fatal(err)
	}
	finished("browser unavailable")

	// Exercise a successful token exchange without sending anything to Spotify.
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	previous := http.DefaultTransport
	defer func() { http.DefaultTransport = previous }()
	http.DefaultTransport = spotifyTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host == "127.0.0.1:8795" {
			return previous.RoundTrip(r)
		}
		if r.Method != "POST" || r.URL.String() != "https://accounts.spotify.com/api/token" || r.FormValue("client_id") != client || r.FormValue("code") != "fixture-code" || r.FormValue("redirect_uri") != spotifyRedirect || r.FormValue("code_verifier") == "" || r.FormValue("client_secret") != "" {
			return nil, errors.New("unexpected request during test")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"refresh_token":"fixture-refresh"}`)), Header: make(http.Header)}, nil
	})
	u = start(10 * time.Second)
	resp, err := (&http.Client{Timeout: 2 * time.Second}).Get(spotifyRedirect + "?code=fixture-code&state=" + url.QueryEscape(u.Query().Get("state")))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	end := time.Now().Add(4 * time.Second)
	for s.busy() && time.Now().Before(end) {
		time.Sleep(10 * time.Millisecond)
	}
	s.Lock()
	defer s.Unlock()
	if s.job.Running || s.job.Error != "" || s.keep.SpotifyClient != client || s.keep.SpotifyRefresh != "fixture-refresh" {
		t.Fatal("Spotify connection was not saved")
	}
	if strings.Contains(s.job.Log, "fixture") {
		t.Fatal("credential leaked in job status")
	}
}
