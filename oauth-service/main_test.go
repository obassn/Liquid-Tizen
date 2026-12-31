package main

import (
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type stub func(*http.Request) (*http.Response, error)

func (fn stub) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func testConfig(t *testing.T, provider string) config {
	return config{origin: "https://broker.example", provider: provider, clientID: "example", secret: randomKey(), project: "project-1", dir: t.TempDir(), admin: randomKey(), storageKey: randomKey()}
}
func makeBroker(t *testing.T, c config) *broker {
	b, err := newBroker(c)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func call(b *broker, method, path, credential, payload string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, b.cfg.origin+path, strings.NewReader(payload))
	switch credential {
	case "admin":
		r.SetBasicAuth("admin", b.cfg.admin)
	case "":
	default:
		r.Header.Set("Authorization", "Bearer "+credential)
	}
	if cookie != nil {
		r.AddCookie(cookie)
	}
	r.Header.Set("Origin", b.cfg.origin)
	w := httptest.NewRecorder()
	b.ServeHTTP(w, r)
	return w
}
func signin(t *testing.T, b *broker) string {
	t.Helper()
	if call(b, "GET", "/connect", "", "", nil).Code != 401 {
		t.Fatal("unprotected login")
	}
	start := call(b, "GET", "/connect", "admin", "", nil)
	link := regexp.MustCompile(`href="([^"]+)"`).FindStringSubmatch(start.Body.String())
	if len(link) != 2 || len(start.Result().Cookies()) != 1 {
		t.Fatal("missing authorization link or state cookie")
	}
	u, err := url.Parse(html.UnescapeString(link[1]))
	if err != nil {
		t.Fatal(err)
	}
	cookie := start.Result().Cookies()[0]
	q := u.Query()
	if q.Get("client_id") != b.cfg.clientID || q.Get("redirect_uri") != b.cfg.origin+"/callback" || q.Get("state") == "" || !cookie.Secure || !cookie.HttpOnly {
		t.Fatal("bad consent request")
	}
	if b.cfg.provider == "samsung" {
		if u.Host != "api.smartthings.com" || !strings.Contains(q.Get("scope"), "x:scenes:*") {
			t.Fatal("bad Samsung request")
		}
	} else if u.Host != "nestservices.google.com" || q.Get("prompt") != "consent" || q.Get("access_type") != "offline" {
		t.Fatal("bad Nest request")
	}
	path := "/callback?code=fixture-code&state=" + q.Get("state")
	if call(b, "GET", path, "", "", nil).Code != 403 || call(b, "GET", path+"wrong", "", "", cookie).Code != 403 {
		t.Fatal("unbound callback")
	}
	done := call(b, "GET", path, "", "", cookie)
	key := regexp.MustCompile(`value="([a-zA-Z0-9_-]{43})"`).FindStringSubmatch(done.Body.String())
	if done.Code != 200 || len(key) != 2 || done.Header().Get("Cache-Control") != "no-store" || strings.Contains(done.Body.String(), "fixture-") {
		t.Fatal("bad pairing response")
	}
	if call(b, "GET", path, "", "", cookie).Code != 403 {
		t.Fatal("callback reused")
	}
	return key[1]
}

func TestProviders(t *testing.T) {
	for _, provider := range []string{"samsung", "nest"} {
		t.Run(provider, func(t *testing.T) {
			c := testConfig(t, provider)
			b := makeBroker(t, c)
			var calls atomic.Int32
			transport := stub(func(r *http.Request) (*http.Response, error) {
				if r.Method != "POST" || r.URL.RawQuery != "" || r.FormValue("client_id") != c.clientID {
					t.Error("wrong token request")
				}
				if provider == "samsung" {
					user, pass, ok := r.BasicAuth()
					if !ok || user != c.clientID || pass != c.secret || r.URL.String() != "https://api.smartthings.com/oauth/token" {
						t.Error("wrong Samsung credentials")
					}
				} else if r.FormValue("client_secret") != c.secret || r.URL.String() != "https://oauth2.googleapis.com/token" {
					t.Error("wrong Nest credentials")
				}
				n := calls.Add(1)
				if n == 1 {
					if r.FormValue("code") != "fixture-code" || r.FormValue("grant_type") != "authorization_code" {
						t.Error("missing code")
					}
				} else if r.FormValue("refresh_token") != "fixture-refresh" || r.FormValue("grant_type") != "refresh_token" {
					t.Error("missing refresh token")
				}
				resp := map[string]any{"expires_in": 3600, "access_token": fmt.Sprintf("fixture-access-%d", n)}
				if n == 1 {
					resp["refresh_token"] = "fixture-refresh"
				} else if provider == "samsung" {
					resp["refresh_token"] = "rotated"
				}
				data, _ := json.Marshal(resp)
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(data)))}, nil
			})
			b.client.Transport = transport
			key := signin(t, b)
			file, err := os.ReadFile(filepath.Join(c.dir, "grant.bin"))
			if err != nil || strings.Contains(string(file), "fixture-") || strings.Contains(string(file), key) {
				t.Fatal("unprotected on-disk grant")
			}
			b = makeBroker(t, c)
			b.client.Transport = transport
			pre := call(b, "OPTIONS", "/v1/token", "", "", nil)
			if pre.Code != 204 || !strings.Contains(pre.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
				t.Fatal("CORS")
			}
			payload := fmt.Sprintf(`{"provider":"%s"}`, provider)
			if call(b, "POST", "/v1/token", randomKey(), payload, nil).Code != 401 {
				t.Fatal("wrong key accepted")
			}
			initial := call(b, "POST", "/v1/token", key, payload, nil)
			if initial.Code != 200 || !strings.Contains(initial.Body.String(), "fixture-access-1") || strings.Contains(initial.Body.String(), "fixture-refresh") {
				t.Fatal("wrong cached response")
			}
			rejected := fmt.Sprintf(`{"provider":"%s","rejected":"fixture-access-1"}`, provider)
			var wg sync.WaitGroup
			for i := 0; i < 20; i++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					res := call(b, "POST", "/v1/token", key, rejected, nil)
					if res.Code != 200 || !strings.Contains(res.Body.String(), "fixture-access-2") {
						t.Error("did not share refreshed access")
					}
				}()
			}
			wg.Wait()
			if calls.Load() != 2 {
				t.Fatal("duplicate refresh")
			}
			b = makeBroker(t, c)
			if provider == "samsung" && b.current.Refresh != "rotated" || provider == "nest" && b.current.Refresh != "fixture-refresh" {
				t.Fatal("wrong refresh token persisted")
			}
			if call(b, "POST", "/revoke", key, "", nil).Code != 401 {
				t.Fatal("device could revoke itself")
			}
			if call(b, "POST", "/revoke", "admin", "", nil).Code != 200 {
				t.Fatal("revocation failed")
			}
			if call(makeBroker(t, c), "POST", "/v1/token", key, payload, nil).Code != 401 {
				t.Fatal("revoked grant restored")
			}
		})
	}
}

