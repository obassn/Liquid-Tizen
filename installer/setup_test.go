package main

import (
	"archive/zip"
	"bytes"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/binary"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const testDUID = "TESTDUID12345"

// fakeTV speaks just enough sdb to receive a package.
type fakeTV struct {
	answer string
	got    map[string][]byte
	asked  []string
}

func (f *fakeTV) serve(l net.Listener) {
	for {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		go f.talk(&sdbConn{conn: conn, maxData: 4096})
	}
}

func (f *fakeTV) talk(c *sdbConn) {
	defer c.Close()
	p, err := c.read()
	if err != nil || p.cmd != cmdCNXN {
		return
	}
	c.send(cmdCNXN, 0x00100000, 4096, []byte("device::\x00"))
	for {
		p, err := c.read()
		if err != nil {
			return
		}
		if p.cmd != cmdOPEN {
			continue
		}
		service, peer := strings.TrimRight(string(p.data), "\x00"), p.arg0
		c.send(cmdOKAY, 7, peer, nil)
		say := func(data []byte) {
			c.send(cmdWRTE, 7, peer, data)
			c.read() // its acknowledgement
		}
		switch {
		case service == "capability:":
			text := "sdk_toolpath:/home/owner/share/tmp/sdk_tools\nplatform_version:9.0\ndevice_name:TEST\n"
			head := make([]byte, 2)
			binary.LittleEndian.PutUint16(head, uint16(len(text)))
			say(append(head, text...))
		case service == "sync:":
			var in []byte
			need := func(n int) []byte {
				for len(in) < n {
					q, err := c.read()
					if err != nil {
						return make([]byte, n)
					}
					if q.cmd == cmdWRTE {
						in = append(in, q.data...)
						c.send(cmdOKAY, 7, peer, nil)
					}
				}
				out := in[:n]
				in = in[n:]
				return out
			}
			name, body := "", []byte{}
			for run := true; run; {
				head := need(8)
				id, n := string(head[:4]), int(binary.LittleEndian.Uint32(head[4:]))
				switch id {
				case "SEND":
					name, _, _ = strings.Cut(string(need(n)), ",")
				case "DATA":
					body = append(body, need(n)...)
				case "DONE":
					f.got[name] = body
					say([]byte("OKAY\x00\x00\x00\x00"))
				default:
					run = false
				}
			}
		case service == "shell:0 getduid":
			say([]byte(testDUID + "\r\n"))
		case strings.HasPrefix(service, "shell:0 vd_appinstall"):
			f.asked = append(f.asked, service)
			for _, line := range strings.SplitAfter(f.answer, "\n") {
				if line != "" {
					say([]byte(line))
					time.Sleep(slow)
				}
			}
		default:
			f.asked = append(f.asked, service)
		}
		c.send(cmdCLSE, 7, peer, nil)
	}
}

var slow time.Duration

const goodAnswer = "app_id[ClnHome001] install start\napp_id[ClnHome001] installing[20]\napp_id[ClnHome001] installing[64]\napp_id[ClnHome001] installing[100]\napp_id[ClnHome001] install completed\ncmd_ret:0\n"

func issue(t testing.TB, public any, subject pkix.Name) []byte {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	template := &x509.Certificate{SerialNumber: big.NewInt(5), Subject: subject, NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().AddDate(1, 0, 0)}
	der, err := x509.CreateCertificate(rand.Reader, template, template, public, key)
	if err != nil {
		t.Fatal(err)
	}
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
}

func fakeSamsung(t testing.TB) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		block, _ := pem.Decode(body[bytes.Index(body, []byte("-----BEGIN")):])
		csr, err := x509.ParseCertificateRequest(block.Bytes)
		if err != nil || csr.CheckSignature() != nil {
			w.WriteHeader(400)
			return
		}
		if r.URL.Path == "/v1/distributors" {
			if !bytes.Contains(block.Bytes, []byte("URN:tizen:deviceid="+testDUID)) {
				w.WriteHeader(400)
				return
			}
			io.WriteString(w, "<device-profile/>")
			return
		}
		w.Write(issue(t, csr.PublicKey, csr.Subject))
	}))
}

