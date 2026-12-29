package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Only expose the named dashboard operations. Paths, raw rules and pairing
// credentials never come from the UI.
type controlRequest struct {
	Op       string
	Domains  string
	Key      string
	On       bool
	Expected string
	Code     string
	App      string
}
type record map[string]any

func (r record) str(k string) string   { s, _ := r[k].(string); return s }
func (r record) child(k string) record { v, _ := r[k].(map[string]any); return v }
func (r record) rows(k string) []record {
	list, ok := r[k].([]any)
	if !ok {
		return nil
	}
	out := make([]record, 0, len(list))
	for _, a := range list {
		v, ok := a.(map[string]any)
		if !ok {
			return nil
		}
		out = append(out, v)
	}
	return out
}
func (d dashboardClient) request(ctx context.Context, path string, body record) (record, error) {
	method := "GET"
	var payload []byte
	if body != nil {
		method = "POST"
		var err error
		payload, err = json.Marshal(body)
		if err != nil {
			return nil, err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, d.base+path, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if d.token != "" {
		req.Header.Set("Authorization", "Bearer "+d.token)
	}
	timeout := 12 * time.Second
	if path == "apps?refresh=1" || path == "wins" {
		timeout = 45 * time.Second
	}
	if body != nil {
		timeout = 2 * time.Minute
	}
	if path == "input" {
		timeout = 8 * time.Second
	}
	c := http.Client{Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == 401 {
		return nil, errNeedsPair
	}
	var result record
	dec := json.NewDecoder(io.LimitReader(res.Body, 8<<20))
	dec.UseNumber()
	if dec.Decode(&result) != nil || result == nil {
		return nil, fmt.Errorf("Vetro did not return %s data. Check dashboard support and refresh.", path)
	}
	if res.StatusCode != 200 || result["ok"] == false || result.str("error") != "" && path != "input" {
		if msg := result.str("error"); msg != "" {
			return nil, errors.New(msg)
		}
		return nil, fmt.Errorf("Vetro declined %s (HTTP %d).", path, res.StatusCode)
	}
	return result, nil
}

func (s *server) controls(ctx context.Context, id string, r controlRequest) (any, error) {
	if r.Op == "read" || r.Op == "remote" {
		d, err := s.panel(id)
		if err != nil {
			return nil, err
		}
		if r.Op == "remote" {
			return d.remote(ctx)
		}
		return d.settings(ctx, r.Key)
	}
	if !s.controlMu.TryLock() {
		return nil, errors.New("Another TV control is in progress. Try again shortly.")
	}
	defer s.controlMu.Unlock()
	s.Lock()
	if s.job.Running {
		s.Unlock()
		return nil, errors.New("Wait for the current TV operation to finish.")
	}
	s.listening = true
	if r.Op == "listen" {
		capture, cancel := context.WithCancel(ctx)
		ctx = capture
		s.stopListening = cancel
		defer cancel()
	}
	s.Unlock()
	defer func() { s.Lock(); s.stopListening = nil; s.listening = false; s.Unlock() }()
	d, err := s.panel(id)
	if err != nil {
		return nil, err
	}
	switch r.Op {
	case "domains":
		return d.addDomains(ctx, r.Domains)
	case "set":
		return d.setControl(ctx, r)
	case "listen":
		return d.listen(ctx)
	case "save", "delete", "filter":
		return d.updateRemote(ctx, r)
	}
	return nil, errors.New("Unknown TV control.")
}

var winPages = map[string][]string{
	"system":  {"firmware", "delivery", "quickboot", "multiscreen", "ambient", "keyguides"},
	"privacy": {"telemetry", "remotesupport", "wifipresence", "airplay"},
}
var controlPages = map[string]string{"performance": "system", "sdb-access": "system", "dns": "privacy", "voice-all": "privacy", "tracking-all": "privacy"}

func pageFor(k string) string {
	for page, ids := range winPages {
		for _, id := range ids {
			if k == id {
				return page
			}
		}
	}
	return controlPages[k]
}

type controlState struct {
	State string `json:"state"`
	Note  string `json:"note,omitempty"`
}

func stateOf(v any) string {
	if v == true {
		return "on"
	}
	if v == false {
		return "off"
	}
	return "unknown"
}
func groupState(apps []record, area string) controlState {
	on, off := 0, 0
	for _, a := range apps {
		if a.str("area") != area || a.str("role") == "keep" || strings.HasPrefix(a.str("appId"), "vetrotvapp") || strings.HasPrefix(a.str("appId"), "com.samsung.tv.coba.adagent") || strings.HasPrefix(a.str("packageId"), "com.samsung.tv.coba.adagent") {
			continue
		}
		switch a["disabled"] {
		case true:
			off++
			if a["onboot"] == true || a["autorestart"] == true {
				return controlState{"partial", "Some components still start automatically."}
			}
		case false:
			on++
		default:
			return controlState{"unknown", "App registry details unavailable."}
		}
	}
	if on+off == 0 {
		return controlState{"unavailable", "No matching services found."}
	}
	s := stateOf(on == 0)
	if on > 0 && off > 0 {
		s = "partial"
	}
	return controlState{s, fmt.Sprintf("%d of %d components disabled.", off, on+off)}
}
func readOption(k string, data record) controlState {
	s := controlState{State: stateOf(data["enabled"])}
	switch k {
	case "performance":
		s.State = stateOf(data["on"])
	case "sdb-access":
		if data["enabled"] != data["active"] {
			s = controlState{"partial", "Saved and active settings differ."}
		}
	case "dns":
		domains, ok := data["domains"].([]any)
		if !ok {
			return controlState{"unavailable", "No DNS configuration reported."}
		}
		if len(domains) == 0 && data["enabled"] == false {
			return controlState{"empty", "Add domains to start blocking."}
		}
		s.Note = fmt.Sprintf("%d saved domains.", len(domains))
		if data["enabled"] == true && data["applied"] != true {
			s.State = "partial"
		}
	case "voice-all", "tracking-all":
		return groupState(data.rows("apps"), strings.TrimSuffix(k, "-all"))
	default:
		w := data.child("wins").child(k)
		s.State = w.str("status")
		switch s.State {
		case "on", "off", "partial", "unknown", "unavailable":
		default:
			s.State = "unavailable"
		}
		if w["dnsBlocked"] == false {
			s.Note = "DNS protection is inactive. Check DNS blocking under Privacy."
		}
	}
	return s
}
func sourceFor(k string) string {
	switch k {
	case "performance", "sdb-access", "dns":
		return k
	case "voice-all", "tracking-all":
		return "apps?refresh=1"
	default:
		return "wins"
	}
}
func (d dashboardClient) settings(ctx context.Context, page string) (map[string]controlState, error) {
	ids := append([]string{}, winPages[page]...)
	if len(ids) == 0 {
		return nil, errors.New("Unknown settings page.")
	}
	for k, p := range controlPages {
		if page == p {
			ids = append(ids, k)
		}
	}
	groups := map[string][]string{}
	for _, k := range ids {
		src := sourceFor(k)
		groups[src] = append(groups[src], k)
	}
	type result struct {
		src  string
		data record
		err  error
	}
	results := make(chan result, len(groups))
	for src := range groups {
		go func(path string) { data, e := d.request(ctx, path, nil); results <- result{path, data, e} }(src)
	}
	out := map[string]controlState{}
	for range groups {
		v := <-results
		if v.err == errNeedsPair {
			return nil, v.err
		}
		for _, id := range groups[v.src] {
			if v.err != nil {
				out[id] = controlState{"unknown", v.err.Error()}
			} else {
				out[id] = readOption(id, v.data)
			}
		}
	}
	return out, nil
}
func (d dashboardClient) setControl(ctx context.Context, r controlRequest) (controlState, error) {
	k := r.Key
	if pageFor(k) == "" {
		return controlState{}, errors.New("Unknown setting.")
	}
	src := sourceFor(k)
	data, err := d.request(ctx, src, nil)
	if err != nil {
		return controlState{}, err
	}
	prev := readOption(k, data)
	if prev.State != r.Expected || (prev.State != "on" && prev.State != "off" && prev.State != "partial") {
		return prev, errors.New("Setting changed or unavailable. Refresh before trying again.")
	}
	path, body := src, record{"id": k, "on": r.On}
	switch k {
	case "sdb-access":
		body = record{"enabled": r.On}
	case "dns":
		body = record{"action": "apply", "enabled": r.On, "domains": data["domains"]}
	case "performance":
		body = record{"on": r.On}
	case "voice-all", "tracking-all":
		path = "quick"
		body = record{"id": k, "off": r.On}
	}
	reply, err := d.request(ctx, path, body)
	if err != nil {
		return prev, err
	}
	after, err := d.request(ctx, src, nil)
	if err != nil {
		return prev, fmt.Errorf("Change sent. Refresh to check the result. %w", err)
	}
	now := readOption(k, after)
	if now.State != stateOf(r.On) || reply.child("markers")["ok"] == false {
		return now, errors.New("Vetro did not confirm the entire change. Refresh and check the reported status.")
	}
	return now, nil
}

// Seed an empty TV list only. A list changed by a second dashboard is never replaced.
var domainPattern = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$`)

func (d dashboardClient) addDomains(ctx context.Context, text string) (record, error) {
	hosts := strings.Fields(strings.ToLower(text))
	if len(hosts) == 0 || len(hosts) > 256 {
		return nil, errors.New("Enter between 1 and 256 domain names.")
	}
	for _, host := range hosts {
		if len(host) > 253 || !domainPattern.MatchString(host) {
			return nil, errors.New("Use plain domain names without URLs, spaces or wildcards.")
		}
	}
	slices.Sort(hosts)
	hosts = slices.Compact(hosts)
	before, err := d.request(ctx, "dns", nil)
	if err != nil {
		return nil, err
	}
	if readOption("dns", before).State != "empty" {
		return nil, errors.New("The DNS list changed. Refresh before editing.")
	}
	saved, err := d.request(ctx, "dns", record{"action": "apply", "enabled": false, "domains": hosts})
	if err != nil {
		return nil, err
	}
	got := []string{}
	if domains, ok := saved["domains"].([]any); ok {
		for _, v := range domains {
			got = append(got, fmt.Sprint(v))
		}
	}
	slices.Sort(got)
	if saved["enabled"] != false || !slices.Equal(hosts, got) {
		return nil, errors.New("Vetro did not confirm the requested list. Check the TV before enabling DNS blocking.")
	}
	return record{"saved": true}, nil
}
