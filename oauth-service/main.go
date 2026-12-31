// Command oauth-service is a private, single-household OAuth credential broker.
package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type config struct {
	origin, provider, clientID, secret, project, dir, admin, storageKey string
}
type broker struct {
	cfg                config
	host               string
	store              vault
	client             *http.Client
	mu                 sync.Mutex
	current            grant
	unsaved            bool
	state, browser     string
	deadline, cooldown time.Time
}

func sameHash(a, b [32]byte) bool { return subtle.ConstantTimeCompare(a[:], b[:]) == 1 }

func newBroker(c config) (*broker, error) {
	u, e := url.Parse(c.origin)
	if e != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || c.origin != "https://"+u.Host || strings.ContainsAny(c.origin, "\\\r\n\t ") {
		return nil, errors.New("set BROKER_ORIGIN to an HTTPS origin without a trailing slash")
	}
	if !filepath.IsAbs(c.dir) || c.secret == "" || c.clientID == "" || len(c.admin) < 32 || c.admin == c.secret {
		return nil, errors.New("check data directory, client credentials and admin password")
	}
	if c.provider == "nest" {
		if !regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`).MatchString(c.project) {
			return nil, errors.New("missing or invalid Nest Device Access project")
		}
	} else if c.provider == "samsung" {
		c.project = ""
	} else {
		return nil, errors.New("choose samsung or nest")
	}
	v, g, err := openVault(c)
	if err != nil {
		return nil, err
	}
	client := &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return &broker{cfg: c, host: u.Host, store: v, current: g, client: client}, nil
}

func (b *broker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	if !strings.EqualFold(r.Host, b.host) {
		http.NotFound(w, r)
		return
	}
	if r.URL.Path == "/v1/token" {
		b.serveToken(w, r)
		return
	}
	if r.URL.Path == "/callback" && r.Method == "GET" {
		b.callback(w, r)
		return
	}
	if r.URL.Path != "/connect" && r.URL.Path != "/revoke" {
		http.NotFound(w, r)
		return
	}
	user, password, ok := r.BasicAuth()
	if !ok || user != "admin" || !sameHash(digest(password), digest(b.cfg.admin)) {
		h.Set("WWW-Authenticate", `Basic realm="Clean Home"`)
		http.Error(w, "Admin sign-in required.", 401)
		return
	}
	h.Set("Content-Type", "text/html; charset=utf-8")
	if r.Method == "GET" && r.URL.Path == "/connect" {
		state, browser := randomKey(), randomKey()
		b.mu.Lock()
		b.state = state
		b.browser = browser
		b.deadline = time.Now().Add(10 * time.Minute)
		b.mu.Unlock()
		http.SetCookie(w, sessionCookie(browser, 600))
		// Deliberately show a link rather than redirecting a request with Basic auth.
		fmt.Fprintf(w, `<title>Connect Clean Home</title><h1>Connect Clean Home</h1><p>Approving a new connection replaces your current TV key.</p><a href="%s" rel="noreferrer">Continue to %s</a>`, strings.ReplaceAll(b.cfg.authorize(state), "&", "&amp;"), map[string]string{"samsung": "SmartThings", "nest": "Google Nest"}[b.cfg.provider])
		return
	}
	if r.URL.Path == "/revoke" {
		if r.Method == "GET" {
			io.WriteString(w, `<title>Disconnect Clean Home</title><h1>Disconnect this household?</h1><p>All copies of the TV key will stop working. Also unlink the integration in your provider account to invalidate existing access tokens.</p><form method="post" action="/revoke"><button>Revoke TV key</button></form>`)
			return
		}
		if r.Method == "POST" && r.Header.Get("Origin") == b.cfg.origin {
			b.mu.Lock()
			b.state, b.browser = "", ""
			err := b.replace(grant{})
			b.mu.Unlock()
			if err != nil {
				http.Error(w, "Storage failure. Retry revocation.", 503)
				return
			}
			io.WriteString(w, "TV key revoked. Unlink the integration in your provider account.")
			return
		}
	}
	http.Error(w, "Request not permitted.", 403)
}

func sessionCookie(value string, age int) *http.Cookie {
	return &http.Cookie{Name: "__Host-cleanhome", Value: value, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteLaxMode, MaxAge: age}
}

func (b *broker) callback(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("__Host-cleanhome")
	q := r.URL.Query()
	b.mu.Lock()
	defer b.mu.Unlock()
	if err != nil || b.state == "" || time.Now().After(b.deadline) || q.Get("state") != b.state || cookie.Value != b.browser {
		http.Error(w, "Sign-in expired. Start again from /connect.", 403)
		return
	}
	b.state, b.browser = "", ""
	http.SetCookie(w, sessionCookie("", -1))
	if q.Get("error") != "" || q.Get("code") == "" {
		http.Error(w, "Access was declined.", 400)
		return
	}
	key := randomKey()
	g, err := b.exchange(context.WithoutCancel(r.Context()), grant{KeyHash: digest(key)}, q.Get("code"))
	if err != nil || b.replace(g) != nil {
		http.Error(w, "Could not save this connection. Retry from /connect.", 503)
		return
	}
	b.cooldown = time.Time{}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<title>Clean Home device key</title><h1>Connect your TV</h1><p>Copy this device key into Clean Home Setup under Connections. It is shown only once. Keep it private.</p><input readonly size="46" aria-label="Device key" value="%s"><p>Close this tab when you finish.</p>`, key)
}

func (b *broker) serveToken(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
	if r.Method == "OPTIONS" {
		w.WriteHeader(204)
		return
	}
	if r.Method != "POST" {
		w.WriteHeader(405)
		return
	}
	key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || len(key) != 43 {
		w.WriteHeader(401)
		return
	}
	var input struct{ Provider, Rejected string }
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	if dec.Decode(&input) != nil || dec.Decode(new(any)) != io.EOF || input.Provider != b.cfg.provider {
		w.WriteHeader(400)
		return
	}
	g, err := b.token(r.Context(), key, input.Rejected)
	if err == unauthorized {
		w.WriteHeader(401)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	h.Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"provider": b.cfg.provider, "access_token": g.Access, "expires_in": g.Expires - time.Now().Unix(), "project": b.cfg.project})
}

func main() {
	env := func(k string) string { return os.Getenv("BROKER_" + k) }
	c := config{origin: env("ORIGIN"), provider: env("PROVIDER"), clientID: env("CLIENT_ID"), secret: env("CLIENT_SECRET"), project: env("PROJECT"), dir: env("DATA_DIR"), admin: env("ADMIN_PASSWORD"), storageKey: env("STORAGE_KEY")}
	b, err := newBroker(c)
	if err != nil {
		fmt.Fprintln(os.Stderr, "Check broker settings and encrypted storage.")
		os.Exit(1)
	}
	port := env("PORT")
	if port == "" {
		port = "8787"
	}
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		fmt.Fprintln(os.Stderr, "Invalid broker port.")
		os.Exit(1)
	}
	srv := http.Server{Addr: "127.0.0.1:" + port, Handler: b, ReadTimeout: 8 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16384, ErrorLog: log.New(io.Discard, "", 0)}
	if srv.ListenAndServe() != nil {
		fmt.Fprintln(os.Stderr, "Broker stopped.")
		os.Exit(1)
	}
}
