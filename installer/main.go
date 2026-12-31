// Clean Home Setup: a small local web page that prepares the launcher and installs it on a Samsung TV.
package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"image/png"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// Set by build.sh. Repo is "owner/name" on GitHub. Version is this setup program's own version;
// AppVersion is the TV app it carries. They are separate: the setup updates itself from its own
// releases, and installs or updates the app on the TV on the app's own version.
var (
	Version    = "dev"
	AppVersion = "dev"
	Repo       = ""
)

//go:embed all:bundle ui icons/*.png
var files embed.FS

type feed struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Group string `json:"group"`
	Lang  string `json:"lang"`
	URL   string `json:"url"`
}

// choices is everything the user picks. It is kept, so the next start continues where they left.
type choices struct {
	LauncherMode string    `json:"launcherMode,omitempty"`
	Pictures     []picture `json:"pictures,omitempty"`
	Accepted     bool      `json:"accepted"`
	IP           string    `json:"ip"`
	Name         string    `json:"name"`
	Icon         string    `json:"icon"`     // name of an included icon, or "own"
	IconData     string    `json:"iconData"` // PNG as a data URL when Icon is "own"
	Language     string    `json:"language"`
	City         string    `json:"city"`
	Region       string    `json:"region"`
	Lat          *float64  `json:"lat"`
	Lon          *float64  `json:"lon"`
	Fahrenheit   bool      `json:"f"`
	Country      string    `json:"country"`
	WeatherModel string    `json:"weatherModel"`
	NewsIDs      []string  `json:"newsIds"`
	NewsCustom   []feed    `json:"newsCustom"`
	SpotifyID    string    `json:"spotifyId"`
	Bridge       bool      `json:"bridge"`
	Provider     string    `json:"provider,omitempty"`
	CloudType    string    `json:"cloudType,omitempty"`
	CloudRef     string    `json:"cloudRef,omitempty"`
	HARef        string    `json:"haRef,omitempty"`
	HAOrigin     string    `json:"haOrigin,omitempty"`
	SmartToken   string    `json:"smartToken"` // SmartThings Personal Access Token, for direct control with no bridge
}

type secrets struct {
	SpotifyClient  string `json:"spotifyClient,omitempty"`
	SpotifyRefresh string `json:"spotifyRefresh,omitempty"`
	BridgeKey      string `json:"bridgeKey,omitempty"`
}

type job struct {
	Kind    string `json:"kind"`
	Running bool   `json:"running"`
	Percent int    `json:"percent"`
	Text    string `json:"text"`
	Error   string `json:"error"`
	Log     string `json:"log"`
}

type tvInfo struct {
	PhotoInbox    *photoInbox      `json:"-"`
	Compatibility *tvCompatibility `json:"compatibility,omitempty"`
	DeviceKey     string           `json:"-"`
	IP            string           `json:"ip"`
	Name          string           `json:"name"`
	Model         string           `json:"model"`
	DevMode       bool             `json:"devMode"`
	DevIP         string           `json:"devIP"`
	Port          int              `json:"port"`
	DUID          string           `json:"-"`
	Tizen         string           `json:"tizen"`
	Expires       string           `json:"expires"` // certificate for this TV
	HasProof      bool             `json:"ready"`
}

type server struct {
	phoneMu        sync.Mutex
	phoneListeners map[string]*photoDashboard
	photoMu        sync.Mutex
	transfer       *photoTransfer
	controlMu      sync.Mutex
	listening      bool
	stopListening  func()
	sync.Mutex
	pick          choices
	keep          secrets
	tv            tvInfo
	job           job
	token         string
	lastUse       time.Time
	stop          func() // running Samsung sign-in
	cancelSpotify func()
	tvs           []installed
	app           *appPackage    // the .wgt picked under "Install another app"
	ports         map[string]int // the port that answered last, by address
}

func dataFolder() string {
	if own := os.Getenv("CLEANHOME_DATA"); own != "" {
		return own
	}
	base, err := os.UserConfigDir()
	if err != nil {
		base = "."
	}
	return filepath.Join(base, "CleanHomeSetup")
}

