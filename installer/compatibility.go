package main

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Only expose the capability fields used by the compatibility pane.
// A debugger or native CPU architecture is not evidence that a TPK can be installed.
type tvCompatibility struct {
	Build     string `json:"build"`
	Engine    string `json:"engine,omitempty"`
	Estimated bool   `json:"estimated,omitempty"`
	API       string `json:"api,omitempty"`
	CPU       string `json:"cpu,omitempty"`
	Profile   string `json:"profile,omitempty"`
	Native    string `json:"native,omitempty"`
	Dotnet    string `json:"dotnet,omitempty"`
	RAM       string `json:"ram,omitempty"`
	Storage   string `json:"storage,omitempty"`
	Signing   string `json:"signing,omitempty"`
}

// Samsung's web-engine table is indexed by the installed platform, not the
// model year. Firmware upgrades can change the platform after manufacture.
// https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html
var tvEngines = map[string]string{
	"5.5": "69", "6.0": "76", "6.5": "85", "7.0": "94", "8.0": "108", "9.0": "120", "10.0": "130",
}

var compatibilitySize = regexp.MustCompile(`(?i)^[0-9]+(?:\.[0-9]+)?\s*(?:[KMGT]i?B|bytes)$`)

func detectCompatibility(platform string, caps map[string]string) *tvCompatibility {
	first := func(keys ...string) string {
		for _, key := range keys {
			if s := strings.TrimSpace(caps[key]); s != "" && len(s) <= 64 {
				return s
			}
		}
		return ""
	}
	size := func(keys ...string) string {
		for _, k := range keys {
			if s := first(k); compatibilitySize.MatchString(s) {
				return s
			}
			if n, e := strconv.ParseUint(first(k+"_bytes"), 10, 64); e == nil {
				return fmt.Sprintf("%.1f MiB", float64(n)/(1<<20))
			}
			if n, e := strconv.ParseUint(first(k+"_mb"), 10, 64); e == nil {
				return fmt.Sprintf("%d MB", n)
			}
		}
		return ""
	}
	flag := func(key string) string {
		switch strings.ToLower(first(key)) {
		case "true", "1", "yes", "enabled":
			return "Reported"
		case "false", "0", "no", "disabled":
			return "Unsupported"
		}
		return ""
	}
	c := &tvCompatibility{Build: appKind(platform), CPU: first("cpu_arch", "architecture", "core_abi"), Profile: first("profile_name"), API: first("api_version", "api_level", "platform_api_version"), Engine: first("web_engine_version", "browser_version"), Native: flag("native_support"), Dotnet: flag("dotnet_support"), RAM: size("available_memory", "available_ram", "free_memory"), Storage: size("available_storage", "free_storage")}
	if c.Engine == "" {
		parts := strings.Split(platform, ".")
		if len(parts) >= 2 {
			if engine := tvEngines[parts[0]+"."+parts[1]]; engine != "" {
				c.Engine = "Chromium " + engine
				c.Estimated = true
			}
		}
	}
	return c
}

// Keep the web bundle appropriate for this firmware even when Web is pinned.
// Native must pass signing, feature parity and on-device benchmarks first.
func launcherBuild(platform, mode string) (string, error) {
	switch mode {
	case "", "auto", "web":
		return appKind(platform), nil
	default:
		return "", errors.New("Choose Auto or Web. Native is an experimental benchmark only.")
	}
}

func (s *server) saveLauncherMode(id, mode string) error {
	if mode != "auto" && mode != "web" {
		return errors.New("Choose Auto or Web.")
	}
	s.Lock()
	defer s.Unlock()
	if s.job.Running {
		return errors.New("Wait for the current operation to finish.")
	}
	for i, t := range s.tvs {
		if t.ID != id {
			continue
		}
		previous := t.Pick.LauncherMode
		s.tvs[i].Pick.LauncherMode = mode
		if e := writeJSON("tvs.json", s.tvs); e != nil {
			s.tvs[i].Pick.LauncherMode = previous
			return e
		}
		return nil
	}
	return errors.New("Select a saved TV first.")
}
