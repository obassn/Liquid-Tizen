package main

// Only exposes existing settings on an owner-configured Vetro dashboard.
// No root installation, shell snippets, arbitrary URLs or arbitrary package names.
import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

type dashboardClient struct{ base, token string }

// errNeedsPair means the Vetro dashboard asked this PC to pair before it answers.
var errNeedsPair = errors.New("PAIR")

type removablePackage struct {
	PackageID string `json:"packageId"`
	AppID     string `json:"appId"`
}
type optionalItem struct {
	ID       string             `json:"id"`
	Label    string             `json:"label"`
	Packages []removablePackage `json:"packages"`
}
type panelInfo struct {
	Mode            string         `json:"mode"`
	CustomApp       string         `json:"customApp"`
	Installed       bool           `json:"installed"`
	CustomAPI       bool           `json:"customApi"`
	CustomAPIActive bool           `json:"customApiActive"`
	Boot            *bool          `json:"boot"`
	ACR             any            `json:"acrStatus"`
	Items           []optionalItem `json:"items"`
	AppsKnown       bool           `json:"appsKnown"`
	Found           bool           `json:"found"`
}
type panelResponse struct {
	panelInfo
	OK    *bool  `json:"ok"`
	Error string `json:"error"`
	Apps  []struct {
		AppID string `json:"appId"`
		Boot  *bool  `json:"onboot"`
	} `json:"apps"`
	ACRData struct {
		Status any `json:"recognitionStatus"`
	} `json:"acr"`
	Changed []string `json:"changed"`
}

func (d dashboardClient) call(path string, body any) (panelResponse, error) {
	var response panelResponse
	method := "GET"
	var b []byte
	if body != nil {
		method = "POST"
		b, _ = json.Marshal(body)
	}
	req, err := http.NewRequest(method, d.base+path, bytes.NewReader(b))
	if err != nil {
		return response, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if d.token != "" {
		req.Header.Set("Authorization", "Bearer "+d.token)
	}
	timeout := 12 * time.Second
	if body != nil {
		timeout = 2 * time.Minute
	}
	client := http.Client{Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return response, err
	}
	defer res.Body.Close()
	if json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&response) != nil {
		return response, errors.New("Unrecognized Vetro response. Check the dashboard on the TV.")
	}
	if res.StatusCode == 401 {
		return response, errNeedsPair
	}
	if response.Error != "" {
		return response, errors.New(response.Error)
	}
	if res.StatusCode != 200 || response.OK != nil && !*response.OK {
		return response, fmt.Errorf("Vetro declined this action (HTTP %d). Check the TV dashboard.", res.StatusCode)
	}
	return response, nil
}
func (d dashboardClient) inspect() (panelInfo, error) {
	var p panelInfo
	dock, e := d.call("dock", nil)
	if e == nil {
		p = dock.panelInfo
	}
	apps, ae := d.call("apps?refresh=1", nil)
	if ae == nil {
		for _, a := range apps.Apps {
			if a.AppID == appID {
				p.Found = true
				p.Boot = a.Boot
			}
		}
	}
	if data, err := d.call("privacy", nil); err == nil {
		p.ACR = data.ACRData.Status
	}
	if data, err := d.call("quick/uninstall", nil); err == nil && data.Items != nil {
		p.AppsKnown = true
		p.Items = nil
		for _, i := range data.Items {
			if optional(i) {
				p.Items = append(p.Items, i)
			}
		}
	}
	if e != nil && ae != nil && !p.AppsKnown {
		return p, e
	}
	return p, nil
}
func optional(i optionalItem) bool {
	if i.ID == "" || i.Label == "" || len(i.ID) > 96 {
		return false
	}
	switch i.ID {
	case "tvplus", "netflix", "primevideo", "appletv", "disney", "spotify", "xbox", "geforce", "luna", "gallery", "health":
	default:
		return false
	}
	if len(i.Packages) == 0 {
		return false
	}
	all := strings.ToLower(i.ID + " " + i.Label)
	for _, pkg := range i.Packages {
		if pkg.PackageID == "" {
			return false
		}
		all += " " + strings.ToLower(pkg.AppID+" "+pkg.PackageID)
	}
	for _, blocked := range []string{"samsung home", "smarthub", "smart hub", "launcher", "settings", "systemui", "vetro", "clnhome001", "tvunlock02", "clean home", "firmware", "package manager"} {
		if strings.Contains(all, blocked) {
			return false
		}
	}
	return true
}
func (d dashboardClient) change(action, id string) (string, error) {
	var result panelResponse
	var err error
	switch action {
	case "home", "restore", "boot", "unboot":
		p, e := d.inspect()
		if e != nil {
			return "", e
		}
		if action == "boot" || action == "unboot" {
			if !p.Found || p.Boot == nil {
				return "", errors.New("This TV does not report a startup setting for Clean Home.")
			}
			_, err = d.call("components/action", map[string]any{"action": "flags", "flag": "onboot", "appId": appID, "enabled": action == "boot"})
		} else if action == "restore" {
			if p.Mode != "custom" || p.CustomApp != appID {
				return "", errors.New("Clean Home is not the active launcher.")
			}
			_, err = d.call("dock", map[string]string{"action": "disableCustom"})
		} else {
			if !p.Found || !p.Installed || p.Mode != "off" || p.CustomAPI || p.CustomAPIActive {
				return "", errors.New("Install Clean Home and turn off any other custom launcher and its API access in Vetro first.")
			}
			_, err = d.call("dock", map[string]string{"action": "enableCustom", "appId": appID})
		}
		if err != nil {
			return "", err
		}
		now, e := d.inspect()
		if e != nil {
			return "", e
		}
		switch action {
		case "home":
			if now.Mode == "custom" && now.CustomApp == appID {
				return "Vetro reports Clean Home as the launcher. Test Home on the remote.", nil
			}
		case "restore":
			if now.Mode == "off" {
				return "Samsung Home restored.", nil
			}
		default:
			if now.Boot != nil && *now.Boot == (action == "boot") {
				return "Startup setting verified. Test it after a full restart.", nil
			}
		}
		return "", errors.New("Could not verify the new setting. Refresh before trying again.")
	case "tracking-off", "tracking-on", "plus-off", "plus-on":
		group := "tracking-all"
		if strings.HasPrefix(action, "plus") {
			group = "tvplus"
		}
		result, err = d.call("quick", map[string]any{"id": group, "off": strings.HasSuffix(action, "-off")})
		if err == nil && result.Changed != nil {
			return fmt.Sprintf("Vetro reported %d component changes.", len(result.Changed)), nil
		}
	case "remove":
		list, e := d.call("quick/uninstall", nil)
		if e != nil {
			return "", e
		}
		for _, item := range list.Items {
			if item.ID != id || !optional(item) {
				continue
			}
			result, err = d.call("quick/uninstall", map[string]string{"id": id})
			if err == nil && result.OK != nil && *result.OK {
				return item.Label + " removed.", nil
			}
			break
		}
	default:
		return "", errors.New("Unsupported action.")
	}
	if err == nil {
		err = errors.New("The TV did not confirm the change. Check Vetro before retrying.")
	}
	return "", err
}
func (s *server) panel(id string) (dashboardClient, error) {
	s.Lock()
	var t installed
	for _, v := range s.tvs {
		if v.ID == id {
			t = v
			break
		}
	}
	s.Unlock()
	if t.ID == "" || !net.ParseIP(t.IP).IsPrivate() {
		return dashboardClient{}, errors.New("Choose a saved TV on your local network.")
	}
	addr := t.IP
	if t.Port != 0 {
		addr = fmt.Sprintf("%s:%d", t.IP, t.Port)
	}
	c, _, e := s.dial(addr)
	if e != nil {
		return dashboardClient{}, e
	}
	defer c.Close()
	uid, e := c.duid()
	if e != nil || tvID(uid) != t.ID {
		return dashboardClient{}, errors.New("TV identity changed. Reconnect in setup.")
	}
	var major int
	fmt.Sscanf(c.capability()["platform_version"], "%d", &major)
	if major < 6 {
		return dashboardClient{}, errors.New("Vetro does not support launcher controls on this Tizen version.")
	}
	page := dashboard(t.IP)
	if page == "" {
		return dashboardClient{}, errors.New("No compatible Vetro dashboard detected. Use the TV settings below.")
	}
	return dashboardClient{base: page, token: t.VetroToken}, nil
}