func TestFailures(t *testing.T) {
	c := testConfig(t, "samsung")
	b := makeBroker(t, c)
	key := randomKey()
	b.current = grant{Refresh: "fixture-refresh", KeyHash: digest(key)}
	payload := `{"provider":"samsung"}`
	b.client.Transport = stub(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "api.smartthings.com" {
			t.Fatal("followed redirect")
		}
		return &http.Response{StatusCode: 307, Header: http.Header{"Location": {"https://example.invalid/"}}, Body: http.NoBody}, nil
	})
	if call(b, "POST", "/v1/token", key, payload, nil).Code != 503 || b.current.Refresh == "" {
		t.Fatal("transient error should preserve grant")
	}
	b.cooldown = time.Time{}
	b.client.Transport = stub(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 400, Body: io.NopCloser(strings.NewReader(`{"error":"invalid_grant"}`))}, nil
	})
	if call(b, "POST", "/v1/token", key, payload, nil).Code != 401 || makeBroker(t, c).current.Refresh != "" {
		t.Fatal("provider revocation not persisted")
	}
	c.storageKey = randomKey()
	if _, err := newBroker(c); err == nil {
		t.Fatal("wrong key allowed")
	}
	c.origin = "http://example.org"
	if _, err := newBroker(c); err == nil {
		t.Fatal("HTTP origin allowed")
	}
}
