package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Capture a single remote button only on demand. No key history leaves the
// backend. Observe temporarily pauses Vetro's saved shortcuts.
func (d dashboardClient) listen(ctx context.Context) (key record, err error) {
	first, err := d.request(ctx, "input", nil)
	if err != nil {
		return nil, err
	}
	st := first.child("status")
	mode := st.child("policy").str("mode")
	if mode != "off" && mode != "filter" {
		return nil, errors.New("Check the remote in Vetro. Another listener may be running.")
	}
	pref := st.child("preference")
	restore := record{"device": "auto", "mode": "off"}
	if mode == "filter" || pref["enabled"] == true {
		dev := pref.str("node")
		if dev == "" {
			dev = pref.str("device")
		}
		if dev == "" {
			dev = st.child("policy").str("node")
		}
		if dev == "" {
			dev = "all"
		}
		restore = record{"device": dev, "mode": "filter"}
	}
	defer func() {
		// Cancellation of the UI request must not cancel the restore request.
		recovery, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		now, e := d.request(recovery, "input", nil)
		if e == nil && now.child("status").child("policy").str("mode") == restore.str("mode") && now.child("status").child("preference")["enabled"] == (restore.str("mode") == "filter") {
			return
		}
		if e == nil && now.child("status").child("policy").str("mode") == "filter" && restore.str("mode") == "off" {
			return
		}
		res, e := d.request(recovery, "input", restore)
		if e != nil || !inputConfirmed(res, restore.str("mode")) {
			key = nil
			err = errors.New("Could not confirm the prior remote mode. Check interception in Vetro before continuing.")
		}
	}()
	live, err := d.request(ctx, "input", record{"mode": "observe", "device": "auto"})
	if err != nil {
		return nil, err
	}
	deadline, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	tick := time.NewTicker(400 * time.Millisecond)
	defer tick.Stop()
	for {
		status := live.child("status")
		if status.child("policy").str("mode") != "observe" {
			return nil, errors.New("Vetro stopped listening. Check that the remote is connected.")
		}
		for _, ev := range status.rows("events") {
			code := fmt.Sprint(ev["code"])
			if ev.str("action") != "down" || !validCode(code) {
				continue
			}
			return record{"key": ev.str("key"), "code": code}, nil
		}
		select {
		case <-deadline.Done():
			return nil, errors.New("No button detected. Try again with the physical remote.")
		case <-tick.C:
		}
		live, err = d.request(deadline, "input", nil)
		if err != nil {
			return nil, err
		}
	}
}

func validCode(s string) bool {
	n, e := strconv.Atoi(s)
	return e == nil && n >= 0 && n <= 767 && s == strconv.Itoa(n)
}
func inputConfirmed(r record, mode string) bool {
	p := r.child("status").child("policy")
	return p.str("mode") == mode && (mode == "off" || p["connected"] == true) && r["persisted"] != false
}

func ruleID(rules []record) string {
	raw, _ := json.Marshal(rules)
	return fmt.Sprintf("%x", sha256.Sum256(raw))
}
func reserved(r record, code string) bool {
	for _, k := range r.rows("reserved") {
		if fmt.Sprint(k["code"]) == code {
			return true
		}
	}
	return false
}
func (d dashboardClient) targets(ctx context.Context) (map[string]string, error) {
	list, err := d.request(ctx, "apps?refresh=1", nil)
	if err != nil {
		return nil, err
	}
	apps := map[string]string{}
	for _, a := range list.rows("apps") {
		id := a.str("appId")
		if id == "" || a["show"] != true || a["disabled"] == true || a["launchRisk"] != nil && a["launchRisk"] != false && a["launchRisk"] != "" || strings.HasPrefix(id, "com.samsung.tv.coba.setting") {
			continue
		}
		name := a.str("name")
		if name == "" {
			name = id
		}
		apps[id] = name
	}
	return apps, nil
}
func (d dashboardClient) remote(ctx context.Context) (record, error) {
	data, err := d.request(ctx, "remap", nil)
	if err != nil {
		return nil, err
	}
	rules := data.rows("rules")
	if rules == nil {
		return nil, errors.New("Vetro did not return a shortcut list.")
	}
	input, err := d.request(ctx, "input", nil)
	if err != nil {
		return nil, err
	}
	apps, err := d.targets(ctx)
	if err != nil {
		return nil, err
	}
	list := []record{}
	for _, r := range rules {
		trigger := r.child("trigger")
		if trigger.str("type") != "physical" {
			continue
		}
		item := record{"code": trigger.str("value"), "enabled": r["enabled"] != false}
		if act := r.rows("actions"); len(act) == 1 && act[0].str("type") == "launch" {
			item["app"] = act[0].str("appId")
		}
		list = append(list, item)
	}
	st := input.child("status")
	enabled := st.child("preference")["enabled"] == true || st.child("policy").str("mode") == "filter"
	return record{"apps": apps, "rules": list, "revision": ruleID(rules), "reserved": data["reserved"], "tuner": data.child("tuner")["enabled"] == true, "enabled": enabled, "connected": inputConfirmed(input, "filter")}, nil
}

