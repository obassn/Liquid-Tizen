package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/zalando/go-keyring"
)

func TestHAOrigin(t *testing.T) {
	for _, raw := range []string{"", "https://", "http://ha.local:8123", "https://me:password@ha.local", "https://ha.local/auth", "https://ha.local?token=xyz", "https://ha.local#x", "https://ha.local\n"} {
		if _, err := haOrigin(raw); err == nil {
			t.Errorf("accepted invalid address %q", raw)
		}
	}
	if origin, err := haOrigin(" https://ha.local:8123/ "); err != nil || origin != "https://ha.local:8123" {
		t.Fatal("failed to normalize origin")
	}
}

func TestHAConnection(t *testing.T) {
	keyring.MockInit()
	const refresh = "fixture-refresh-private"
	const code = "fixture-one-time-code"
	// Use only local HTTPS and the actual callback listener. Never launch a browser.
	exchanged := make(chan url.Values, 1)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.URL.Path != "/auth/token" || r.URL.RawQuery != "" || r.ParseForm() != nil {
			t.Error("unexpected request to authorization server")
			http.Error(w, "bad token request", 400)
			return
		}
		exchanged <- r.PostForm
		json.NewEncoder(w).Encode(map[string]string{"refresh_token": refresh, "access_token": "fixture-access-private"})
	}))
	defer server.Close()
	var clientID, challenge string
	launch := func(addr string) error {
		u, err := url.Parse(addr)
		if err != nil || u.Scheme+"://"+u.Host != server.URL || u.Path != "/auth/authorize" {
			t.Fatal("invalid authorize URL")
		}
		q := u.Query()
		clientID, challenge = q.Get("client_id"), q.Get("code_challenge")
		if !strings.HasPrefix(clientID, "http://127.0.0.1:") || q.Get("redirect_uri") != clientID+"callback" || q.Get("response_type") != "code" || q.Get("state") == "" || challenge == "" || q.Get("code_challenge_method") != "S256" || q.Has("code_verifier") {
			t.Fatal("invalid OAuth parameters")
		}
		browser := http.Client{Timeout: 2 * time.Second}
		for _, state := range []string{"", "wrong", q.Get("state")} {
			r, err := browser.Get(q.Get("redirect_uri") + "?code=" + code + "&state=" + url.QueryEscape(state))
			if err != nil {
				t.Fatal(err)
			}
			body, err := io.ReadAll(r.Body)
			r.Body.Close()
			if err != nil || strings.Contains(string(body), code) || strings.Contains(string(body), refresh) {
				t.Fatal("invalid or sensitive callback response")
			}
			if state != q.Get("state") {
				if r.StatusCode != 404 {
					t.Fatal("accepted incorrect state")
				}
			} else if r.StatusCode != 200 || r.Header.Get("Cache-Control") != "no-store" || r.Header.Get("Referrer-Policy") != "no-referrer" {
				t.Fatal("bad callback headers or status")
			}
		}
		return nil
	}
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Second)
	defer cancel()
	result, err := connectHA(ctx, server.URL, launch, server.Client())
	if err != nil {
		t.Fatal(err)
	}
	form := <-exchanged
	hash := sha256.Sum256([]byte(form.Get("code_verifier")))
	if base64.RawURLEncoding.EncodeToString(hash[:]) != challenge || form.Get("client_id") != clientID || form.Get("code") != code || form.Get("grant_type") != "authorization_code" {
		t.Fatal("token exchange does not match authorization")
	}
	ref := result["ref"]
	if len(result) != 2 || result["origin"] != server.URL || ref == "" || strings.Contains(ref, refresh) || strings.Contains(ref, code) {
		t.Fatal("Setup should only receive the origin and an opaque credential reference")
	}
	if _, err := haConfig("../invalid"); err == nil {
		t.Fatal("accepted invalid credential reference")
	}
	config, err := haConfig(ref)
	if err != nil || config["token"] != refresh || config["client"] != clientID || config["origin"] != server.URL || config["provider"] != "ha" {
		t.Fatal("incorrect TV credential")
	}
	app := map[string][]byte{"config.xml": []byte(`<tizen:application id="ClnHome001.Launcher" package="ClnHome001"/>`)}
	pick := choices{Name: "Clean Home", Icon: "home", Provider: "ha", HARef: ref, HAOrigin: server.URL, SmartToken: "other-provider-private"}
	if _, err := personalise(app, pick, secrets{}, nil); err != nil {
		t.Fatal(err)
	}
	js := string(app["config.js"])
	if !strings.Contains(js, refresh) || strings.Contains(js, pick.SmartToken) || strings.Contains(js, "fixture-access-private") {
		t.Fatal("incorrect provider credentials included in TV package")
	}
	pick.HAOrigin = "https://other.invalid"
	if _, err := personalise(app, pick, secrets{}, nil); err == nil {
		t.Fatal("credentials reused for a different origin")
	}
	if err := keyring.Delete(haVault, ref); err != nil {
		t.Fatal(err)
	}
	if _, err := haConfig(ref); err == nil {
		t.Fatal("deleted credential is still usable")
	}
}

func TestHADeniedAndCancelled(t *testing.T) {
	for _, denied := range []bool{false, true} {
		ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
		result, err := connectHA(ctx, "https://ha.invalid", func(address string) error {
			if !denied {
				cancel()
				return nil
			}
			auth, _ := url.Parse(address)
			q := auth.Query()
			r, err := (&http.Client{Timeout: time.Second}).Get(q.Get("redirect_uri") + "?error=access_denied&state=" + url.QueryEscape(q.Get("state")))
			if err != nil {
				return err
			}
			r.Body.Close()
			return nil
		}, http.DefaultClient)
		cancel()
		if err == nil || result != nil || denied && !strings.Contains(err.Error(), "declined") {
			t.Fatal("failed to handle denied or cancelled authorization")
		}
	}
}
func TestHATokenFailure(t *testing.T) {
	for _, status := range []int{http.StatusBadRequest, http.StatusTemporaryRedirect, http.StatusOK} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/auth/token" {
					t.Error("followed a token redirect")
					http.NotFound(w, r)
					return
				}
				if status == http.StatusTemporaryRedirect {
					w.Header().Set("Location", "/other")
				}
				w.WriteHeader(status)
				io.WriteString(w, `{"access_token":"private-fixture"}`)
			}))
			defer server.Close()
			ctx, cancel := context.WithTimeout(t.Context(), 4*time.Second)
			defer cancel()
			result, err := connectHA(ctx, server.URL, func(address string) error {
				auth, _ := url.Parse(address)
				q := auth.Query()
				r, err := (&http.Client{Timeout: time.Second}).Get(q.Get("redirect_uri") + "?code=private-fixture&state=" + url.QueryEscape(q.Get("state")))
				if err != nil {
					return err
				}
				r.Body.Close()
				return nil
			}, server.Client())
			if err == nil || result != nil || strings.Contains(err.Error(), "private-fixture") {
				t.Fatal("failed token response accepted or exposed")
			}
		})
	}
}
