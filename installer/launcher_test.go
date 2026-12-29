package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHomeDashboard(t *testing.T) {
	for _, tc := range []struct {
		name, mode, current, target, confirm, wantPosts, wantErr string
	}{
		{"Samsung", "off", "", appID, "off||" + appID, "enableCustom", ""},
		{"Vetro", "vetro", "", appID, "vetro||" + appID, "disable enableCustom", ""},
		{"other custom", "custom", "Other.App", appID, "custom|Other.App|" + appID, "enableCustom", ""},
		{"legacy", "off", "", legacyAppID, "off||" + legacyAppID, "enableCustom", ""},
		{"already mapped", "custom", appID, appID, "", "", ""},
		{"stale confirmation", "custom", "Other.App", appID, "off||" + appID, "", "selection changed"},
		{"wrong target", "off", "", "Unrelated.App", "off||Unrelated.App", "", "missing"},
		{"failed switch", "vetro", "", appID, "vetro||" + appID, "disable enableCustom enable", "previous Vetro launcher was restored"},
		{"failed verification", "vetro", "", appID, "vetro||" + appID, "disable enableCustom enable", "did not confirm"},
		{"different owner", "vetro", "", appID, "vetro||" + appID, "disable enableCustom", "did not confirm"},
		{"failed disable", "vetro", "", appID, "vetro||" + appID, "disable", "did not confirm"},
		{"blocked", "off", "", appID, "off||" + appID, "", "disabled"},
		{"busy", "off", "", appID, "off||" + appID, "", "changing"},
		{"missing files", "off", "", appID, "off||" + appID, "", "missing launcher files"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			mode, current := tc.mode, tc.current
			var posts []string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "Bearer test" {
					t.Error("missing pairing token")
				}
				switch r.URL.Path {
				case "/dock":
					if r.Method == "POST" {
						var op map[string]string
						if err := json.NewDecoder(r.Body).Decode(&op); err != nil {
							t.Error(err)
						}
						posts = append(posts, op["action"])
						switch op["action"] {
						case "disable":
							if tc.name != "failed disable" {
								mode = "off"
							}
						case "enable":
							mode = "vetro"
						case "enableCustom":
							if op["appId"] != tc.target || len(op) != 2 {
								t.Error("unexpected app or API request", op)
							}
							switch tc.name {
							case "failed switch":
								w.WriteHeader(409)
								fmt.Fprint(w, `{"error":"cannot launch","ok":false}`)
								return
							case "failed verification":
							case "different owner":
								mode, current = "custom", "Other.App"
							default:
								mode, current = "custom", op["appId"]
							}
						default:
							t.Error("unexpected action")
						}
					}
					// /dock carries a last-error warning and an object, not the /apps array.
					json.NewEncoder(w).Encode(map[string]any{"installed": tc.name != "missing files", "busy": tc.name == "busy", "mode": mode, "customApp": current, "apps": map[string]int{"count": 21, "skipped": 2}, "error": "previous warning", "customApi": true, "customApiActive": true})
				case "/apps":
					if r.URL.Query().Get("refresh") != "1" {
						t.Error("stale inventory")
					}
					json.NewEncoder(w).Encode(map[string]any{"apps": []any{map[string]any{"appId": tc.target, "disabled": tc.name == "blocked", "show": true, "system": false, "removable": true, "onboot": false}}})
				default:
					t.Errorf("unrelated dashboard call: %s", r.URL.Path)
				}
			}))
			defer server.Close()
			d := dashboardClient{base: server.URL + "/", token: "test"}
			_, err := d.change("home", tc.confirm)
			if tc.wantErr == "" && err != nil || tc.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tc.wantErr)) {
				t.Fatalf("got %v, want %q", err, tc.wantErr)
			}
			if got := strings.Join(posts, " "); got != tc.wantPosts {
				t.Fatalf("got %q, want %q", got, tc.wantPosts)
			}
		})
	}
}

func TestHomeStatusWithoutRegistry(t *testing.T) {
	for _, id := range []string{appID, legacyAppID} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == "/apps" {
				http.Error(w, "offline", 503)
				return
			}
			fmt.Fprintf(w, `{"mode":"custom","installed":true,"customApp":%q,"error":"past failure","apps":{"count":5}}`, id)
		}))
		d := dashboardClient{base: server.URL + "/"}
		p, err := d.inspect()
		server.Close()
		if err != nil || !p.Active || p.Warning != "past failure" || p.HomeIssue != "" || p.Boot != nil {
			t.Fatalf("lost active launcher: %+v %v", p, err)
		}
	}
}

func TestHomeUnauthorized(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, "pair", 401) }))
	defer s.Close()
	d := dashboardClient{base: s.URL + "/"}
	if _, err := d.inspect(); err != errNeedsPair {
		t.Fatal(err)
	}
}