func (d dashboardClient) setFilter(ctx context.Context, on bool) (record, error) {
	mode := "off"
	if on {
		mode = "filter"
	}
	res, err := d.request(ctx, "input", record{"mode": mode, "device": "all"})
	if err != nil {
		return nil, err
	}
	if !inputConfirmed(res, mode) {
		return nil, errors.New("Remote interception was not confirmed. Check the physical remote in Vetro.")
	}
	return record{"enabled": on}, nil
}

func (d dashboardClient) updateRemote(ctx context.Context, r controlRequest) (record, error) {
	if r.Op == "filter" {
		return d.setFilter(ctx, r.On)
	}
	if !validCode(r.Code) {
		return nil, errors.New("Listen for a remote button first.")
	}
	if r.Op == "save" {
		apps, e := d.targets(ctx)
		if e != nil {
			return nil, e
		}
		if _, ok := apps[r.App]; !ok {
			return nil, errors.New("Choose a visible, enabled TV app.")
		}
	}
	current, err := d.request(ctx, "remap", nil)
	if err != nil {
		return nil, err
	}
	rules := current.rows("rules")
	if rules == nil || ruleID(rules) != r.Expected {
		return nil, errors.New("Shortcuts changed on the TV. Refresh before editing.")
	}
	if r.Op == "save" && reserved(current, r.Code) {
		return nil, errors.New("Vetro already uses this button. Choose another button.")
	}
	next := make([]record, 0, len(rules)+1)
	found := false
	for _, old := range rules {
		trigger := old.child("trigger")
		if trigger.str("type") == "physical" && trigger.str("value") == r.Code {
			actions := old.rows("actions")
			if found || len(actions) != 1 || actions[0].str("type") != "launch" {
				return nil, errors.New("This button has a complex shortcut. Edit it in Vetro to preserve the other actions.")
			}
			found = true
			if r.Op == "save" {
				old["enabled"] = true
				old["actions"] = []record{{"type": "launch", "appId": r.App}}
			} else {
				continue
			}
		}
		next = append(next, old)
	}
	if !found {
		if r.Op != "save" {
			return nil, errors.New("Shortcut no longer exists.")
		}
		id := "physical_" + r.Code
		for _, old := range rules {
			if old.str("id") == id {
				return nil, errors.New("This shortcut ID is already in use.")
			}
		}
		next = append(next, record{"id": id, "enabled": true, "trigger": record{"type": "physical", "value": r.Code}, "actions": []record{{"type": "launch", "appId": r.App}}})
	}
	result, err := d.request(ctx, "remap", record{"rules": next})
	if err != nil {
		return nil, err
	}
	if result["persisted"] != true || ruleID(result.rows("rules")) != ruleID(next) {
		return nil, errors.New("Could not verify the saved shortcuts. Refresh and check before retrying.")
	}
	check, err := d.request(ctx, "remap", nil)
	if err != nil || ruleID(check.rows("rules")) != ruleID(next) {
		return nil, errors.New("Remote shortcut readback failed. Refresh to check the TV.")
	}
	if r.Op == "save" && r.On {
		if _, err = d.setFilter(ctx, true); err != nil {
			return nil, fmt.Errorf("Shortcut saved. Could not activate it. %w", err)
		}
	}
	return record{"saved": true}, nil
}