// The values are the ones in packages that Samsung's own tools sign.
func TestPropertyDigests(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	for _, c := range [][3]string{
		{"AuthorSignature", "role-author", "aXbSAVgmAz0GsBUeZ1UmNDRrxkWhDUVGb45dZcNRq429wX3X+x6kaXT3NdNDTSNVTU+ypkysPMGv\nQY10fG1EWQ=="},
		{"DistributorSignature", "role-distributor", "/r5npk2VVA46QFJnejgONBEh4BWtjrtu9x/IFeLksjWyGmB/cMWKSJWQl7aU3YRQRZ3AesG8gF7q\nGyvKX9Snig=="},
	} {
		out, err := signatureXML(c[0], c[1], nil, nil, signer{key: key})
		if err != nil || !strings.Contains(string(out), "<DigestValue>"+c[2]+"</DigestValue>") {
			t.Fatalf("%s: unexpected digest\n%s", c[0], out)
		}
	}
}

func TestCertificateAndInstall(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	samsung := fakeSamsung(t)
	defer samsung.Close()
	samsungAPI = samsung.URL
	cert, err := requestCertificate(samsungSession{"token", "user", "me@example.com"}, "CleanHome", testDUID, nil, func(string) {})
	if err != nil {
		t.Fatal(err)
	}
	if err = saveCertificate(testDUID, cert); err != nil {
		t.Fatal(err)
	}
	if loadCertificate(testDUID) == nil || loadCertificate("OTHERTV12345") != nil {
		t.Fatal("certificate storage")
	}

	tv := &fakeTV{answer: goodAnswer, got: map[string][]byte{}}
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	defer l.Close()
	go tv.serve(l)
	tvPorts = []int{l.Addr().(*net.TCPAddr).Port}
	lat, lon := 1.5, -2.5
	s := &server{tv: tvInfo{IP: "127.0.0.1", DUID: testDUID}, pick: choices{Name: "Mum's <TV> & more", Icon: "moon", Country: "GB", Lat: &lat, Lon: &lon, NewsIDs: []string{"dw"}}}
	if _, err = s.install(func(int, string) {}); err != nil {
		t.Fatal(err)
	}
	if want := "shell:0 vd_appinstall ClnHome001 /home/owner/share/tmp/sdk_tools/setup.wgt"; tv.asked[0] != want {
		t.Fatal(tv.asked)
	}
	wgt := tv.got["/home/owner/share/tmp/sdk_tools/setup.wgt"]
	if path := os.Getenv("KEEP_WGT"); path != "" {
		os.WriteFile(path, wgt, 0o600)
	}
	z, err := zip.NewReader(bytes.NewReader(wgt), int64(len(wgt)))
	if err != nil {
		t.Fatal(err)
	}
	read := func(name string) string {
		f, err := z.Open(name)
		if err != nil {
			t.Fatal(name, err)
		}
		data, _ := io.ReadAll(f)
		return string(data)
	}
	if !strings.Contains(read("config.xml"), "<name>Mum&#39;s &lt;TV&gt; &amp; more</name>") {
		t.Fatal("app name")
	}
	if c := read("config.js"); !strings.Contains(c, `"lat":1.5`) || strings.Contains(c, "<TV>") {
		t.Fatal(c)
	}
	if n := strings.Count(read("signature1.xml"), "<Reference "); n != len(z.File) {
		t.Fatalf("%d references for %d files", n, len(z.File))
	}

	if len(s.tvs) != 1 || s.tvs[0].Version == "" || s.tvs[0].Version != widgetVersion([]byte(read("config.xml"))) || s.tvs[0].Pick.Icon != "moon" {
		t.Fatal("the TV was not remembered", s.tvs)
	}
	// An update finds the TV by its ID and keeps the choices and the stamp.
	stamp := read("config.js")
	delete(tv.got, "/home/owner/share/tmp/sdk_tools/setup.wgt")
	s.pick = choices{Name: "Other"}
	if err = s.update(s.tvs[0].ID); err != nil {
		t.Fatal(err)
	}
	for s.busy() {
		time.Sleep(20 * time.Millisecond)
	}
	if s.job.Error != "" {
		t.Fatal(s.job.Error)
	}
	wgt = tv.got["/home/owner/share/tmp/sdk_tools/setup.wgt"]
	if z, err = zip.NewReader(bytes.NewReader(wgt), int64(len(wgt))); err != nil {
		t.Fatal(err)
	}
	if read("config.js") != stamp {
		t.Fatal("an update must not reset the settings on the TV")
	}
	s.pick = s.tvs[0].Pick

	for answer, want := range map[string]string{
		"app_id[ClnHome001] install failed[118, -11], reason: Author certificate not match\r\ncmd_ret:0\n": "another certificate",
		"app_id[ClnHome001] install failed[118, -12], reason: Check certificate error\ncmd_ret:0\n":        "did not accept the certificate",
		"app_id[ClnHome001] install failed[118]\ncmd_ret:0\n":                                              "too old",
		"cmd_ret:0\n": "no clear answer",
	} {
		tv.answer = answer
		if _, err = s.install(func(int, string) {}); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q gave %v", answer, err)
		}
	}
}

