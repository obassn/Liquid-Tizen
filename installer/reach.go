package main

// Reaching a TV. A normal TV lets in the one computer that is set as Host PC IP. A TV with Vetro has
// 127.0.0.1 there, so it only talks to itself, and Vetro passes connections on through its own port.

import (
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

const vetroPort = 26201

var (
	tvPorts        = []int{26101, vetroPort}
	dashboardPorts = []int{8099, 9000}
)

// splitAddress accepts "192.168.1.50" and "192.168.1.50:26201".
func splitAddress(text string) (ip string, port int, err error) {
	ip = text
	if host, number, e := net.SplitHostPort(text); e == nil {
		ip = host
		if port, e = strconv.Atoi(number); e != nil || port < 1 || port > 65535 {
			return "", 0, errors.New("The port after the address is not valid.")
		}
	}
	if net.ParseIP(ip) == nil {
		return "", 0, errors.New("Enter the IP address of the TV, for example 192.168.1.50.")
	}
	return ip, port, nil
}

func rooted(info tvInfo) bool { return strings.HasPrefix(info.DevIP, "127.") }

// dial tries every way into the TV and remembers the one that worked.
func (s *server) dial(address string) (*sdbConn, int, error) {
	ip, port, err := splitAddress(address)
	if err != nil {
		return nil, 0, err
	}
	s.Lock()
	last := s.ports[ip]
	s.Unlock()
	var first error
	tried := []int{}
	for _, p := range append([]int{port, last}, tvPorts...) {
		if p == 0 || slices.Contains(tried, p) {
			continue
		}
		tried = append(tried, p)
		c, err := dialTV(net.JoinHostPort(ip, strconv.Itoa(p)))
		if err == nil {
			s.Lock()
			if s.ports == nil {
				s.ports = map[string]int{}
			}
			s.ports[ip] = p
			s.Unlock()
			return c, p, nil
		}
		if first == nil || !strings.Contains(err.Error(), "refused") {
			first = err
		}
	}
	return nil, 0, first
}

// dashboard finds the page of Vetro on the TV.
func dashboard(ip string) string {
	for _, port := range dashboardPorts {
		page := fmt.Sprintf("http://%s:%d/", ip, port)
		resp, err := (&http.Client{Timeout: 3 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}).Get(page)
		if err != nil {
			continue
		}
		text, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<18))
		resp.Body.Close()
		if strings.Contains(strings.ToLower(string(text)), "vetro") {
			return page
		}
	}
	return ""
}

// whyNot explains in plain words why no connection was possible, and what to do.
func whyNot(address string) error {
	ip, _, err := splitAddress(address)
	if err != nil {
		return err
	}
	info, err := askTV(ip, 4*time.Second)
	return connectionHelp(ip, info, err, dashboard)
}

// Use existing results from the probe. Retrying a failed dashboard or TV
// request here doubles the wait on TVs with blocked or timed-out ports.
func connectionHelp(ip string, info tvInfo, err error, findDashboard func(string) string) error {
	switch {
	case err != nil:
		return errors.New("No TV answers at this address. Is it switched on and in the same network?")
	case rooted(info):
		page := findDashboard(ip)
		if page == "" {
			page = "http://" + ip + ":8099/"
		}
		return fmt.Errorf("This TV has 127.0.0.1 as Host PC IP, as Vetro needs it. Leave it like that. Open Vetro's dashboard at %s, go to Quick settings, General, Essential settings, turn on \"Allow SDB from the local network\" and try again.", page)
	case !info.DevMode:
		return errors.New("The TV was found, but Developer Mode is off. Turn it on, then try again.")
	}
	return fmt.Errorf("The TV was found, but it does not let this computer in. Set its Host PC IP to %s, hold the power button on the remote until the TV restarts, then try again.", strings.Join(localAddresses(), " or "))
}

