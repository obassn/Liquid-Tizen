package main

// The two optional parts: Spotify's sign-in and the SmartThings bridge.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const (
	spotifyRedirect = "http://127.0.0.1:8795/callback"
	spotifyScopes   = "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-read-currently-playing"
)

var clientShape = regexp.MustCompile(`^[0-9a-f]{32}$`)

// startSpotify signs in with PKCE, which needs no client secret.
func (s *server) startSpotify(client string, launch func(string) error, timeout time.Duration) error {
	if !clientShape.MatchString(client) {
		return errors.New("Paste the Client ID from your Spotify app. It has 32 characters. The Client Secret is not needed.")
	}
	raw := make([]byte, 48)
	rand.Read(raw)
	verifier, state := base64.RawURLEncoding.EncodeToString(raw), randomText(12)
	sum := sha256.Sum256([]byte(verifier))
	listener, err := net.Listen("tcp", "127.0.0.1:8795")
	if err != nil {
		return errors.New("Port 8795 is in use. Close other setup windows and try again.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	codes := make(chan string, 1)
	server := &http.Server{ReadHeaderTimeout: 10 * time.Second}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/callback" || r.URL.Query().Get("state") != state {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		code := r.URL.Query().Get("code")
		message := "Return to Clean Home Setup to check your connection. You can close this tab."
		if code == "" {
			message = "Spotify access was declined. Return to Clean Home Setup to try again."
		}
		fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><title>Clean Home Setup</title><body style="font:18px/1.5 system-ui;background:#10182b;color:#fff;display:grid;place-items:center;min-height:90vh"><main style="max-width:28em"><h1>Clean Home Setup</h1><p>%s</p></main>`, message)
		select {
		case codes <- code:
		default:
		}
	})
	address := "https://accounts.spotify.com/authorize?" + url.Values{"response_type": {"code"}, "client_id": {client}, "scope": {spotifyScopes},
		"redirect_uri": {spotifyRedirect}, "state": {state}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}}.Encode()
	err = s.start("spotify", func(report func(int, string)) (string, error) {
		defer cancel()
		defer func() {
			s.Lock()
			s.cancelSpotify = nil
			s.Unlock()
			stop, done := context.WithTimeout(context.Background(), time.Second)
			defer done()
			server.Shutdown(stop)
		}()
		go server.Serve(listener)
		if err := launch(address); err != nil {
			return "", err
		}
		var code string
		select {
		case <-ctx.Done():
			if ctx.Err() == context.DeadlineExceeded {
				return "", errors.New("Spotify sign-in timed out. Select Connect Spotify to try again.")
			}
			return "", errors.New("Spotify sign-in cancelled.")
		case code = <-codes:
		}
		if code == "" {
			return "", errors.New("Access declined. Select Connect Spotify to try again.")
		}
		report(70, "Finishing Spotify sign-in…")
		form := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {spotifyRedirect}, "client_id": {client}, "code_verifier": {verifier}}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://accounts.spotify.com/api/token", strings.NewReader(form.Encode()))
		if err != nil {
			return "", err
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		resp, err := (&http.Client{Timeout: 20 * time.Second}).Do(req)
		if err != nil {
			return "", errors.New("Spotify sign-in stopped. Check your connection and try again.")
		}
		defer resp.Body.Close()
		var answer struct {
			Refresh string `json:"refresh_token"`
		}
		if resp.StatusCode != http.StatusOK || json.NewDecoder(resp.Body).Decode(&answer) != nil || answer.Refresh == "" {
			return "", errors.New("Spotify refused sign-in. Check the Client ID and redirect URI in the dashboard, then try again.")
		}
		s.Lock()
		defer s.Unlock()
		if ctx.Err() != nil {
			return "", errors.New("Spotify sign-in stopped. Try again.")
		}
		updated := s.keep
		updated.SpotifyClient, updated.SpotifyRefresh = client, answer.Refresh
		if err := writeJSON("secrets.json", updated); err != nil {
			return "", err
		}
		s.keep = updated
		return "Spotify is connected.", nil
	})
	if err != nil {
		cancel()
		listener.Close()
		return err
	}
	s.Lock()
	if s.job.Running && s.job.Kind == "spotify" {
		s.cancelSpotify = cancel
	}
	s.Unlock()
	return nil
}

// prepareBridge writes the bridge program and its key into a folder the user can start it from.
func (s *server) prepareBridge() (any, error) {
	s.Lock()
	defer s.Unlock()
	if s.tv.IP == "" {
		return nil, errors.New("Connect to the TV first.")
	}
	if s.keep.BridgeKey == "" {
		key := make([]byte, 32)
		rand.Read(key)
		s.keep.BridgeKey = base64.StdEncoding.EncodeToString(key)
		if err := writeJSON("secrets.json", s.keep); err != nil {
			return nil, err
		}
	}
	folder := filepath.Join(dataFolder(), "bridge")
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return nil, err
	}
	for _, name := range []string{"server.cjs", "package.json"} {
		data, err := files.ReadFile("bundle/bridge/" + name)
		if err != nil {
			return nil, err
		}
		if err = os.WriteFile(filepath.Join(folder, name), data, 0o600); err != nil {
			return nil, err
		}
	}
	settings, _ := json.MarshalIndent(map[string]string{"tv": s.tv.IP, "key": s.keep.BridgeKey}, "", " ")
	if err := os.WriteFile(filepath.Join(folder, "settings.json"), settings, 0o600); err != nil {
		return nil, err
	}
	return map[string]string{"folder": strings.TrimSpace(folder)}, nil
}
