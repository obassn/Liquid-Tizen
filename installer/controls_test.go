package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func mockDesk(t *testing.T, fn func(string, record) any) dashboardClient {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer mock" {
			t.Error("missing pairing")
		}
		var body record
		if r.Method == "POST" {
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Error(err)
			}
		}
		json.NewEncoder(w).Encode(fn(r.URL.RequestURI(), body))
	}))
	t.Cleanup(srv.Close)
	return dashboardClient{srv.URL + "/", "mock"}
}
func TestControls(t *testing.T) {
	for _, name := range []string{"firmware", "delivery", "remotesupport", "wifipresence", "quickboot", "ambient", "multiscreen", "telemetry", "keyguides", "airplay", "dns", "sdb-access", "performance", "tracking-all", "voice-all"} {
		t.Run(name, func(t *testing.T) {
			on := false
			d := mockDesk(t, func(path string, b record) any {
				if b != nil {
					switch name {
					case "dns":
						if path != "/dns" || b["action"] != "apply" || fmt.Sprint(b["domains"]) != "[example.com]" || len(b) != 3 {
							t.Error("domain list changed")
						}
						on = b["enabled"] == true
					case "sdb-access":
						if path != "/sdb-access" || len(b) != 1 {
							t.Error(path)
						}
						on = b["enabled"] == true
					case "performance":
						if path != "/performance" || len(b) != 1 {
							t.Error(path)
						}
						on = b["on"] == true
					case "voice-all", "tracking-all":
						if path != "/quick" || b["id"] != name {
							t.Error(path)
						}
						on = b["off"] == true
					default:
						if path != "/wins" || b["id"] != name {
							t.Error(path)
						}
						on = b["on"] == true
					}
					return record{"ok": true}
				}
				switch path {
				case "/wins":
					return record{"wins": record{name: record{"status": stateOf(on)}}}
				case "/apps?refresh=1":
					return record{"apps": []record{{"appId": "test", "area": strings.TrimSuffix(name, "-all"), "disabled": on}}}
				case "/performance":
					return record{"on": on}
				case "/sdb-access":
					return record{"enabled": on, "active": on}
				case "/dns":
					return record{"enabled": on, "applied": on, "domains": []string{"example.com"}}
				}
				t.Error(path)
				return nil
			})
			for _, desired := range []bool{true, false} {
				result, e := d.setControl(t.Context(), controlRequest{On: desired, Key: name, Expected: stateOf(!desired)})
				if e != nil || result.State != stateOf(desired) {
					t.Fatal(result, e)
				}
			}
			if _, err := d.setControl(t.Context(), controlRequest{Key: name, Expected: "on"}); err == nil {
				t.Fatal("stale confirmation allowed")
			}
		})
	}
	if _, err := (dashboardClient{}).setControl(t.Context(), controlRequest{Key: "unknown"}); err == nil {
		t.Fatal("unknown settings must be rejected")
	}
}
func TestOneButton(t *testing.T) {
	for _, start := range []string{"off", "filter"} {
		for _, cancelEarly := range []bool{true, false} {
			t.Run(fmt.Sprint(start, cancelEarly), func(t *testing.T) {
				mode := start
				ctx, cancel := context.WithCancel(t.Context())
				defer cancel()
				d := mockDesk(t, func(path string, b record) any {
					if path != "/input" {
						t.Error(path)
					}
					events := []record{{"action": "down", "key": "OLD", "code": 10}}
					if b != nil {
						mode = b.str("mode")
					}
					if mode == "observe" {
						events = []record{{"action": "up", "code": 66}}
						if b == nil {
							events = append(events, record{"action": "down", "code": 398, "key": "KEY_RED"}, record{"action": "down", "code": 399})
						}
						if cancelEarly {
							cancel()
						}
					}
					return record{"status": record{"preference": record{"enabled": start == "filter", "device": "all"}, "policy": record{"mode": mode, "connected": mode != "off"}, "events": events}}
				})
				ev, e := d.listen(ctx)
				if mode != start {
					t.Errorf("mode %s was not restored from %s", start, mode)
				}
				if cancelEarly {
					if e == nil || ev != nil {
						t.Fatal("canceled capture returned a key")
					}
				} else if e != nil || ev["code"] != "398" || len(ev) != 2 {
					t.Fatal(ev, e)
				}
			})
		}
	}
}
func TestRemoteRoundTrip(t *testing.T) {
	rules := []any{record{"id": "keep", "trigger": record{"type": "mqtt", "value": "topic"}, "enabled": true, "actions": []record{{"type": "screenoff"}}}}
	enabled := false
	d := mockDesk(t, func(path string, b record) any {
		switch path {
		case "/apps?refresh=1":
			return record{"apps": []record{{"name": "Demo", "appId": "demo.app", "show": true}, {"appId": "bad", "show": true, "launchRisk": true}}}
		case "/input":
			if b != nil {
				enabled = b["mode"] == "filter"
			}
			return record{"status": record{"policy": record{"mode": "filter", "connected": enabled}, "preference": record{"enabled": enabled}}}
		case "/remap":
			if b != nil {
				rules = b["rules"].([]any)
			}
			return record{"rules": rules, "persisted": true, "reserved": []record{{"code": "113"}}}
		}
		t.Error(path)
		return nil
	})
	ctx := t.Context()
	panel, e := d.remote(ctx)
	if e != nil {
		t.Fatal(e)
	}
	r := controlRequest{Op: "save", App: "demo.app", Code: "398", On: true, Expected: panel.str("revision")}
	for _, bad := range []controlRequest{{Op: "save", Code: "113", Expected: r.Expected, App: r.App}, {Op: "save", Code: "768", Expected: r.Expected, App: r.App}, {Op: "save", Code: "398", Expected: r.Expected, App: "bad"}} {
		if _, err := d.updateRemote(ctx, bad); err == nil {
			t.Fatal("unsafe shortcut")
		}
	}
	if _, err := d.updateRemote(ctx, r); err != nil || !enabled || len(rules) != 2 {
		t.Fatal(err)
	}
	if _, err := d.updateRemote(ctx, r); err == nil {
		t.Fatal("stale update")
	}
	current, _ := d.remote(ctx)
	if got := current["rules"].([]record); len(got) != 1 || got[0]["app"] != r.App {
		t.Fatal("app shortcut missing")
	}
	r.Op = "delete"
	r.Expected = current.str("revision")
	if _, err := d.updateRemote(ctx, r); err != nil || len(rules) != 1 || !strings.Contains(fmt.Sprint(rules), "mqtt") {
		t.Fatal(rules, err)
	}
}
func TestEmptyDNS(t *testing.T) {
	list := []any{}
	d := mockDesk(t, func(path string, b record) any {
		if path != "/dns" {
			t.Error(path)
		}
		if b != nil {
			if b["enabled"] != false {
				t.Error("unexpected activation")
			}
			list = b["domains"].([]any)
		}
		return record{"domains": list, "enabled": false}
	})
	if _, e := d.addDomains(t.Context(), "https://invalid"); e == nil {
		t.Fatal("URL allowed")
	}
	if _, e := d.addDomains(t.Context(), "Some.example some.example"); e != nil || len(list) != 1 {
		t.Fatal(e)
	}
	if _, e := d.addDomains(t.Context(), "other.example"); e == nil {
		t.Fatal("existing list overwritten")
	}
}