func readJSON(name string, into any) {
	if data, err := os.ReadFile(filepath.Join(dataFolder(), name)); err == nil {
		json.Unmarshal(data, into)
	}
}

func writeJSON(name string, value any) error {
	data, err := json.MarshalIndent(value, "", " ")
	if err == nil {
		if err = os.MkdirAll(dataFolder(), 0o700); err == nil {
			err = os.WriteFile(filepath.Join(dataFolder(), name), data, 0o600)
		}
	}
	return err
}

func randomText(n int) string { b := make([]byte, n); rand.Read(b); return hex.EncodeToString(b) }

func main() {
	s := &server{token: randomText(16), lastUse: time.Now(), pick: choices{Name: "Clean Home", Icon: "home", Country: "US",
		NewsIDs: []string{"bbc-world", "guardian-world", "aljazeera", "dw"}}}
	readJSON("choices.json", &s.pick)
	readJSON("secrets.json", &s.keep)
	readJSON("tvs.json", &s.tvs)
	s.refreshPhoneListeners()
	if os.Getenv("CLEANHOME_PORT") == "" {
		if err := desktop(s); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	port := os.Getenv("CLEANHOME_PORT")
	if port == "" {
		port = "0"
	}
	listener, err := net.Listen("tcp", "127.0.0.1:"+port)
	if err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	address := "http://" + listener.Addr().String() + "/#" + s.token

	fmt.Println("Clean Home Setup is open in your browser. If not, open this address:")
	fmt.Println(address)
	go func() {
		// Closing the window ends the program after a while.
		for range time.Tick(20 * time.Second) {
			s.Lock()
			idle := !s.job.Running && time.Since(s.lastUse) > 5*time.Minute
			s.Unlock()
			if idle {
				os.Exit(0)
			}
		}
	}()
	host := listener.Addr().String()
	http.Serve(listener, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host {
			http.Error(w, "", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			if r.Header.Get("X-Setup") != s.token {
				http.Error(w, "", http.StatusForbidden)
				return
			}
			s.api(w, r)
			return
		}
		name := "ui" + r.URL.Path
		if r.URL.Path == "/" {
			name = "ui/index.html"
		} else if strings.HasPrefix(r.URL.Path, "/icons/") {
			name = strings.TrimPrefix(r.URL.Path, "/")
		}
		http.ServeFileFS(w, r, files, name)
	}))
}

