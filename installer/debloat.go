package main

// Debloat removes preinstalled store apps over SDB, without root and without Vetro. It uses the
// two commands a retail TV allows: "0 applist" to read the apps and "0 vd_appuninstall" to remove
// one. Platform packages are never listed or touched, so the TV launcher cannot be broken.

import (
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"
)

type tvApp struct {
	ID   string `json:"id"`   // package id used to uninstall
	App  string `json:"app"`  // full application id
	Name string `json:"name"` // shown to the user
	Safe bool   `json:"safe"` // a store app that is safe to remove
}

var appIDRE = regexp.MustCompile(`[A-Za-z0-9]{2,}(?:\.[A-Za-z0-9_-]+)+`)

// These look like store apps (ten characters, a dot, a name) but are infrastructure. Never remove.
var keepApps = map[string]bool{
	"ZODRT12q2l": true, // account plumbing
	"aQjWjLsPaO": true, // app launcher
	"30IKH0OX8U": true, // video background services
}

// safePkgid reports whether a package id is a removable store app: exactly ten letters or digits,
// and not one of the known infrastructure packages. Platform ids (org.tizen.*, com.samsung.*) and
// everything else fail the length test, so this is the hard guard that stops the TV being bricked.
func safePkgid(id string) bool {
	if len(id) != 10 || keepApps[id] {
		return false
	}
	for _, r := range id {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9')) {
			return false
		}
	}
	return true
}

// appList asks the TV for its installed apps and classifies each one.
func (s *server) appList(address string) ([]tvApp, error) {
	if address == "" {
		return nil, errors.New("Choose a TV first.")
	}
	c, _, err := s.dial(address)
	if err != nil {
		return nil, fmt.Errorf("The TV is not reachable: %w", err)
	}
	defer c.Close()
	out, err := c.shell("0 applist", 40*time.Second, nil)
	if err != nil && strings.TrimSpace(out) == "" {
		return nil, fmt.Errorf("The TV did not answer: %w", err)
	}
	seen := map[string]bool{}
	var apps []tvApp
	for _, tok := range appIDRE.FindAllString(out, -1) {
		dot := strings.IndexByte(tok, '.')
		if dot <= 0 || seen[tok] {
			continue
		}
		seen[tok] = true
		pkg, name := tok[:dot], tok[dot+1:]
		apps = append(apps, tvApp{ID: pkg, App: tok, Name: name, Safe: safePkgid(pkg)})
	}
	sort.Slice(apps, func(i, j int) bool {
		if apps[i].Safe != apps[j].Safe {
			return apps[i].Safe
		}
		return strings.ToLower(apps[i].Name) < strings.ToLower(apps[j].Name)
	})
	return apps, nil
}

// debloat removes the given package ids. It removes only ids that pass safePkgid, whatever the
// caller sends, and records what it removed so the user keeps a list.
func (s *server) debloat(address string, apps []string, report func(int, string)) (string, error) {
	if address == "" {
		return "", errors.New("Choose a TV first.")
	}
	c, _, err := s.dial(address)
	if err != nil {
		return "", fmt.Errorf("The TV is not reachable: %w", err)
	}
	defer c.Close()
	var done []string
	var log string
	for i, id := range apps {
		if !safePkgid(id) {
			log += id + ": left alone (protected)\n"
			continue
		}
		if len(apps) > 0 {
			report(10+i*80/len(apps), "Removing "+id)
		}
		out, _ := c.shell("0 vd_appuninstall "+id, 60*time.Second, nil)
		first := strings.TrimSpace(out)
		if nl := strings.IndexByte(first, '\n'); nl >= 0 {
			first = first[:nl]
		}
		log += id + ": " + first + "\n"
		done = append(done, id)
	}
	s.recordRemoved(address, done)
	report(95, "Done")
	return strings.TrimSpace(log), nil
}
