package main

// Samsung issues the two certificates a TV asks for. The requests follow Samsung's own
// tools; the issuing code is based on tizen-cert-cli by gifflet (MIT, see THIRD-PARTY.md).

import (
	"bytes"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"embed"
	"encoding/asn1"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	samsungLogin = "https://account.samsung.com/mobile/account/check.do?serviceID=v285zxnl3h&actionID=StartOAuth2&accessToken=Y&redirect_uri=http://localhost:4794/signin/callback"
)

var samsungAPI = "https://svdca.samsungqbe.com/apis"

//go:embed ca
var caFiles embed.FS

type samsungSession struct{ token, user, email string }

// waitForSamsung listens for the answer of Samsung's sign-in page. The password is only ever typed on that page.
func waitForSamsung(done func(samsungSession, error)) (stop func(), err error) {
	listener, err := net.Listen("tcp", "127.0.0.1:4794")
	if err != nil {
		return nil, errors.New("Port 4794 is in use. Close Tizen Studio or other setup windows and try again.")
	}
	mux, server := http.NewServeMux(), &http.Server{ReadHeaderTimeout: 10 * time.Second}
	mux.HandleFunc("/signin/callback", func(w http.ResponseWriter, r *http.Request) {
		session, err := readCallback(r)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		text := "Signed in. You can close this tab and go back to the setup."
		if err != nil {
			text = "The sign-in did not work. Go back to the setup and try again."
		}
		fmt.Fprintf(w, `<body style="font:20px system-ui;background:#10182b;color:#fff;display:grid;place-items:center;height:95vh">%s`, text)
		done(session, err)
		go func() { time.Sleep(time.Second); server.Close() }()
	})
	server.Handler = mux
	go server.Serve(listener)
	timer := time.AfterFunc(10*time.Minute, func() { server.Close() })
	return func() { timer.Stop(); server.Close() }, nil
}

func readCallback(r *http.Request) (samsungSession, error) {
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	values, err := url.ParseQuery(string(body))
	if err != nil || values.Get("code") == "" {
		values = r.URL.Query()
	}
	var code struct {
		Token string `json:"access_token"`
		User  string `json:"userId"`
		Email string `json:"inputEmailID"`
	}
	if json.Unmarshal([]byte(values.Get("code")), &code) != nil || code.Token == "" || code.User == "" {
		return samsungSession{}, errors.New("Samsung's answer could not be read. Try the sign-in again.")
	}
	return samsungSession{code.Token, code.User, code.Email}, nil
}

// certificate holds the keys and answers for one TV. It is stored in the user's own profile folder.
type certificate struct {
	Author, Distributor signer
	Profile             []byte // device-profile.xml
	Expires             time.Time
}

func requestCertificate(s samsungSession, name, duid string, author *signer, report func(string)) (*certificate, error) {
	if author == nil || time.Until(author.chain[0].NotAfter) < 24*time.Hour {
		report("Asking for the author certificate")
		key, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			return nil, err
		}
		csr, err := signingRequest(key, pkix.Name{CommonName: name}, nil)
		if err != nil {
			return nil, err
		}
		answer, err := samsungPost("/v3/authors", s, csr, "author.csr", [][2]string{{"platform", "VD"}})
		if err != nil {
			return nil, err
		}
		if author, err = makeSigner(key, answer, "ca/vd_tizen_dev_author_ca.cer"); err != nil {
			return nil, err
		}
	}
	report("Asking for the certificate of this TV")
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, err
	}
	subject := pkix.Name{CommonName: "TizenSDK"}
	if s.email != "" {
		subject.ExtraNames = []pkix.AttributeTypeAndValue{{Type: asn1.ObjectIdentifier{1, 2, 840, 113549, 1, 9, 1},
			Value: asn1.RawValue{Tag: asn1.TagIA5String, Bytes: []byte(s.email)}}}
	}
	csr, err := signingRequest(key, subject, []string{"URN:tizen:packageid=", "URN:tizen:deviceid=" + duid})
	if err != nil {
		return nil, err
	}
	fields := [][2]string{{"privilege_level", "Public"}, {"developer_type", "Individual"}, {"platform", "VD"}}
	profile, err := samsungPost("/v1/distributors", s, csr, "distributor.csr", fields)
	if err != nil {
		return nil, err
	}
	answer, err := samsungPost("/v3/distributors", s, csr, "distributor.csr", fields)
	if err != nil {
		return nil, err
	}
	distributor, err := makeSigner(key, answer, "ca/vd_tizen_dev_public2.crt")
	if err != nil {
		return nil, err
	}
	return &certificate{*author, *distributor, profile, distributor.chain[0].NotAfter}, nil
}

func signingRequest(key *rsa.PrivateKey, subject pkix.Name, uris []string) ([]byte, error) {
	template := x509.CertificateRequest{Subject: subject, SignatureAlgorithm: x509.SHA512WithRSA}
	if uris != nil {
		// Written by hand because Go's URL type would change "URN:" to lower case.
		var names []asn1.RawValue
		for _, uri := range uris {
			names = append(names, asn1.RawValue{Class: asn1.ClassContextSpecific, Tag: 6, Bytes: []byte(uri)})
		}
		value, err := asn1.Marshal(names)
		if err != nil {
			return nil, err
		}
		template.ExtraExtensions = []pkix.Extension{{Id: asn1.ObjectIdentifier{2, 5, 29, 17}, Value: value}}
	}
	der, err := x509.CreateCertificateRequest(rand.Reader, &template, key)
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE REQUEST", Bytes: der}), err
}

