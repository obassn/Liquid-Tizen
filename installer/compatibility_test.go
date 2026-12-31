package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLauncherCompatibility(t *testing.T) {
	for _, tt := range []struct{ version, build, engine string }{
		{"5.5", "app-old", "Chromium 69"}, {"6.5", "app-old", "Chromium 85"}, {"7.0", "app-old", "Chromium 94"},
		{"8.0", "app-new", "Chromium 108"}, {"9.0.1", "app-new", "Chromium 120"}, {"10.0", "app-new", "Chromium 130"},
		{"11.0", "app-new", ""}, {"", "app-old", ""},
	} {
		c := detectCompatibility(tt.version, nil)
		if c.Build != tt.build || c.Engine != tt.engine || c.Estimated != (tt.engine != "") {
			t.Errorf("wrong profile for %q: %+v", tt.version, c)
		}
		for _, mode := range []string{"", "auto", "web"} {
			got, err := launcherBuild(tt.version, mode)
			if err != nil || got != tt.build {
				t.Error("wrong package for", mode, tt.version)
			}
		}
	}
	if _, err := launcherBuild("9.0", "native"); err == nil {
		t.Error("unverified native package allowed")
	}
	c := detectCompatibility("9.0", map[string]string{"cpu_arch": "armv7", "profile_name": "tv", "netcoredbg_support": "enabled", "platform_build_version": "opaque", "available_memory": "236", "free_storage_bytes": "1048576", "browser_version": "Chromium 121", "api_level": "9", "device_id": "secret"})
	if c.CPU != "armv7" || c.Profile != "tv" || c.Dotnet != "" || c.Native != "" || c.RAM != "" || c.Storage != "1.0 MiB" || c.Engine != "Chromium 121" || c.Estimated || c.API != "9" {
		t.Fatal(c)
	}
	b, _ := json.Marshal(c)
	if strings.Contains(string(b), "secret") {
		t.Error("unrelated device fields exposed")
	}
}
func TestLauncherPreference(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("CLEANHOME_DATA", dir)
	s := &server{tvs: []installed{{ID: "first", Pick: choices{Name: "Test"}}, {ID: "second"}}}
	if s.saveLauncherMode("missing", "auto") == nil || s.saveLauncherMode("first", "native") == nil {
		t.Fatal("invalid option accepted")
	}
	rec := httptest.NewRecorder()
	s.api(rec, httptest.NewRequest("POST", "/api/launcher-mode", strings.NewReader(`{"id":"first","q":"web"}`)))
	if rec.Code != 200 {
		t.Fatal(rec.Body.String())
	}
	b, err := os.ReadFile(filepath.Join(dir, "tvs.json"))
	if err != nil {
		t.Fatal(err)
	}
	var saved []installed
	if json.Unmarshal(b, &saved) != nil || len(saved) != 2 || saved[0].Pick.LauncherMode != "web" || saved[0].Pick.Name != "Test" || saved[1].Pick.LauncherMode != "" {
		t.Fatal("wrong settings persisted")
	}
	s.job.Running = true
	if s.saveLauncherMode("first", "auto") == nil || s.tvs[0].Pick.LauncherMode != "web" {
		t.Fatal("mode changed mid-install")
	}
}