// ---- Vetro pairing: the TV shows a six-digit code, the PC confirms it and keeps a token.

type authReply struct {
	ID        string `json:"id"`
	ExpiresIn int    `json:"expiresIn"`
	OK        bool   `json:"ok"`
	Token     string `json:"token"`
	Error     string `json:"error"`
}

func (d dashboardClient) authCall(path string, body any) (authReply, int, error) {
	var out authReply
	b, _ := json.Marshal(body)
	req, err := http.NewRequest("POST", d.base+path, bytes.NewReader(b))
	if err != nil {
		return out, 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return out, 0, err
	}
	defer res.Body.Close()
	json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out)
	return out, res.StatusCode, nil
}

// vetroPair asks the dashboard to show a pairing code on the TV. It returns the pairing id and how
// long the code lasts.
func (s *server) vetroPair(id, name string) (string, int, error) {
	d, err := s.panel(id)
	if err != nil {
		return "", 0, err
	}
	r, status, err := d.authCall("auth/pair", map[string]string{"name": name})
	if err != nil {
		return "", 0, errors.New("Could not reach the Vetro dashboard on the TV.")
	}
	if status == 429 {
		return "", 0, errors.New("A code is already on the TV. Enter it below, or wait a few seconds and try again.")
	}
	if r.ID == "" {
		if r.Error != "" {
			return "", 0, errors.New(r.Error)
		}
		return "", 0, errors.New("The TV did not start pairing.")
	}
	if r.ExpiresIn <= 0 {
		r.ExpiresIn = 120
	}
	return r.ID, r.ExpiresIn, nil
}

// vetroConfirm submits the code the TV showed; on success it stores the token for later calls.
func (s *server) vetroConfirm(id, pairID, code string) error {
	d, err := s.panel(id)
	if err != nil {
		return err
	}
	r, status, err := d.authCall("auth/confirm", map[string]string{"id": pairID, "code": code})
	if err != nil {
		return errors.New("Could not reach the Vetro dashboard on the TV.")
	}
	if !r.OK || r.Token == "" {
		switch {
		case status == 403:
			return errors.New("Wrong code. Check the digits on the TV and try again.")
		case status == 410:
			return errors.New("The code expired. Start pairing again.")
		case r.Error != "":
			return errors.New(r.Error)
		default:
			return errors.New("Pairing was not confirmed.")
		}
	}
	s.Lock()
	for i := range s.tvs {
		if s.tvs[i].ID == id {
			s.tvs[i].VetroToken = r.Token
			writeJSON("tvs.json", s.tvs)
			break
		}
	}
	s.Unlock()
	return nil
}