func (s *server) api(w http.ResponseWriter, r *http.Request) {
	s.Lock()
	s.lastUse = time.Now()
	s.Unlock()
	var in struct {
		Cloud   cloudInput     `json:"cloud"`
		Control controlRequest `json:"control"`
		IP      string         `json:"ip"`
		ID      string         `json:"id"`
		Query   string         `json:"q"`
		Lang    string         `json:"lang"`
		Pick    choices        `json:"pick"`
		Feeds   []feed         `json:"feeds"`
		Client  string         `json:"client"`
		Apps    []string       `json:"apps"`
	}
	if r.Method == "POST" && r.URL.Path != "/api/package" && r.URL.Path != "/api/background" && r.URL.Path != "/api/photo-transfer" {
		json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(&in)
	}
	var out any = map[string]bool{"ok": true}
	var err error
	switch strings.TrimPrefix(r.URL.Path, "/api/") {
	case "photo-transfer":
		out, err = s.manageTransfer(r)
	case "background":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		out, err = savePhoto(r.Body)
	case "launcher-mode":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		err = s.saveLauncherMode(in.ID, in.Query)
	case "state":
		out, err = s.state()
	case "save":
		s.Lock()
		s.pick = in.Pick
		s.Unlock()
		err = writeJSON("choices.json", in.Pick)
	case "scan":
		out = scanTVs()
	case "connect":
		out, err = s.connect(strings.TrimSpace(in.IP))
	case "places":
		out, err = findPlaces(in.Query, in.Lang)
	case "feeds":
		out = checkFeeds(in.Feeds)
	case "job":
		s.Lock()
		out = s.job
		s.Unlock()
	case "samsung":
		err = s.startSamsung()
	case "cloud-login":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		out, err = connectCloud(in.Cloud)
	case "home-assistant":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
		defer cancel()
		out, err = connectHA(ctx, in.Query, openBrowser, &http.Client{Timeout: 15 * time.Second})
	case "spotify":
		err = s.startSpotify(strings.TrimSpace(in.Client), openBrowser, 10*time.Minute)
	case "spotify-cancel":
		s.Lock()
		if r.Method == "POST" && s.cancelSpotify != nil {
			s.cancelSpotify()
		}
		s.Unlock()
	case "bridge":
		out, err = s.prepareBridge()
	case "install":
		err = s.start("install", s.install)
	case "package":
		var data []byte
		if data, err = io.ReadAll(http.MaxBytesReader(w, r.Body, largestPackage)); err != nil {
			err = errors.New("The file could not be read. It may be larger than 600 MB.")
			break
		}
		var app *appPackage
		if app, err = readPackage(data); err == nil {
			s.Lock()
			s.app = app
			s.Unlock()
			out = app
		}
	case "install-app":
		err = s.start("install", s.installApp)
	case "stop-listening":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		s.Lock()
		if s.stopListening != nil {
			s.stopListening()
		}
		s.Unlock()
	case "controls":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		out, err = s.controls(r.Context(), in.ID, in.Control)
	case "panel":
		var d dashboardClient
		if d, err = s.panel(in.ID); err == nil {
			if in.Query == "cleanup" {
				out, err = d.cleanupInfo()
			} else {
				out, err = d.inspect()
			}
		}
	case "panel-action":
		if r.Method != "POST" {
			http.Error(w, "POST required", 405)
			return
		}
		err = s.start("panel", func(report func(int, string)) (string, error) {
			report(10, "Verifying the TV")
			d, e := s.panel(in.ID)
			if e != nil {
				return "", e
			}
			report(35, "Waiting for the TV")
			return d.change(in.Query, in.Client)
		})
	case "vetro-pair":
		var pid string
		var exp int
		if pid, exp, err = s.vetroPair(in.ID, "Clean Home Setup"); err == nil {
			out = map[string]any{"id": pid, "expiresIn": exp}
		}
	case "vetro-confirm":
		if err = s.vetroConfirm(in.ID, in.Client, in.Query); err == nil {
			out = map[string]any{"ok": true}
		}
	case "applist":
		out, err = s.appList(in.IP)
	case "debloat":
		apps := in.Apps
		err = s.start("debloat", func(report func(int, string)) (string, error) {
			return s.debloat(in.IP, apps, report)
		})
	case "launch":
		out, err = s.launchApp(in.IP)
	case "get-setup":
		err = s.start("download", downloadSetup)
	case "updates":
		out = checkUpdates()
	case "update":
		err = s.update(in.ID)
	case "forget":
		s.forget(in.ID)
		s.refreshPhoneListeners()
	case "probe":
		out = s.probe()
	case "link":
		if strings.HasPrefix(in.Query, "https://") || localPage.MatchString(in.Query) {
			err = openBrowser(in.Query)
		}
	case "quit":
		go func() { time.Sleep(300 * time.Millisecond); os.Exit(0) }()
	default:
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		out = map[string]string{"error": err.Error()}
	}
	json.NewEncoder(w).Encode(out)
}

func (s *server) state() (any, error) {
	var sources, options json.RawMessage
	a, err := files.ReadFile("bundle/news-sources.json")
	if err != nil {
		return nil, err
	}
	b, err := files.ReadFile("bundle/options.json")
	if err != nil {
		return nil, err
	}
	sources, options = a, b
	icons := []string{}
	list, _ := files.ReadDir("icons")
	for _, f := range list {
		icons = append(icons, strings.TrimSuffix(f.Name(), ".png"))
	}
	s.Lock()
	defer s.Unlock()
	publicTVs := append([]installed{}, s.tvs...)
	for i := range publicTVs {
		publicTVs[i].Compatibility = detectCompatibility(publicTVs[i].Tizen, nil)
		publicTVs[i].VetroToken = ""
		publicTVs[i].DeviceKey = ""
		publicTVs[i].PhotoInbox = nil
	}
	return map[string]any{"pick": s.pick, "sources": sources, "options": options, "icons": icons, "computer": localAddresses(),
		"spotify": s.keep.SpotifyRefresh != "", "spotifyClient": s.keep.SpotifyClient, "spotifyRedirect": spotifyRedirect, "version": Version, "appVersion": AppVersion, "repo": Repo, "tvs": publicTVs}, nil
}

