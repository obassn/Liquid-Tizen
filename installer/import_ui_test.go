package main

// Opt-in integration test. Serve only synthetic photos and allow just this
// host as the TV. No saved setup data, actual TV or external service is used.
import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"net"
	"net/http"
	"os"
	"os/exec"
	"testing"
	"time"
)

func TestLauncherPhotoImport(t *testing.T) {
	ip := os.Getenv("CLEANHOME_TEST_PRIVATE_IP")
	if ip == "" {
		t.Skip("Set CLEANHOME_TEST_PRIVATE_IP to this computer's private IPv4 to test the launcher UI")
	}
	if !net.ParseIP(ip).To4().IsPrivate() {
		t.Fatal("Expected a private IPv4 on this computer")
	}
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	pics := []picture{}
	for i, c := range []color.RGBA{{225, 40, 60, 255}, {20, 200, 40, 255}, {10, 80, 240, 255}} {
		img := image.NewRGBA(image.Rect(0, 0, 1920, 1080))
		draw.Draw(img, img.Bounds(), image.NewUniform(c), image.Point{}, draw.Src)
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, img, nil); err != nil {
			t.Fatal(err)
		}
		result, err := savePhoto(bytes.NewReader(buf.Bytes()))
		if err != nil {
			t.Fatal(err)
		}
		pics = append(pics, picture{ID: result["id"], Name: []string{"Red", "Green", "Blue"}[i]})
	}
	builds := []string{"new", "old"}
	host := os.Getenv("CLEANHOME_IMPORT_HOST")
	if host != "" {
		builds = []string{"host"}
	}
	for _, build := range builds {
		t.Run(build, func(t *testing.T) {
			s := &server{tvs: []installed{{ID: "fixture", IP: ip}}}
			inbox := newPhotoInbox(ip)
			if build != "host" {
				s.tvs[0].PhotoInbox = inbox
				// Loop back to this same machine. Reject requests from any other IP.
				endpoint := net.JoinHostPort(ip, "48628")
				d := &photoDashboard{owner: s, address: endpoint, subnet: &net.IPNet{IP: net.ParseIP(ip).To4(), Mask: net.CIDRMask(32, 32)}}
				listener, err := net.Listen("tcp4", endpoint)
				if err != nil {
					t.Fatal(err)
				}
				host := &http.Server{Handler: d}
				go host.Serve(listener)
				t.Cleanup(func() { host.Close() })
			}
			var sessions []*photoTransfer
			var states []transferState
			for _, album := range [][]picture{pics[:2], pics[1:], pics[2:], {}} {
				tr, err := newPhotoTransfer(s, "fixture", ip, album)
				if err != nil {
					t.Fatal(err)
				}
				address := net.JoinHostPort(ip, "0")
				if len(sessions) == 0 {
					address = inbox.Address
					tr.inboxKey = inbox.Key
				}
				ln, err := net.Listen("tcp4", address)
				if err != nil {
					t.Fatal(err)
				}
				tr.listen(ln)
				t.Cleanup(func() { tr.stop("cancelled") })
				sessions = append(sessions, tr)
				states = append(states, tr.snapshot())
			}
			conf, err := json.Marshal(states)
			if err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithTimeout(context.Background(), 110*time.Second)
			defer cancel()
			cmd := exec.CommandContext(ctx, "node", "../tools/import-test.cjs", build)
			if build == "host" {
				cmd = exec.CommandContext(ctx, "dotnet", host)
			}
			pairing, _ := json.Marshal(inbox)
			cmd.Env = append(os.Environ(), "CLEANHOME_TEST_TRANSFERS="+string(conf), "CLEANHOME_TEST_INBOX="+string(pairing))
			cmd.Stdout = os.Stdout
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				t.Fatal(err)
			}
			for i, want := range []string{"done", "receiving", "done", "done"} {
				if got := sessions[i].snapshot().Status; got != want {
					t.Errorf("Session %d status %q expected %q", i, got, want)
				}
			}
			s.Lock()
			defer s.Unlock()
			if len(s.tvs[0].Pick.Pictures) != 0 {
				t.Error("Desktop still remembers pictures after clear")
			}
		})
	}
}