func TestInstallAnotherApp(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	samsung := fakeSamsung(t)
	defer samsung.Close()
	samsungAPI = samsung.URL
	cert, err := requestCertificate(samsungSession{"token", "user", ""}, "CleanHome", testDUID, nil, func(string) {})
	if err != nil {
		t.Fatal(err)
	}
	saveCertificate(testDUID, cert)
	pack := func(content map[string]string) []byte {
		var out bytes.Buffer
		z := zip.NewWriter(&out)
		for name, text := range content {
			w, _ := z.Create(name)
			io.WriteString(w, text)
		}
		z.Close()
		return out.Bytes()
	}
	const config = `<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" version="2.1"><tizen:application id="%s.Main" package="%s" required_version="%s"/><icon src="i/a.png"/><name>Tea &amp; Co</name></widget>`
	good := map[string]string{"config.xml": "\xef\xbb\xbf" + fmt.Sprintf(config, "OtherApp01", "OtherApp01", "6.0"), "index.html": "hi", "js/ü a.js": "1",
		"i/a.png": "\x89PNG\r\n\x1a\n", "author-signature.xml": "old", "signature1.xml": "old", "signature2.xml": "old", "js/signature1.xml": "mine"}

	tv := &fakeTV{answer: goodAnswer, got: map[string][]byte{}}
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	defer l.Close()
	go tv.serve(l)
	tvPorts = []int{l.Addr().(*net.TCPAddr).Port}
	app, err := readPackage(pack(good))
	if err != nil {
		t.Fatal(err)
	}
	if app.Name != "Tea & Co" || app.Version != "2.1" || !strings.HasPrefix(app.Icon, "data:image/png") {
		t.Fatalf("%+v", app)
	}
	s := &server{tv: tvInfo{IP: "127.0.0.1", DUID: testDUID, Tizen: "9.0"}, app: app}
	for range 2 { // the package can be installed again
		if text, err := s.installApp(func(int, string) {}); err != nil || text != "Tea & Co 2.1 is on the TV." {
			t.Fatal(text, err)
		}
	}
	if !strings.HasPrefix(tv.asked[0], "shell:0 vd_appinstall OtherApp01 ") || len(s.tvs) != 0 {
		t.Fatal(tv.asked, s.tvs)
	}
	wgt := tv.got["/home/owner/share/tmp/sdk_tools/setup.wgt"]
	if path := os.Getenv("KEEP_OTHER_WGT"); path != "" {
		os.WriteFile(path, wgt, 0o600)
	}
	got, err := unzip(wgt)
	if err != nil || len(got) != 7 || got["signature2.xml"] != nil || string(got["js/signature1.xml"]) != "mine" || string(got["config.xml"]) != good["config.xml"] {
		t.Fatal(err, len(got))
	}
	if bytes.Contains(got["author-signature.xml"], []byte("old")) || strings.Count(string(got["signature1.xml"]), "<Reference ") != len(got) {
		t.Fatal("signatures")
	}

	s.tv.Tizen = "5.5"
	if _, err = s.installApp(func(int, string) {}); err == nil || !strings.Contains(err.Error(), "needs Tizen 6.0") {
		t.Fatal(err)
	}
	s.tv = tvInfo{IP: "127.0.0.1", DUID: "OTHERTV12345"}
	if _, err = s.installApp(func(int, string) {}); err == nil || !strings.Contains(err.Error(), "no valid certificate") {
		t.Fatal(err)
	}
	for want, data := range map[string][]byte{
		"not a complete":     []byte("no zip"),
		".tpk":               pack(map[string]string{"tizen-manifest.xml": ""}),
		"config.xml is miss": pack(map[string]string{"index.html": ""}),
		"no valid Tizen":     pack(map[string]string{"config.xml": fmt.Sprintf(config, "a", "x; reboot", "2.3")}),
		"unexpected content": pack(map[string]string{"../up": "", "config.xml": ""}),
	} {
		if _, err := readPackage(data); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v", want, err)
		}
	}
}