func samsungPost(path string, s samsungSession, csr []byte, file string, extra [][2]string) ([]byte, error) {
	var body bytes.Buffer
	for _, f := range append([][2]string{{"access_token", s.token}, {"user_id", s.user}}, extra...) {
		fmt.Fprintf(&body, "--*****\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Disposition: form-data; name=%s\r\n\r\n%s\r\n", f[0], f[1])
	}
	fmt.Fprintf(&body, "--*****\r\nContent-Disposition: form-data; name=csr; filename=%s; filename*=utf-8''%s\r\n\r\n%s\r\n--*****--\r\n", file, file, csr)
	req, _ := http.NewRequest("POST", samsungAPI+path, &body)
	req.Header.Set("Content-Type", `multipart/form-data; boundary="*****"`)
	resp, err := (&http.Client{Timeout: 40 * time.Second}).Do(req)
	if err != nil {
		return nil, errors.New("Samsung's certificate service is not reachable. Check the internet connection.")
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == 200 {
		return data, nil
	}
	if resp.StatusCode == 403 {
		return nil, errors.New("Samsung is limiting requests right now. Wait a while and try again.")
	}
	var problem struct {
		Error struct{ Description string }
	}
	json.Unmarshal(data, &problem)
	return nil, fmt.Errorf("Samsung refused the certificate (%d). %s", resp.StatusCode, problem.Error.Description)
}

func makeSigner(key *rsa.PrivateKey, certificatePEM []byte, ca string) (*signer, error) {
	own, err := parsePEM(certificatePEM)
	if err != nil {
		return nil, errors.New("Samsung's answer contained no certificate.")
	}
	issuer, err := caFiles.ReadFile(ca)
	if err != nil {
		return nil, err
	}
	above, err := parsePEM(issuer)
	if err != nil {
		return nil, err
	}
	if public, ok := own.PublicKey.(*rsa.PublicKey); !ok || !public.Equal(&key.PublicKey) {
		return nil, errors.New("Samsung's certificate does not belong to this request.")
	}
	return &signer{key, []*x509.Certificate{own, above}}, nil
}

func parsePEM(data []byte) (*x509.Certificate, error) {
	block, _ := pem.Decode(data)
	if block == nil {
		return nil, errors.New("no certificate")
	}
	return x509.ParseCertificate(block.Bytes)
}

// ---- storage

func certificateFolder(duid string) string {
	return filepath.Join(dataFolder(), "certificates", strings.Map(func(r rune) rune {
		if r == '#' || r == '.' {
			return '_'
		}
		return r
	}, duid))
}

func saveSigner(path string, s signer) error {
	der, err := x509.MarshalPKCS8PrivateKey(s.key)
	if err != nil {
		return err
	}
	out := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})
	for _, c := range s.chain {
		out = append(out, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.Raw})...)
	}
	return os.WriteFile(path, out, 0o600)
}

func loadSigner(path string) (*signer, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	s := &signer{}
	for block, rest := pem.Decode(data); block != nil; block, rest = pem.Decode(rest) {
		if block.Type == "CERTIFICATE" {
			c, err := x509.ParseCertificate(block.Bytes)
			if err != nil {
				return nil, err
			}
			s.chain = append(s.chain, c)
		} else if key, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
			s.key, _ = key.(*rsa.PrivateKey)
		}
	}
	if s.key == nil || len(s.chain) == 0 {
		return nil, errors.New("damaged certificate file")
	}
	return s, nil
}

// The author certificate is shared by all TVs, so that an app can be updated later.
func saveCertificate(duid string, c *certificate) error {
	folder := certificateFolder(duid)
	if err := os.MkdirAll(folder, 0o700); err != nil {
		return err
	}
	if err := saveSigner(filepath.Join(dataFolder(), "certificates", "author.pem"), c.Author); err != nil {
		return err
	}
	if err := saveSigner(filepath.Join(folder, "distributor.pem"), c.Distributor); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(folder, "device-profile.xml"), c.Profile, 0o600)
}

func loadAuthor() *signer {
	s, err := loadSigner(filepath.Join(dataFolder(), "certificates", "author.pem"))
	if err != nil {
		return nil
	}
	return s
}

func loadCertificate(duid string) *certificate {
	author := loadAuthor()
	distributor, err := loadSigner(filepath.Join(certificateFolder(duid), "distributor.pem"))
	if duid == "" || author == nil || err != nil {
		return nil
	}
	profile, _ := os.ReadFile(filepath.Join(certificateFolder(duid), "device-profile.xml"))
	c := &certificate{*author, *distributor, profile, distributor.chain[0].NotAfter}
	if author.chain[0].NotAfter.Before(c.Expires) {
		c.Expires = author.chain[0].NotAfter
	}
	if time.Now().After(c.Expires) {
		return nil
	}
	return c
}