// ---- finding the TV

func localAddresses() []string {
	out := []string{}
	faces, _ := net.Interfaces()
	for _, f := range faces {
		if f.Flags&net.FlagUp == 0 || f.Flags&net.FlagLoopback != 0 {
			continue
		}
		list, _ := f.Addrs()
		for _, a := range list {
			if n, ok := a.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
				out = append(out, n.IP.String())
			}
		}
	}
	// The virtual networks of WSL, Docker and similar usually start with 172.
	sort.SliceStable(out, func(i, j int) bool { return !strings.HasPrefix(out[i], "172.") && strings.HasPrefix(out[j], "172.") })
	return out
}

// Pages the setup may open besides websites: the dashboard of Vetro on a TV at home.
var localPage = regexp.MustCompile(`^http://\d+\.\d+\.\d+\.\d+:\d+/?$`)

var tvWeb = "http://%s:8001/api/v2/"

func askTV(ip string, wait time.Duration) (tvInfo, error) {
	info := tvInfo{IP: ip}
	resp, err := (&http.Client{Timeout: wait, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}).Get(fmt.Sprintf(tvWeb, ip))
	if err != nil {
		return info, err
	}
	defer resp.Body.Close()
	var answer struct {
		Device struct {
			DeviceID      string `json:"id"`
			Name          string `json:"name"`
			ModelName     string `json:"modelName"`
			Type          string `json:"type"`
			DeveloperMode string `json:"developerMode"`
			DeveloperIP   string `json:"developerIP"`
		} `json:"device"`
	}
	if err = json.NewDecoder(io.LimitReader(resp.Body, 1<<18)).Decode(&answer); err != nil {
		return info, err
	}
	d := answer.Device
	if len(d.DeviceID) >= 12 {
		info.DeviceKey = tvID(d.DeviceID)
	}
	info.Name, info.Model, info.DevMode, info.DevIP = html.UnescapeString(d.Name), d.ModelName, d.DeveloperMode == "1", d.DeveloperIP
	if info.Model == "" || strings.HasPrefix(info.Model, "HW-") {
		return info, errors.New("not a TV")
	}
	return info, nil
}

func scanTVs() []tvInfo {
	found, seen := []tvInfo{}, map[string]bool{}
	var lock sync.Mutex
	var group sync.WaitGroup
	for _, own := range localAddresses() {
		net24 := own[:strings.LastIndex(own, ".")+1]
		if seen[net24] || len(seen) > 2 {
			continue
		}
		seen[net24] = true
		for i := 1; i < 255; i++ {
			group.Add(1)
			go func(ip string) {
				defer group.Done()
				if tv, err := askTV(ip, 2500*time.Millisecond); err == nil {
					lock.Lock()
					found = append(found, tv)
					lock.Unlock()
				}
			}(fmt.Sprint(net24, i))
		}
	}
	group.Wait()
	return found
}

// ---- places and feeds

