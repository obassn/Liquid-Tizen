package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/zalando/go-keyring"
)

const haVault = "CleanHomeSetup.HomeAssistant"

type haGrant struct{ Origin, Client, Refresh string }

func haOrigin(raw string) (string, error) {
	u, e := url.Parse(strings.TrimSpace(raw))
	if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || strings.ContainsAny(raw, "\\\r\n\t") {
		return "", errors.New("Enter only your Home Assistant HTTPS address, including the port if needed.")
	}
	return "https://" + u.Host, nil
}
func haConfig(ref string) (map[string]string, error) {
	if !regexp.MustCompile("^[a-zA-Z0-9_-]{20,80}$").MatchString(ref) {
		return nil, errors.New("Sign in to Home Assistant under Connections.")
	}
	raw, err := keyring.Get(haVault, ref)
	var grant haGrant
	if err != nil || json.Unmarshal([]byte(raw), &grant) != nil || grant.Refresh == "" {
		return nil, errors.New("Unlock your system keyring or reconnect Home Assistant.")
	}
	return map[string]string{"provider": "ha", "origin": grant.Origin, "client": grant.Client, "token": grant.Refresh}, nil
}

func connectHA(ctx context.Context, address string, launch func(string) error, client *http.Client) (map[string]string, error) {
	base, err := haOrigin(address)
	if err != nil {
		return nil, err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	defer listener.Close()
	id := "http://" + listener.Addr().String() + "/"
	state := randomText(24)
	verifier := make([]byte, 48)
	if _, err = rand.Read(verifier); err != nil {
		return nil, err
	}
	proof := base64.RawURLEncoding.EncodeToString(verifier)
	challenge := sha256.Sum256([]byte(proof))
	codes := make(chan string, 1)
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/callback" || r.Host != listener.Addr().String() || r.URL.Query().Get("state") != state {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		io.WriteString(w, "Return to Clean Home Setup to check your connection.")
		select {
		case codes <- r.URL.Query().Get("code"):
		default:
		}
	})}
	go server.Serve(listener)
	defer server.Close()
	q := url.Values{"client_id": {id}, "redirect_uri": {id + "callback"}, "response_type": {"code"}, "state": {state}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(challenge[:])}}
	if err = launch(base + "/auth/authorize?" + q.Encode()); err != nil {
		return nil, err
	}
	var code string
	select {
	case <-ctx.Done():
		return nil, errors.New("Sign-in timed out. Try again.")
	case code = <-codes:
	}
	if code == "" {
		return nil, errors.New("Home Assistant access was declined.")
	}
	form := url.Values{"client_id": {id}, "grant_type": {"authorization_code"}, "code": {code}, "code_verifier": {proof}, "redirect_uri": {id + "callback"}}
	req, err := http.NewRequestWithContext(ctx, "POST", base+"/auth/token", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	secure := *client
	secure.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := secure.Do(req)
	if err != nil {
		return nil, errors.New("Cannot reach Home Assistant. Check its HTTPS certificate.")
	}
	defer resp.Body.Close()
	var credentials struct {
		Refresh string `json:"refresh_token"`
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 65536)).Decode(&credentials) != nil || credentials.Refresh == "" {
		return nil, errors.New("Home Assistant did not authorize this connection.")
	}
	ref := randomText(24)
	raw, _ := json.Marshal(haGrant{base, id, credentials.Refresh})
	if keyring.Set(haVault, ref, string(raw)) != nil {
		return nil, errors.New("Unlock your system credential store and try again.")
	}
	return map[string]string{"ref": ref, "origin": base}, nil
}