func (s *server) connect(address string) (any, error) {
	ip, _, err := splitAddress(address)
	if err != nil {
		return nil, err
	}
	info, infoErr := askTV(ip, 4*time.Second)
	c, port, err := s.dial(address)
	if err != nil {
		return nil, connectionHelp(ip, info, infoErr, dashboard)
	}
	defer c.Close()
	if info.DUID, err = c.duid(); err != nil {
		return nil, err
	}
	caps := c.capability()
	info.IP, info.Port, info.Tizen, info.HasProof = ip, port, caps["platform_version"], true
	info.Compatibility = detectCompatibility(info.Tizen, caps)
	var major, minor int
	if fmt.Sscanf(info.Tizen, "%d.%d", &major, &minor); info.Tizen != "" && (major < 5 || (major == 5 && minor < 5)) {
		return nil, fmt.Errorf("This TV runs Tizen %s. The launcher needs Tizen 5.5 or later.", info.Tizen)
	}
	if info.Name == "" {
		info.Name = caps["device_name"]
	}
	if cert := loadCertificate(info.DUID); cert != nil {
		info.Expires = cert.Expires.Format("2006-01-02")
	}
	s.Lock()
	s.tv = info
	s.pick.IP = address
	writeJSON("choices.json", s.pick)
	s.Unlock()
	s.adopt(info)
	return info, nil
}

type tvState struct {
	Compatibility *tvCompatibility `json:"compatibility,omitempty"`
	Tizen         string           `json:"tizen"`
	On            bool             `json:"on"`
	Rooted        bool             `json:"rooted"` // Host PC IP is 127.0.0.1
	HostIP        string           `json:"hostIP"`
	Dashboard     string           `json:"dashboard"` // Vetro's page, when it runs
	Port          int              `json:"port"`      // 0 when this setup is not let in
	Version       string           `json:"version"`   // what the TV itself says, often empty
	Help          string           `json:"help"`
}

// probe looks at every TV in the list, without changing anything on them.
func (s *server) probe() map[string]tvState {
	s.Lock()
	list := slices.Clone(s.tvs)
	s.Unlock()
	out := map[string]tvState{}
	var lock sync.Mutex
	var group sync.WaitGroup
	for _, t := range list {
		group.Add(1)
		go func() {
			defer group.Done()
			// Status and dashboard are independent of the authenticated SDB
			// connection. Keep slow HTTP timeouts off its critical path.
			var status sync.WaitGroup
			var info tvInfo
			var infoErr error
			var page string
			status.Add(2)
			go func() {
				defer status.Done()
				info, infoErr = askTV(t.IP, 3*time.Second)
			}()
			go func() {
				defer status.Done()
				page = dashboard(t.IP)
			}()
			var state tvState
			address := t.IP
			if t.Port != 0 {
				address = net.JoinHostPort(t.IP, strconv.Itoa(t.Port))
			}
			if c, port, err := s.dial(address); err == nil {
				// Another TV may have this address by now.
				if duid, err := c.duid(); err == nil && tvID(duid) == t.ID {
					state.Port = port
					caps := c.capability()
					state.Tizen = caps["platform_version"]
					if state.Tizen == "" {
						state.Tizen = t.Tizen
					}
					state.Compatibility = detectCompatibility(state.Tizen, caps)
					state.Compatibility.Signing = "Certificate needed"
					if cert := loadCertificate(duid); cert != nil {
						state.Compatibility.Signing = "Valid until " + cert.Expires.Format("2006-01-02")
					}
				}
				c.Close()
			}
			if state.Port != 0 {
				if on, version := askApp(t.IP); on {
					state.Version = version
				}
			}
			status.Wait()
			state.On = infoErr == nil || state.Port != 0
			state.HostIP, state.Rooted, state.Dashboard = info.DevIP, rooted(info), page
			if state.On && state.Port == 0 {
				state.Help = connectionHelp(t.IP, info, nil, func(string) string { return page }).Error()
			}
			lock.Lock()
			out[t.ID] = state
			lock.Unlock()
		}()
	}
	group.Wait()
	s.Lock()
	defer s.Unlock()
	changed := false
	for i, t := range s.tvs {
		state := out[t.ID]
		if state.Tizen != "" && state.Tizen != t.Tizen {
			s.tvs[i].Tizen, changed = state.Tizen, true
		}
		if state.Version != "" && state.Version != t.Version {
			s.tvs[i].Version, changed = state.Version, true
		}
		if state.Port != 0 && state.Port != t.Port {
			s.tvs[i].Port, changed = state.Port, true
		}
	}
	if changed {
		writeJSON("tvs.json", s.tvs)
	}
	return out
}
