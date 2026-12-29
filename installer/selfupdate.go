package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

var stableTag = regexp.MustCompile("^v?[0-9]+[.][0-9]+[.][0-9]+$")

func setupAsset(osname, arch string) string {
	return map[string]string{"windows/amd64": "CleanHomeSetup-Windows.exe", "darwin/arm64": "CleanHomeSetup-macOS-AppleSilicon.zip", "darwin/amd64": "CleanHomeSetup-macOS-Intel.zip", "linux/amd64": "CleanHomeSetup-Linux-x64", "linux/arm64": "CleanHomeSetup-Linux-arm64"}[osname+"/"+arch]
}
func downloadSetup(report func(int, string)) (string, error) {
	report(5, "Checking the official release")
	r, err := latestRelease()
	if err != nil {
		return "", err
	}
	if !newer(r.Tag, Version) {
		return "", errors.New("You already have the latest version.")
	}
	name := setupAsset(runtime.GOOS, runtime.GOARCH)
	for _, a := range r.Assets {
		if a.Name != name || name == "" {
			continue
		}
		if a.URL != "https://github.com/"+Repo+"/releases/download/"+r.Tag+"/"+name || !strings.HasPrefix(a.Digest, "sha256:") || len(a.Digest) != 71 {
			return "", errors.New("Missing or invalid release verification data.")
		}
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		dir := filepath.Join(home, "Downloads")
		if err = os.MkdirAll(dir, 0755); err != nil {
			return "", err
		}
		report(20, "Downloading "+r.Tag)
		client := &http.Client{Timeout: 3 * time.Minute, CheckRedirect: func(req *http.Request, via []*http.Request) error {
			h := req.URL.Hostname()
			if len(via) > 6 || req.URL.Scheme != "https" || (h != "github.com" && !strings.HasSuffix(h, ".githubusercontent.com")) {
				return errors.New("Unexpected release redirect")
			}
			return nil
		}}
		res, err := client.Get(a.URL)
		if err != nil {
			return "", err
		}
		defer res.Body.Close()
		if res.StatusCode != 200 {
			return "", fmt.Errorf("Release download returned %d", res.StatusCode)
		}
		base := strings.TrimSuffix(name, filepath.Ext(name))
		file, err := os.CreateTemp(dir, base+"-"+r.Tag+"-*"+filepath.Ext(name))
		if err != nil {
			return "", err
		}
		ok := false
		defer func() {
			if !ok {
				file.Close()
				os.Remove(file.Name())
			}
		}()
		report(50, "Verifying download")
		hash := sha256.New()
		n, err := io.Copy(io.MultiWriter(file, hash), io.LimitReader(res.Body, 160<<20))
		if err != nil || n == 0 || n >= 160<<20 || "sha256:"+hex.EncodeToString(hash.Sum(nil)) != a.Digest {
			return "", errors.New("Verification failed. The download was discarded.")
		}
		if err = file.Close(); err != nil {
			return "", err
		}
		if runtime.GOOS == "linux" {
			if err = os.Chmod(file.Name(), 0700); err != nil {
				return "", err
			}
		}
		ok = true
		return "Verified. Close Clean Home and open " + file.Name(), nil
	}
	return "", errors.New("No installer is available for this platform yet.")
}
