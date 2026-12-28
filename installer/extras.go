package main

// The two optional parts: Spotify's sign-in and the SmartThings bridge.

import (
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
func (s *server) startSpotify(client string) error {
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
	server := &http.Server{ReadHeaderTimeout: 10 * time.Second}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/callback" || r.URL.Query().Get("state") != state {
			http.NotFound(w, r)
			return
		}
		code := r.URL.Query().Get("code")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<body style="font:20px system-ui;background:#10182b;color:#fff;display:grid;place-items:center;height:95vh">You can close this tab and go back to the setup.`)
		s.start("spotify", func(report func(int, string)) (string, error) {
			defer func() { go func() { time.Sleep(time.Second); server.Close() }() }()
			if code == "" {
				return "", errors.New("Spotify was not connected.")
			}
			resp, err := (&http.Client{Timeout: 20 * time.Second}).PostForm("https://accounts.spotify.com/api/token", url.Values{"grant_type": {"authorization_code"},
				"code": {code}, "redirect_uri": {spotifyRedirect}, "client_id": {client}, "code_verifier": {verifier}})
			if err != nil {
				return "", errors.New("Spotify is not reachable.")
			}
			defer resp.Body.Close()
			var answer struct {
				Refresh string `json:"refresh_token"`
				Problem string `json:"error_description"`
			}
			json.NewDecoder(resp.Body).Decode(&answer)
			if answer.Refresh == "" {
				return "", fmt.Errorf("Spotify refused the sign-in. %s", answer.Problem)
			}
			s.Lock()
			s.keep.SpotifyClient, s.keep.SpotifyRefresh = client, answer.Refresh
			err = writeJSON("secrets.json", s.keep)
			s.Unlock()
			return "Spotify is connected.", err
		})
	})
	go server.Serve(listener)
	time.AfterFunc(10*time.Minute, func() { server.Close() })
	s.Lock()
	s.job = job{Kind: "spotify-wait"}
	s.Unlock()
	openBrowser("https://accounts.spotify.com/authorize?" + url.Values{"response_type": {"code"}, "client_id": {client}, "scope": {spotifyScopes},
		"redirect_uri": {spotifyRedirect}, "state": {state}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}}.Encode())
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
