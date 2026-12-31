package main

// Remembers which TVs have the app, and brings them to the newest version.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// installed is one TV with the app on it. Pick holds the choices that were made for this TV.
type installed struct {
	PhotoInbox    *photoInbox      `json:"photoInbox,omitempty"`
	Compatibility *tvCompatibility `json:"compatibility,omitempty"`
	DeviceKey     string           `json:"deviceKey,omitempty"`
	Tizen         string           `json:"tizen"`
	ID            string           `json:"id"`
	Name          string           `json:"name"`
	Model         string           `json:"model"`
	IP            string           `json:"ip"`
	Port          int              `json:"port"`
	Version       string           `json:"version"` // empty when it was installed before the setup kept this list
	Date          string           `json:"date"`
	Pick          choices          `json:"pick"`
	Removed       []string         `json:"removed"`    // app ids removed by Debloat, so the user has a record
	VetroToken    string           `json:"vetroToken"` // Vetro dashboard session token after pairing
}

func tvID(duid string) string { sum := sha256.Sum256([]byte(duid)); return hex.EncodeToString(sum[:6]) }

// remember adds or replaces a TV. The caller holds the lock.
func (s *server) remember(tv tvInfo, version string, p choices) {
	entry := installed{PhotoInbox: tv.PhotoInbox, DeviceKey: tv.DeviceKey, Tizen: tv.Tizen, ID: tvID(tv.DUID), Name: tv.Name, Model: tv.Model, IP: tv.IP, Port: tv.Port, Version: version, Date: time.Now().Format("2006-01-02"), Pick: p}
	entry.Pick.IP = tv.IP
	for i, old := range s.tvs {
		if old.ID == entry.ID {
			entry.VetroToken, entry.Removed = old.VetroToken, old.Removed
			if entry.DeviceKey == "" {
				entry.DeviceKey = old.DeviceKey
			}
			s.tvs[i] = entry
			writeJSON("tvs.json", s.tvs)
			return
		}
	}
	s.tvs = append(s.tvs, entry)
	writeJSON("tvs.json", s.tvs)
}

// adopt recognises a TV that got the app from an earlier setup, which kept no list.
func (s *server) adopt(tv tvInfo) {
	s.Lock()
	defer s.Unlock()
	for i, old := range s.tvs {
		if old.ID == tvID(tv.DUID) {
			if old.IP != tv.IP || old.Port != tv.Port {
				s.tvs[i].IP, s.tvs[i].Port = tv.IP, tv.Port
				writeJSON("tvs.json", s.tvs)
			}
			return
		}
	}
	if on, version := askApp(tv.IP); on {
		s.remember(tv, version, s.pick)
	}
}

const appID = "ClnHome001.Launcher"

// askApp asks the TV about the app. TVs that do not answer such questions count as "not installed".
func askApp(ip string) (on bool, version string) {
	resp, err := (&http.Client{Timeout: 3 * time.Second}).Get(fmt.Sprintf(tvWeb, ip) + "applications/" + appID)
	if err != nil {
		return false, ""
	}
	defer resp.Body.Close()
	var app struct {
		ID      string `json:"id"`
		Version string `json:"version"`
	}
	if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&app) != nil || !strings.HasPrefix(app.ID, "ClnHome001") {
		return false, ""
	}
	return true, app.Version
}

type release struct {
	Tag    string `json:"tag_name"`
	Notes  string `json:"body"`
	Page   string `json:"html_url"`
	Assets []struct {
		Name   string `json:"name"`
		URL    string `json:"browser_download_url"`
		Digest string `json:"digest"`
	} `json:"assets"`
}

var releaseURL = "https://api.github.com/repos/%s/releases/latest"

func latestRelease() (*release, error) {
	if Repo == "" {
		return nil, errors.New("This setup has no address for updates.")
	}
	data, err := getURL(fmt.Sprintf(releaseURL, Repo), 10*time.Second)
	if err != nil {
		if strings.HasSuffix(err.Error(), "404") {
			return nil, errors.New("There is no release on GitHub yet.")
		}
		return nil, errors.New("GitHub is not reachable. Check the internet connection.")
	}
	r := &release{}
	if err = json.Unmarshal(data, r); err != nil || !stableTag.MatchString(r.Tag) {
		return nil, errors.New("GitHub gave an unexpected answer.")
	}
	r.Page = "https://github.com/" + Repo + "/releases/tag/" + r.Tag
	return r, nil
}

// checkUpdates tells the newest version, and whether this setup program itself is older.
func checkUpdates() map[string]any {
	out := map[string]any{"version": Version, "setup": false, "notes": "", "page": "", "problem": ""}
	r, err := latestRelease()
	if err != nil {
		out["problem"] = err.Error()
	} else if newer(r.Tag, Version) {
		out["version"], out["setup"], out["notes"], out["page"] = strings.TrimPrefix(r.Tag, "v"), true, r.Notes, r.Page
	}
	return out
}

// find opens the TV with this ID. Its address may have changed since the last time.
func (s *server) find(entry installed, report func(int, string)) (tvInfo, error) {
	report(1, "Connecting to the TV")
	try := func(ip string) (tvInfo, bool) {
		c, port, err := s.dial(ip)
		if err != nil {
			return tvInfo{}, false
		}
		defer c.Close()
		duid, err := c.duid()
		if err != nil || tvID(duid) != entry.ID {
			return tvInfo{}, false
		}
		return tvInfo{IP: ip, Name: entry.Name, Model: entry.Model, Port: port, DUID: duid, Tizen: c.capability()["platform_version"], HasProof: true}, true
	}
	address := entry.IP
	if entry.Port != 0 {
		address = net.JoinHostPort(entry.IP, fmt.Sprint(entry.Port))
	}
	if tv, ok := try(address); ok {
		tv.IP = entry.IP
		return tv, nil
	}
	report(3, "Looking for the TV in the network")
	for _, found := range scanTVs() {
		if tv, ok := try(found.IP); ok {
			return tv, nil
		}
	}
	return tvInfo{}, whyNot(entry.IP)
}

func (s *server) update(id string) error {
	s.Lock()
	var entry *installed
	for _, t := range s.tvs {
		if t.ID == id {
			entry = &t
		}
	}
	s.Unlock()
	if entry == nil {
		return errors.New("This TV is not in the list any more.")
	}
	return s.start("install", func(report func(int, string)) (string, error) {
		tv, err := s.find(*entry, report)
		if err != nil {
			return "", err
		}
		return s.installOn(tv, entry.Pick, report)
	})
}

func (s *server) forget(id string) {
	s.Lock()
	defer s.Unlock()
	keep := []installed{}
	for _, t := range s.tvs {
		if t.ID != id {
			keep = append(keep, t)
		}
	}
	s.tvs = keep
	writeJSON("tvs.json", s.tvs)
}

// recordRemoved notes which apps Debloat removed from the TV at this address, matched by IP, so the
// user keeps a record. A TV not in the list (no app installed) is skipped.
func (s *server) recordRemoved(address string, apps []string) {
	if len(apps) == 0 {
		return
	}
	ip := strings.SplitN(address, ":", 2)[0]
	s.Lock()
	defer s.Unlock()
	for i := range s.tvs {
		if s.tvs[i].IP != ip {
			continue
		}
		have := map[string]bool{}
		for _, a := range s.tvs[i].Removed {
			have[a] = true
		}
		for _, a := range apps {
			if !have[a] {
				s.tvs[i].Removed = append(s.tvs[i].Removed, a)
			}
		}
		writeJSON("tvs.json", s.tvs)
		return
	}
}
