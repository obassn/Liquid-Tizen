package main

// Builds a .wgt and signs it the way Tizen expects: two W3C widget signatures,
// first the author's, then the distributor's over everything including the first.

import (
	"archive/zip"
	"bytes"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha512"
	"crypto/x509"
	"encoding/base64"
	"fmt"
	"sort"
	"strings"
	"unicode"
)

type signer struct {
	key   *rsa.PrivateKey
	chain []*x509.Certificate // own certificate first, then Samsung's
}

func wrap76(data []byte) string {
	text := base64.StdEncoding.EncodeToString(data)
	var out strings.Builder
	for len(text) > 76 {
		out.WriteString(text[:76] + "\n")
		text = text[76:]
	}
	return out.String() + text
}

func digest(data []byte) string { sum := sha512.Sum512(data); return wrap76(sum[:]) }

// Reference URIs are percent-encoded, slashes included, as Samsung's own tools do.
func referenceURI(name string) string {
	var out strings.Builder
	for _, b := range []byte(name) {
		if b < 128 && (unicode.IsLetter(rune(b)) || unicode.IsDigit(rune(b)) || strings.IndexByte("-_.~", b) >= 0) {
			out.WriteByte(b)
		} else {
			fmt.Fprintf(&out, "%%%02X", b)
		}
	}
	return out.String()
}

func signatureXML(id, role string, names []string, files map[string][]byte, s signer) ([]byte, error) {
	const ns = ` xmlns="http://www.w3.org/2000/09/xmldsig#"`
	property := func(name, inner string) string {
		return `<SignatureProperty Id="` + name + `" Target="#` + id + `">` + inner + `</SignatureProperty>`
	}
	object := `<Object%s Id="prop"><SignatureProperties xmlns:dsp="http://www.w3.org/2009/xmldsig-properties">` +
		property("profile", `<dsp:Profile URI="http://www.w3.org/ns/widgets-digsig#profile"></dsp:Profile>`) +
		property("role", `<dsp:Role URI="http://www.w3.org/ns/widgets-digsig#`+role+`"></dsp:Role>`) +
		property("identifier", `<dsp:Identifier></dsp:Identifier>`) + `</SignatureProperties></Object>`
	const method = `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha512"></DigestMethod>` + "\n"

	var info strings.Builder
	info.WriteString("\n" + `<CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></CanonicalizationMethod>` + "\n" +
		`<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha512"></SignatureMethod>` + "\n")
	for _, name := range names {
		info.WriteString(`<Reference URI="` + referenceURI(name) + `">` + "\n" + method + "<DigestValue>" + digest(files[name]) + "</DigestValue>\n</Reference>\n")
	}
	info.WriteString(`<Reference URI="#prop">` + "\n<Transforms>\n" + `<Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></Transform>` +
		"\n</Transforms>\n" + method + "<DigestValue>" + digest([]byte(fmt.Sprintf(object, ns))) + "</DigestValue>\n</Reference>\n")

	// Everything above is written in canonical form already; only the inherited namespace is added for signing.
	sum := sha512.Sum512([]byte("<SignedInfo" + ns + ">" + info.String() + "</SignedInfo>"))
	value, err := rsa.SignPKCS1v15(rand.Reader, s.key, crypto.SHA512, sum[:])
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	out.WriteString("<Signature" + ns + ` Id="` + id + `">` + "\n<SignedInfo>" + info.String() + "</SignedInfo>\n<SignatureValue>\n" + wrap76(value) + "\n</SignatureValue>\n<KeyInfo>\n<X509Data>\n")
	for _, cert := range s.chain {
		out.WriteString("<X509Certificate>\n" + wrap76(cert.Raw) + "\n</X509Certificate>\n")
	}
	out.WriteString("</X509Data>\n</KeyInfo>\n" + fmt.Sprintf(object, "") + "\n</Signature>")
	return out.Bytes(), nil
}

func buildPackage(files map[string][]byte, author, distributor signer) ([]byte, error) {
	names := make([]string, 0, len(files)+2)
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, step := range []struct {
		file, id, role string
		by             signer
	}{
		{"author-signature.xml", "AuthorSignature", "role-author", author},
		{"signature1.xml", "DistributorSignature", "role-distributor", distributor},
	} {
		xml, err := signatureXML(step.id, step.role, names, files, step.by)
		if err != nil {
			return nil, err
		}
		files[step.file] = xml
		names = append(names, step.file)
		sort.Strings(names)
	}
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	for _, name := range names {
		w, err := z.Create(name)
		if err != nil {
			return nil, err
		}
		if _, err = w.Write(files[name]); err != nil {
			return nil, err
		}
	}
	err := z.Close()
	return out.Bytes(), err
}
