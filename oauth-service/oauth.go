package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

var unauthorized = errors.New("connection revoked")
var unavailable = errors.New("connection unavailable")

func (c config) authorize(state string) string {
	q := url.Values{"client_id": {c.clientID}, "redirect_uri": {c.origin + "/callback"}, "response_type": {"code"}, "state": {state}}
	if c.provider == "samsung" {
		q.Set("scope", "r:locations:* r:devices:* x:devices:* r:scenes:* x:scenes:*")
		return "https://api.smartthings.com/oauth/authorize?" + q.Encode()
	}
	q.Set("scope", "https://www.googleapis.com/auth/sdm.service")
	q.Set("access_type", "offline")
	q.Set("prompt", "consent")
	return "https://nestservices.google.com/partnerconnections/" + c.project + "/auth?" + q.Encode()
}

func (b *broker) exchange(ctx context.Context, g grant, code string) (grant, error) {
	c := b.cfg
	form := url.Values{"client_id": {c.clientID}}
	if code != "" {
		form.Set("grant_type", "authorization_code")
		form.Set("code", code)
		form.Set("redirect_uri", c.origin+"/callback")
	} else {
		form.Set("grant_type", "refresh_token")
		form.Set("refresh_token", g.Refresh)
	}
	endpoint := "https://api.smartthings.com/oauth/token"
	if c.provider == "nest" {
		endpoint = "https://oauth2.googleapis.com/token"
		form.Set("client_secret", c.secret)
	}
	req, err := http.NewRequestWithContext(ctx, "POST", endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return g, unavailable
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	if c.provider == "samsung" {
		req.SetBasicAuth(c.clientID, c.secret)
	}
	res, err := b.client.Do(req)
	if err != nil {
		return g, unavailable
	}
	defer res.Body.Close()
	var response struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
		Seconds int64  `json:"expires_in"`
		Error   string `json:"error"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&response) != nil {
		return g, unavailable
	}
	if (res.StatusCode == 400 || res.StatusCode == 401) && response.Error == "invalid_grant" {
		return g, unauthorized
	}
	if res.StatusCode != 200 || response.Access == "" || response.Seconds <= 0 || response.Seconds > 365*86400 {
		return g, unavailable
	}
	if response.Refresh != "" {
		g.Refresh = response.Refresh
	} else if c.provider == "samsung" || g.Refresh == "" {
		return g, unavailable
	}
	g.Access = response.Access
	g.Expires = time.Now().Unix() + response.Seconds
	return g, nil
}

// One account per process. Persist rotations before acknowledging them, including
// when the requesting TV disconnects. Retry a failed disk write without reusing
// the previous refresh token.
func (b *broker) replace(g grant) error {
	b.current = g
	b.unsaved = b.store.save(g) != nil
	if b.unsaved {
		return unavailable
	}
	return nil
}
func (b *broker) token(ctx context.Context, key, rejected string) (grant, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	g := b.current
	if b.unsaved {
		if err := b.replace(g); err != nil {
			return grant{}, err
		}
	}
	if !sameHash(digest(key), g.KeyHash) || g.Refresh == "" {
		return grant{}, unauthorized
	}
	if g.Expires > time.Now().Unix()+180 && rejected != g.Access {
		return g, nil
	}
	if time.Now().Before(b.cooldown) {
		return grant{}, unavailable
	}
	next, err := b.exchange(context.WithoutCancel(ctx), g, "")
	if err == unauthorized {
		if b.replace(grant{}) != nil {
			return grant{}, unavailable
		}
		return grant{}, unauthorized
	}
	if err != nil {
		b.cooldown = time.Now().Add(10 * time.Second)
		return grant{}, err
	}
	if err = b.replace(next); err != nil {
		return grant{}, err
	}
	// A buggy caller must not trigger unbounded re-authorization.
	b.cooldown = time.Now().Add(2 * time.Second)
	return next, nil
}
