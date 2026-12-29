package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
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
	report(5, "Checking the release")
	r, err := latestRelease()
	if err != nil {
		return "", err
	}
	if !newer(r.Tag, Version) {
		return "", errors.New("You already have the latest version.")
	}
	name := setupAsset(runtime.GOOS, runtime.GOARCH)
	if name == "" {
		return "", errors.New("No update is available for this platform yet.")
	}
	var url, digest string
	for _, a := range r.Assets {
		if a.Name == name {
			url, digest = a.URL, a.Digest
			break
		}
	}
	if url == "" {
		return "", errors.New("The release has no file for this platform.")
	}
	if url != "https://github.com/"+Repo+"/releases/download/"+r.Tag+"/"+name || !strings.HasPrefix(digest, "sha256:") || len(digest) != 71 {
		return "", errors.New("Missing or invalid release verification data.")
	}
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if p, e := filepath.EvalSymlinks(exe); e == nil {
		exe = p
	}
	// Windows and Linux ship a single binary that is replaced in place. The macOS build is a .app
	// inside a .zip, which cannot be swapped in place safely, so there the file is saved instead.
	inPlace := !strings.HasSuffix(name, ".zip")

	report(20, "Downloading version "+strings.TrimPrefix(r.Tag, "v"))
	client := &http.Client{Timeout: 4 * time.Minute, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		h := req.URL.Hostname()
		if len(via) > 6 || req.URL.Scheme != "https" || (h != "github.com" && !strings.HasSuffix(h, ".githubusercontent.com")) {
			return errors.New("Unexpected release redirect")
		}
		return nil
	}}
	res, err := client.Get(url)
	if err != nil {
		return "", errors.New("Could not reach the download. Check the internet connection.")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("The download returned %d.", res.StatusCode)
	}

	var dest string
	if inPlace {
		dest = exe + ".new"
	} else {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		dir := filepath.Join(home, "Downloads")
		if err = os.MkdirAll(dir, 0755); err != nil {
			return "", err
		}
		dest = filepath.Join(dir, name)
	}
	file, err := os.Create(dest)
	if err != nil {
		return "", err
	}
	done := false
	defer func() {
		if !done {
			file.Close()
			os.Remove(dest)
		}
	}()
	report(55, "Verifying the download")
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(file, hash), io.LimitReader(res.Body, 160<<20))
	if err != nil || n == 0 || n >= 160<<20 || "sha256:"+hex.EncodeToString(hash.Sum(nil)) != digest {
		return "", errors.New("Verification failed. The download was discarded.")
	}
	if err = file.Close(); err != nil {
		return "", err
	}
	if !inPlace {
		done = true
		return "Saved to " + dest + ". Close Clean Home and open it to finish.", nil
	}
	report(85, "Installing the update")
	if runtime.GOOS != "windows" {
		os.Chmod(dest, 0755)
	}
	// Windows will not overwrite a running program but will rename one: move the running file aside,
	// put the new one in its place, then relaunch. main() removes the .old file on the next start.
	oldPath := exe + ".old"
	os.Remove(oldPath)
	if err = os.Rename(exe, oldPath); err != nil {
		return "", errors.New("Could not replace the program. Close it and install the update by hand.")
	}
	if err = os.Rename(dest, exe); err != nil {
		os.Rename(oldPath, exe)
		return "", errors.New("Could not replace the program. Close it and install the update by hand.")
	}
	done = true
	report(97, "Restarting")
	exec.Command(exe).Start()
	go func() { time.Sleep(900 * time.Millisecond); os.Exit(0) }()
	return "Update complete. Clean Home Setup is restarting.", nil
}
