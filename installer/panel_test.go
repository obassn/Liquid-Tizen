package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTVControls(t *testing.T) {
	mode, boot, removed := "off", false, false
	mux := http.NewServeMux()
	mux.HandleFunc("/dock", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			var op map[string]string
			json.NewDecoder(r.Body).Decode(&op)
			switch op["action"] {
			case "enableCustom":
				if op["appId"] != appID {
					t.Error("wrong target")
				}
				mode = "custom"
			case "disableCustom":
				mode = "off"
			default:
				t.Error("unexpected dock action")
			}
		}
		json.NewEncoder(w).Encode(map[string]any{"installed": true, "mode": mode, "customApp": appID})
	})
	mux.HandleFunc("/apps", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"apps": []any{map[string]any{"appId": appID, "onboot": boot}}})
	})
	mux.HandleFunc("/components/action", func(w http.ResponseWriter, r *http.Request) {
		var op map[string]any
		json.NewDecoder(r.Body).Decode(&op)
		if op["flag"] != "onboot" || op["appId"] != appID || op["action"] != "flags" {
			t.Error("unexpected flag")
		}
		boot = op["enabled"] == true
		w.Write([]byte(`{"ok":true}`))
	})
	mux.HandleFunc("/quick/uninstall", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "POST" {
			removed = true
			w.Write([]byte(`{"ok":true}`))
			return
		}
		w.Write([]byte(`{"items":[{"id":"netflix","label":"Netflix","packages":[{"packageId":"org.tizen.netflix-app","appId":"org.tizen.netflix-app"}]},{"id":"tvplus","label":"Samsung Home","packages":[{"packageId":"launcher"}]}]}`))
	})
	mux.HandleFunc("/quick", func(w http.ResponseWriter, r *http.Request) {
		var op map[string]any
		json.NewDecoder(r.Body).Decode(&op)
		if op["id"] != "tracking-all" && op["id"] != "tvplus" {
			t.Error("unknown group")
		}
		w.Write([]byte(`{"ok":true,"changed":[]}`))
	})
	s := httptest.NewServer(mux)
	defer s.Close()
	d := dashboardClient{base: s.URL + "/"}
	for _, action := range []string{"home", "restore", "boot", "unboot", "tracking-off", "tracking-on", "plus-off", "plus-on"} {
		confirmation := ""
		if action == "home" {
			confirmation = "off|" + appID + "|" + appID
		}
		if _, err := d.change(action, confirmation); err != nil {
			t.Fatal(action, err)
		}
	}
	for _, id := range []string{"tvplus", "not-listed", ""} {
		if _, err := d.change("remove", id); err == nil || removed {
			t.Fatal("unsafe removal", id)
		}
	}
	if _, err := d.change("remove", "netflix"); err != nil || !removed {
		t.Fatal(err)
	}
	if _, err := d.change("unknown", ""); err == nil {
		t.Fatal("unsupported action")
	}
}
func TestReleaseFilter(t *testing.T) {
	if !stableTag.MatchString("v1.6.1") || stableTag.MatchString("v1.6.1-rc.2") {
		t.Fatal("bad stable version filter")
	}
	for _, p := range []string{"windows/amd64", "darwin/arm64", "darwin/amd64", "linux/amd64", "linux/arm64"} {
		a, b, _ := strings.Cut(p, "/")
		if setupAsset(a, b) == "" {
			t.Error(p)
		}
	}
	oldURL, repo, version := releaseURL, Repo, Version
	defer func() { releaseURL, Repo, Version = oldURL, repo, version }()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"tag_name":"v1.7.0","html_url":"https://invalid.example","assets":[{"name":"CleanHomeSetup-Windows.exe","browser_download_url":"https://invalid.example/windows"}]}`))
	}))
	defer s.Close()
	Repo = "obassn/Liquid-Tizen"
	releaseURL = s.URL + "/%s"
	Version = "1.6.0"
	check := checkUpdates()
	if check["setup"] != true || check["page"] != "https://github.com/obassn/Liquid-Tizen/releases/tag/v1.7.0" {
		t.Fatal(check)
	}
	if _, err := downloadSetup(func(int, string) {}); err == nil {
		t.Fatal("foreign URL accepted")
	}
}
