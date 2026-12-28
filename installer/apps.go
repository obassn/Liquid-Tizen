package main

// Installs any other .wgt app, signed with the certificate this setup made for the TV.

import (
	"bytes"
	"encoding/base64"
	"encoding/xml"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"regexp"
	"strings"
)

const largestPackage = 600 << 20

// appPackage is the .wgt the user picked, without its old signatures.
type appPackage struct {
	Name     string `json:"name"`
	Version  string `json:"version"`
	Icon     string `json:"icon"` // data URL
	Requires string `json:"requires"`
	id       string
	files    map[string][]byte
}

var (
	oldSignature = regexp.MustCompile(`(?i)^(author-signature|signature\d*)\.xml$`)
	packageShape = regexp.MustCompile(`^[A-Za-z0-9]{1,50}$`)
)

func readPackage(data []byte) (*appPackage, error) {
	all, err := unzip(data)
	if err != nil {
		return nil, fmt.Errorf("This file is not a complete .wgt package (%w).", err)
	}
	if all["config.xml"] == nil {
		if all["tizen-manifest.xml"] != nil {
			return nil, errors.New("This is a .tpk package. Only .wgt packages can be installed here.")
		}
		return nil, errors.New("This is not a .wgt package: config.xml is missing.")
	}
	var config struct {
		Version string   `xml:"version,attr"`
		Names   []string `xml:"name"`
		Icons   []struct {
			Src string `xml:"src,attr"`
		} `xml:"icon"`
		App struct {
			ID       string `xml:"id,attr"`
			Package  string `xml:"package,attr"`
			Requires string `xml:"required_version,attr"`
		} `xml:"http://tizen.org/ns/widgets application"`
	}
	if err = xml.Unmarshal(bytes.TrimPrefix(all["config.xml"], []byte("\xef\xbb\xbf")), &config); err != nil {
		return nil, errors.New("The config.xml in this package cannot be read.")
	}
	p := &appPackage{Version: config.Version, Requires: config.App.Requires, id: config.App.Package, files: map[string][]byte{}}
	if p.id == "" {
		p.id, _, _ = strings.Cut(config.App.ID, ".")
	}
	// The ID becomes part of a command on the TV.
	if !packageShape.MatchString(p.id) {
		return nil, errors.New("This package has no valid Tizen app ID, so a TV cannot install it.")
	}
	p.Name = p.id
	if len(config.Names) > 0 && strings.TrimSpace(config.Names[0]) != "" {
		p.Name = strings.TrimSpace(config.Names[0])
	}
	for name, content := range all {
		if !oldSignature.MatchString(name) {
			p.files[name] = content
		}
	}
	if len(config.Icons) > 0 {
		icon := all[config.Icons[0].Src]
		if kind := http.DetectContentType(icon); strings.HasPrefix(kind, "image/") && len(icon) < 2<<20 {
			p.Icon = "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(icon)
		}
	}
	return p, nil
}

func (s *server) installApp(report func(int, string)) (string, error) {
	s.Lock()
	p, tv := s.app, s.tv
	s.Unlock()
	if p == nil {
		return "", errors.New("Choose a .wgt file first.")
	}
	cert := loadCertificate(tv.DUID)
	if cert == nil {
		return "", errors.New("There is no valid certificate for this TV. Sign in to Samsung to make one.")
	}
	if tv.Tizen != "" && newer(p.Requires, tv.Tizen) {
		return "", fmt.Errorf("%s needs Tizen %s. This TV has Tizen %s.", p.Name, p.Requires, tv.Tizen)
	}
	c, _, err := s.dial(tv.IP)
	if err != nil {
		return "", fmt.Errorf("The TV is not reachable any more: %w", err)
	}
	defer c.Close()
	// Signing adds files, so it gets a copy. The package stays ready for the next TV.
	if output, err := c.deliver(p.id, maps.Clone(p.files), cert, report); err != nil {
		return output, err
	}
	return strings.TrimSpace(p.Name+" "+p.Version) + " is on the TV.", nil
}

// deliver signs an app, sends it and waits for the TV's answer.
func (c *sdbConn) deliver(id string, app map[string][]byte, cert *certificate, report func(int, string)) (string, error) {
	report(10, "Signing")
	wgt, err := buildPackage(app, cert.Author, cert.Distributor)
	if err != nil {
		return "", err
	}
	// Older TVs want the list of allowed devices next to the package. Newer ones ignore it.
	if len(cert.Profile) > 0 {
		c.push(c.uploadFolder()+"/device-profile.xml", cert.Profile, nil)
	}
	done, output, err := c.install(id, wgt, func(percent int, text string) { report(10+percent*85/100, text) })
	output = strings.TrimSpace(output)
	if err == nil && !done {
		err = errors.New("The TV gave no clear answer. Look for the app in the TV's app list. The answer is shown below.")
	}
	return output, err
}