func getURL(address string, wait time.Duration) ([]byte, error) {
	req, err := http.NewRequest("GET", address, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (CleanHomeSetup)")
	resp, err := (&http.Client{Timeout: wait}).Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("answer %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 40<<20))
}

func findPlaces(query, lang string) (any, error) {
	if lang == "" {
		lang = "en"
	}
	data, err := getURL("https://geocoding-api.open-meteo.com/v1/search?count=8&language="+url.QueryEscape(lang)+"&name="+url.QueryEscape(query), 9*time.Second)
	if err != nil {
		return nil, errors.New("The place search is not reachable. Check the internet connection.")
	}
	var answer struct {
		Results []struct {
			Name        string  `json:"name"`
			Admin1      string  `json:"admin1"`
			Country     string  `json:"country"`
			CountryCode string  `json:"country_code"`
			Latitude    float64 `json:"latitude"`
			Longitude   float64 `json:"longitude"`
		} `json:"results"`
	}
	err = json.Unmarshal(data, &answer)
	return answer.Results, err
}

var feedStart = regexp.MustCompile(`(?i)<(rss|rdf:RDF|feed)\b`)
var feedDate = regexp.MustCompile(`(?is)<(?:pubDate|dc:date|published|updated)[^>]*>\s*(?:<!\[CDATA\[)?\s*([^<\]]+)`)

// checkFeeds reports "ok", "old" (nothing in the last two days) or "bad" for each address.
func checkFeeds(list []feed) map[string]string {
	out := map[string]string{}
	var lock sync.Mutex
	var group sync.WaitGroup
	gate := make(chan bool, 12)
	for _, f := range list {
		group.Add(1)
		go func() {
			defer group.Done()
			gate <- true
			defer func() { <-gate }()
			state := "bad"
			if u, err := url.Parse(f.URL); err == nil && u.Scheme == "https" {
				if data, err := getURL(f.URL, 12*time.Second); err == nil && feedStart.Match(data) {
					state = "old"
					for _, m := range feedDate.FindAllSubmatch(data, 60) {
						if when, ok := parseDate(strings.TrimSpace(string(m[1]))); ok && time.Since(when) < 48*time.Hour {
							state = "ok"
							break
						}
					}
				}
			}
			lock.Lock()
			out[f.ID] = state
			lock.Unlock()
		}()
	}
	group.Wait()
	return out
}

func parseDate(text string) (time.Time, bool) {
	for _, layout := range []string{time.RFC1123Z, time.RFC1123, "Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST", time.RFC3339, "2006-01-02T15:04:05"} {
		if t, err := time.Parse(layout, text); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}

// ---- jobs

func (s *server) start(kind string, work func(report func(int, string)) (string, error)) error {
	s.Lock()
	defer s.Unlock()
	if s.job.Running || s.listening {
		return errors.New("Something is still running. Please wait.")
	}
	s.job = job{Kind: kind, Running: true}
	go func() {
		log, err := work(func(percent int, text string) {
			s.Lock()
			s.job.Percent, s.job.Text = percent, text
			s.Unlock()
		})
		s.Lock()
		defer s.Unlock()
		s.job.Running, s.job.Log = false, log
		if err != nil {
			s.job.Error = err.Error()
		} else {
			s.job.Percent = 100
		}
	}()
	return nil
}

func (s *server) startSamsung() error {
	s.Lock()
	tv, running := s.tv, s.job.Running
	if s.stop != nil {
		s.stop()
		s.stop = nil
	}
	s.Unlock()
	if tv.DUID == "" {
		return errors.New("Connect to the TV first.")
	}
	if running {
		return errors.New("Something is still running. Please wait.")
	}
	stop, err := waitForSamsung(func(session samsungSession, err error) {
		s.start("samsung", func(report func(int, string)) (string, error) {
			if err != nil {
				return "", err
			}
			step := 10
			cert, err := requestCertificate(session, "CleanHome", tv.DUID, loadAuthor(), func(text string) { step += 25; report(step, text) })
			if err != nil {
				return "", err
			}
			if err = saveCertificate(tv.DUID, cert); err != nil {
				return "", err
			}
			s.Lock()
			s.tv.Expires = cert.Expires.Format("2006-01-02")
			s.Unlock()
			return "Valid until " + cert.Expires.Format("2 January 2006"), nil
		})
	})
	if err != nil {
		return err
	}
	s.Lock()
	s.stop, s.job = stop, job{Kind: "samsung-wait"}
	s.Unlock()
	openBrowser(samsungLogin)
	return nil
}

// ---- building and installing

// appKind chooses between the two builds of the app. TVs up to Tizen 7 have an older browser inside.
func appKind(tizen string) string {
	major := 0
	fmt.Sscanf(tizen, "%d", &major)
	if major >= 8 {
		return "app-new"
	}
	return "app-old"
}

func widgetVersion(data []byte) string {
	var widget struct {
		XMLName xml.Name `xml:"widget"`
		Version string   `xml:"version,attr"`
	}
	if xml.Unmarshal(data, &widget) != nil || !regexp.MustCompile(`^[0-9]+[.][0-9]+[.][0-9]+$`).MatchString(widget.Version) {
		return ""
	}
	return widget.Version
}

// appFiles returns the launcher: the newest release from GitHub, or the copy inside this program.
func appFiles(kind string, report func(int, string)) (map[string][]byte, string, error) {
	out := map[string][]byte{}
	if Repo != "" && Version != "dev" {
		report(4, "Looking for the newest version")
		if r, err := latestRelease(); err == nil && !newer(Version, r.Tag) {
			for _, a := range r.Assets {
				if a.Name != kind+".zip" || !strings.HasPrefix(a.URL, "https://github.com/"+Repo+"/") {
					continue
				}
				report(6, "Downloading "+r.Tag)
				archive, err := getURL(a.URL, time.Minute)
				sum := sha256.Sum256(archive)
				if err != nil || a.Digest != "sha256:"+hex.EncodeToString(sum[:]) {
					break
				}
				if got, err := unzip(archive); err == nil && got["config.xml"] != nil && got["index.html"] != nil {
					if version := widgetVersion(got["config.xml"]); version != "" && !newer(AppVersion, version) {
						return got, version, nil
					}
				}
			}
		}
	}
	err := fs.WalkDir(files, "bundle/"+kind, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := files.ReadFile(path)
		out[strings.TrimPrefix(path, "bundle/"+kind+"/")] = data
		return err
	})
	return out, widgetVersion(out["config.xml"]), err
}

func newer(tag, own string) bool {
	number := func(text string) (n [3]int) {
		fmt.Sscanf(strings.TrimPrefix(text, "v"), "%d.%d.%d", &n[0], &n[1], &n[2])
		return
	}
	a, b := number(tag), number(own)
	for i := range a {
		if a[i] != b[i] {
			return a[i] > b[i]
		}
	}
	return false
}

func unzip(data []byte) (map[string][]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	out, total := map[string][]byte{}, uint64(0)
	for _, f := range z.File {
		if f.FileInfo().IsDir() {
			continue
		}
		if total += f.UncompressedSize64; !fs.ValidPath(f.Name) || f.UncompressedSize64 > 2*largestPackage || total > 2*largestPackage {
			return nil, errors.New("unexpected content")
		}
		r, err := f.Open()
		if err != nil {
			return nil, err
		}
		out[f.Name], err = io.ReadAll(io.LimitReader(r, int64(f.UncompressedSize64)+1))
		r.Close()
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

var (
	nameTag  = regexp.MustCompile(`<name>[^<]*</name>`)
	appIDTag = regexp.MustCompile(`<tizen:application id="([A-Za-z0-9]{10}\.[A-Za-z0-9]+)"`)
)

// personalise writes the user's choices into the app and returns its Tizen ID.
func personalise(app map[string][]byte, p choices, k secrets, inbox *photoInbox) (string, error) {
	config := map[string]any{"name": p.Name, "country": p.Country, "f": p.Fahrenheit, "weatherModel": p.WeatherModel,
		"newsIds": p.NewsIDs, "newsCustom": p.NewsCustom, "city": p.City, "region": p.Region}
	if p.Lat != nil && p.Lon != nil {
		config["lat"], config["lon"] = *p.Lat, *p.Lon
	}
	if p.Language != "" {
		config["language"] = p.Language
		config["market"] = p.Language + "-" + p.Country
	}
	if p.SpotifyID != "" && k.SpotifyClient == p.SpotifyID && k.SpotifyRefresh != "" {
		config["spotifyClientId"], config["spotifyRefreshToken"] = k.SpotifyClient, k.SpotifyRefresh
	}
	if err := addPictures(app, config, p.Pictures); err != nil {
		return "", err
	}
	if p.Provider == "samsung" || p.Provider == "nest" {
		connection, e := cloudConfig(p.Provider, p.CloudRef)
		if e != nil {
			return "", e
		}
		config["smartthings"] = connection
	} else if p.Provider == "ha" {
		connection, e := haConfig(p.HARef)
		if e != nil {
			return "", e
		}
		if connection["origin"] != p.HAOrigin {
			return "", errors.New("Sign in again after changing the Home Assistant address.")
		}
		config["smartthings"] = connection
	} else if (p.Provider == "" || p.Provider == "st") && p.SmartToken != "" {
		config["smartthings"] = map[string]string{"token": strings.TrimSpace(p.SmartToken)}
	}
	// The TV takes these choices over its own settings only when the stamp is new. An update with the
	// same choices keeps the stamp, so changes made on the TV stay.
	data, err := json.Marshal(config)
	if err == nil {
		sum := sha256.Sum256(data)
		config["stamp"] = hex.EncodeToString(sum[:6])
		// Pairing rotates on every installation. It is not a user preference
		// and must never cause the launcher to reset local settings.
		if inbox != nil {
			config["photoInbox"] = inbox
		}
		data, err = json.Marshal(config)
	}
	if err != nil {
		return "", err
	}
	app["config.js"] = append(append([]byte("window.TV_CONFIG="), data...), ";\n"...)

	icon := []byte(nil)
	if p.Icon == "own" {
		_, encoded, _ := strings.Cut(p.IconData, "base64,")
		icon, err = base64.StdEncoding.DecodeString(encoded)
		if err == nil {
			_, err = png.DecodeConfig(bytes.NewReader(icon))
		}
	} else {
		icon, err = files.ReadFile("icons/" + filepath.Base(p.Icon) + ".png")
	}
	if err != nil {
		return "", errors.New("The app icon could not be read. Choose another one.")
	}
	app["icon.png"] = icon
	id := appIDTag.FindSubmatch(app["config.xml"])
	if id == nil {
		return "", errors.New("The app files are damaged. Download the setup again.")
	}
	app["config.xml"] = nameTag.ReplaceAllLiteral(app["config.xml"], []byte("<name>"+html.EscapeString(p.Name)+"</name>"))
	return string(id[1]), nil
}

func (s *server) install(report func(int, string)) (string, error) {
	s.Lock()
	p, tv := s.pick, s.tv
	s.Unlock()
	return s.installOn(tv, p, report)
}

func (s *server) installOn(tv tvInfo, p choices, report func(int, string)) (string, error) {
	s.Lock()
	k := s.keep
	s.Unlock()
	if strings.TrimSpace(p.Name) == "" {
		return "", errors.New("Give the app a name first.")
	}
	cert := loadCertificate(tv.DUID)
	if cert == nil {
		return "", errors.New("There is no valid certificate for this TV. It lasts one year. Make a new one in the Certificate step.")
	}
	build, err := launcherBuild(tv.Tizen, p.LauncherMode)
	if err != nil {
		return "", err
	}
	app, version, err := appFiles(build, report)
	if err != nil {
		return "", err
	}
	report(8, "Adding your choices")
	c, _, err := s.dial(tv.IP)
	if err != nil {
		return "", fmt.Errorf("The TV is not reachable any more: %w", err)
	}
	defer c.Close()
	own, _, _ := net.SplitHostPort(c.conn.LocalAddr().String())
	tv.PhotoInbox = newPhotoInbox(own)
	id, err := personalise(app, p, k, tv.PhotoInbox)
	if err != nil {
		return "", err
	}
	if output, err := c.deliver(id, app, cert, report); err != nil {
		return output, err
	}
	s.Lock()
	s.remember(tv, version, p)
	s.Unlock()
	s.refreshPhoneListeners()
	report(98, "Opening the app")
	c.shell("0 was_execute "+id, 10*time.Second, nil)
	return "Version " + version + " is on the TV" + map[bool]string{true: ", in the build for older TVs.", false: "."}[build == "app-old"], nil
}

// ---- windows

func openBrowser(address string) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", address)
	case "darwin":
		cmd = exec.Command("open", address)
	default:
		cmd = exec.Command("xdg-open", address)
	}
	if err := cmd.Start(); err != nil {
		return errors.New("Could not open the default browser. Check your browser settings and try again.")
	}
	go cmd.Wait()
	return nil
}