// With Vetro the TV only trusts itself: port 26101 closes at once and Vetro's port answers.
func TestRootedTV(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	closed, _ := net.Listen("tcp", "127.0.0.1:0")
	defer closed.Close()
	go func() {
		for {
			c, err := closed.Accept()
			if err != nil {
				return
			}
			c.Close()
		}
	}()
	open, _ := net.Listen("tcp", "127.0.0.1:0")
	defer open.Close()
	go (&fakeTV{got: map[string][]byte{}}).serve(open)
	var reads atomic.Int32
	web := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reads.Add(1)
		switch {
		case strings.HasSuffix(r.URL.Path, appID):
			fmt.Fprint(w, `{"id":"ClnHome001.Launcher","version":"1.0.9"}`)
		case strings.HasPrefix(r.URL.Path, "/api/"):
			fmt.Fprint(w, `{"device":{"name":"TV","modelName":"X","developerMode":"1","developerIP":"127.0.0.1"}}`)
		default:
			fmt.Fprint(w, "<title>Vetro</title>")
		}
	}))
	defer web.Close()
	port := func(l net.Listener) int { return l.Addr().(*net.TCPAddr).Port }
	oldWeb, oldPorts, oldBoards := tvWeb, tvPorts, dashboardPorts
	defer func() { tvWeb, tvPorts, dashboardPorts = oldWeb, oldPorts, oldBoards }()
	tvWeb, dashboardPorts = web.URL+"/api/v2/%.0s", []int{port(web.Listener)}

	tvPorts = []int{port(closed), port(open)}
	s := &server{}
	if _, err := s.connect("127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	if len(s.tvs) != 1 || s.tvs[0].Port != port(open) || s.tvs[0].Version != "1.0.9" {
		t.Fatalf("%+v", s.tvs)
	}
	if got := s.probe()[tvID(testDUID)]; !got.On || !got.Rooted || got.Port != port(open) || got.Dashboard == "" || got.Version != "1.0.9" {
		t.Fatalf("%+v", got)
	}

	tvPorts = []int{port(closed)}
	s = &server{tvs: []installed{{ID: tvID(testDUID), IP: "127.0.0.1"}}}
	if _, err := s.connect("127.0.0.1"); err == nil || !strings.Contains(err.Error(), "Allow SDB from the local network") || strings.Contains(err.Error(), "Set its Host PC IP") {
		t.Fatal(err)
	}
	reads.Store(0)
	if got := s.probe()[tvID(testDUID)]; !got.On || got.Port != 0 || !strings.Contains(got.Help, "Vetro's dashboard") {
		t.Fatalf("%+v", got)
	}
	if n := reads.Load(); n != 2 {
		t.Fatalf("blocked TV probe made %d HTTP requests, expected one status and one dashboard request", n)
	}
	if _, err := s.connect(fmt.Sprintf("127.0.0.1:%d", port(open))); err != nil {
		t.Fatal("own port", err)
	}
}

func TestAppKind(t *testing.T) {
	for tizen, want := range map[string]string{"5.5": "app-old", "7.0": "app-old", "": "app-old", "8.0": "app-new", "10.0": "app-new"} {
		if appKind(tizen) != want {
			t.Error(tizen, appKind(tizen))
		}
	}
	for _, kind := range []string{"app-new", "app-old"} {
		if app, _, err := appFiles(kind, func(int, string) {}); err != nil || app["index.html"] == nil || app["config.xml"] == nil {
			t.Error(kind, "is incomplete")
		}
	}
}

func (s *server) busy() bool { s.Lock(); defer s.Unlock(); return s.job.Running }

func TestVersions(t *testing.T) {
	if !newer("v1.10.0", "1.9.3") || newer("v1.0.0", "1.0.0") || newer("v0.9.9", "1.0.0") {
		t.Fatal("version order")
	}
}

// FAKE_TV=1 go test -run FakeTV    keeps a pretend TV on this computer, to try the setup without one.
func TestFakeTV(t *testing.T) {
	if os.Getenv("FAKE_TV") == "" {
		t.Skip()
	}
	slow = 700 * time.Millisecond
	samsung := fakeSamsung(t)
	samsungAPI = samsung.URL
	cert, err := requestCertificate(samsungSession{"token", "user", ""}, "CleanHome", testDUID, nil, func(string) {})
	if err != nil {
		t.Fatal(err)
	}
	saveCertificate(testDUID, cert)
	go http.ListenAndServe("127.0.0.1:8001", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "applications") {
			http.NotFound(w, r)
			return
		}
		fmt.Fprint(w, `{"device":{"name":"Living room TV","modelName":"EXAMPLE55","developerMode":"1","developerIP":"192.168.1.20"}}`)
	}))
	l, err := net.Listen("tcp", "127.0.0.1:26101")
	if err != nil {
		t.Fatal(err)
	}
	(&fakeTV{answer: goodAnswer, got: map[string][]byte{}}).serve(l)
}
