package main

import (
	"encoding/json"
	"errors"
	"fmt"
)

const legacyAppID = "tvunlock02.Launcher"

type launcherApp struct {
	AppID     string `json:"appId"`
	Boot      *bool  `json:"onboot"`
	System    *bool  `json:"system"`
	Removable *bool  `json:"removable"`
	Show      *bool  `json:"show"`
	Disabled  *bool  `json:"disabled"`
}

// Only the two application IDs shipped by Clean Home can be sent to Vetro.
func cleanHome(id string) bool { return id == appID || id == legacyAppID }

func (d dashboardClient) launcher() (panelInfo, error) {
	r, err := d.call("dock", nil)
	if err != nil {
		return panelInfo{}, err
	}
	p := panelInfo{Mode: r.Mode, CustomApp: r.CustomApp, Installed: r.Installed, Busy: r.Busy, Warning: r.Warning, CustomAPI: r.CustomAPI, CustomAPIActive: r.CustomAPIActive}
	p.Active = p.Mode == "custom" && cleanHome(p.CustomApp)
	switch {
	case p.Busy:
		p.HomeIssue = "Vetro is changing the launcher. Wait a moment, then refresh."
	case p.Mode != "off" && p.Mode != "vetro" && (p.Mode != "custom" || p.CustomApp == ""):
		p.HomeIssue = "Vetro did not report a supported Home mode. Check Launcher in the Vetro dashboard."
	case !p.Installed && !p.Active:
		p.HomeIssue = "Vetro reports missing launcher files. Check the Launcher panel in Vetro."
	}
	return p, nil
}

func (d dashboardClient) inspect() (panelInfo, error) {
	p, err := d.launcher()
	if err != nil {
		return p, err
	}
	apps, e := d.call("apps?refresh=1", nil)
	if e == errNeedsPair {
		return p, e
	}
	// Prefer the active edition when both versions are installed. Otherwise prefer the current one.
	var chosen launcherApp
	// GET /dock uses apps for catalog statistics (an object), whereas
	// GET /apps returns an array. Decode only the inventory response here.
	var inventory []launcherApp
	if e == nil && (json.Unmarshal(apps.Apps, &inventory) != nil || inventory == nil) {
		e = errors.New("Unrecognized app list from Vetro.")
	}
	for _, a := range inventory {
		if !cleanHome(a.AppID) || p.Active && a.AppID != p.CustomApp {
			continue
		}
		chosen = a
		if a.AppID == appID {
			break
		}
	}
	if e == nil && chosen.AppID != "" {
		p.Found = true
		p.Target = chosen.AppID
		p.Boot = chosen.Boot
	}
	// The dock is authoritative even when the slower app registry is unavailable.
	if p.Active || p.HomeIssue != "" {
		return p, nil
	}
	switch {
	case e != nil:
		p.HomeIssue = "Could not read the Vetro app list. Refresh to retry. " + e.Error()
	case apps.RegistryError != "":
		p.HomeIssue = "Vetro could not verify installed apps. Check Apps in the dashboard and refresh. " + apps.RegistryError
	case !p.Found:
		p.HomeIssue = "Clean Home is missing from Vetro’s app list. Install it on this TV, then refresh."
	case chosen.Disabled != nil && *chosen.Disabled:
		p.HomeIssue = "Clean Home is disabled. Enable it in Vetro’s Apps list and refresh."
	case chosen.System != nil && *chosen.System || chosen.Show != nil && !*chosen.Show || chosen.Removable != nil && !*chosen.Removable:
		p.HomeIssue = "Vetro requires a visible, removable user app. Check Clean Home in the dashboard’s Apps list."
	}
	return p, nil
}

func (d dashboardClient) dockAction(action, target string) error {
	body := map[string]string{"action": action}
	if action == "enableCustom" {
		if !cleanHome(target) {
			return errors.New("Unknown Clean Home edition.")
		}
		body["appId"] = target
	}
	_, err := d.call("dock", body)
	return err
}

// The Vetro dashboard changes custom apps in one request. Only its built-in
// launcher requires a separate disable step. Never request custom API access.
func (d dashboardClient) changeHome(action, confirmed string) (string, error) {
	if action == "restore" {
		p, err := d.launcher()
		if err != nil {
			return "", err
		}
		if !p.Active || p.Busy || confirmed != "" && confirmed != p.CustomApp {
			return "", errors.New("Check the active Clean Home launcher and refresh before restoring.")
		}
		if err = d.dockAction("disableCustom", ""); err != nil {
			return "", err
		}
		now, err := d.launcher()
		if err != nil {
			return "", err
		}
		if now.Mode != "off" {
			return "", errors.New("Samsung Home could not be verified. Refresh to check the launcher.")
		}
		return "Samsung Home restored.", nil
	}
	p, err := d.inspect()
	if err != nil {
		return "", err
	}
	if p.HomeIssue != "" {
		return "", errors.New(p.HomeIssue)
	}
	if p.Active {
		return "Clean Home is already selected.", nil
	}
	// Bind confirmation to both the launcher being replaced and the chosen installation.
	if confirmed != p.Mode+"|"+p.CustomApp+"|"+p.Target {
		return "", errors.New("The launcher selection changed. Refresh and confirm again.")
	}
	before, err := d.launcher()
	if err != nil {
		return "", err
	}
	if before.HomeIssue != "" || before.Mode != p.Mode || before.CustomApp != p.CustomApp {
		return "", errors.New("The launcher changed while checking apps. Refresh and confirm again.")
	}
	if p.Mode == "vetro" {
		err = d.dockAction("disable", "")
		now, check := d.launcher()
		if check != nil {
			return "", fmt.Errorf("Check Home in Vetro before retrying. %w", check)
		}
		if now.Mode != "off" || now.Busy {
			return "", errors.New("Vetro did not confirm the switch to Samsung Home. Refresh before trying again.")
		}
		if err != nil {
			return "", d.restoreVetro(err)
		}
	}
	err = d.dockAction("enableCustom", p.Target)
	now, check := d.launcher()
	if check != nil {
		return "", fmt.Errorf("Check Home in Vetro before retrying. %w", check)
	}
	if now.Mode == "custom" && now.CustomApp == p.Target {
		return "Clean Home is selected. Test Home on the remote.", nil
	}
	if err == nil {
		err = errors.New("Vetro did not confirm Clean Home as the launcher.")
	}
	if p.Mode == "vetro" && now.Mode == "off" && !now.Busy {
		return "", d.restoreVetro(err)
	}
	return "", err
}

func (d dashboardClient) restoreVetro(cause error) error {
	if d.dockAction("enable", "") == nil {
		if now, e := d.launcher(); e == nil && now.Mode == "vetro" {
			return fmt.Errorf("The previous Vetro launcher was restored. %w", cause)
		}
	}
	return fmt.Errorf("Could not verify recovery. Check Launcher in the Vetro dashboard. %w", cause)
}
