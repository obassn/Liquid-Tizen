package main

import (
	"bytes"
	"image"
	"image/jpeg"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestLocalBackgrounds(t *testing.T) {
	t.Setenv("CLEANHOME_DATA", t.TempDir())
	var buf bytes.Buffer
	if e := jpeg.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 1920, 1080)), nil); e != nil {
		t.Fatal(e)
	}
	if _, e := savePhoto(bytes.NewReader(buf.Bytes()[:200])); e == nil {
		t.Fatal("truncated image accepted")
	}
	res, e := savePhoto(bytes.NewReader(buf.Bytes()))
	if e != nil {
		t.Fatal(e)
	}
	photo := picture{ID: res["id"], Name: "Mountains"}
	app := map[string][]byte{"config.xml": []byte(`<tizen:application id="ClnHome001.Launcher" package="ClnHome001"/>`)}
	_, e = personalise(app, choices{Name: "Clean Home", Icon: "home", Pictures: []picture{photo, photo}, Bridge: true}, secrets{BridgeKey: "oldkey"}, "192.0.2.1")
	if e != nil {
		t.Fatal(e)
	}
	config := app["config.js"]
	if !bytes.Equal(app["wallpapers/user-"+photo.ID[:20]+".jpg"], buf.Bytes()) || bytes.Count(config, []byte("Mountains")) != 1 {
		t.Fatal("photo or manifest missing or duplicated")
	}
	for _, s := range []string{"192.0.2.1", "bridge", "oldkey"} {
		if bytes.Contains(config, []byte(s)) {
			t.Fatal("legacy bridge shipped")
		}
	}
	if e = os.WriteFile(picturePath(photo.ID), []byte("corrupt"), 0600); e != nil {
		t.Fatal(e)
	}
	for _, ps := range [][]picture{{photo}, {{ID: "../test"}}, make([]picture, maxPhotos+1)} {
		if addPictures(app, map[string]any{}, ps) == nil {
			t.Error("bad photo collection accepted")
		}
	}
}

func TestAppVersionComesFromWidget(t *testing.T) {
	for _, kind := range []string{"app-old", "app-new"} {
		app, v, e := appFiles(kind, func(int, string) {})
		if e != nil || v == "" || v != widgetVersion(app["config.xml"]) {
			t.Fatalf("invalid bundled %s version %q: %v", kind, v, e)
		}
	}
	if widgetVersion([]byte(`<?xml version="1.0"?><widget version="1.7.0"/>`)) != "1.7.0" {
		t.Fatal("read XML declaration as app version")
	}
}

func TestPhotoSelection(t *testing.T) {
	folder := t.TempDir()
	path := filepath.Join(folder, "a photo.jpg")
	var src bytes.Buffer
	if err := jpeg.Encode(&src, image.NewRGBA(image.Rect(0, 0, 50, 50)), nil); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, src.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	var s photoSelection
	read := func(id string, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		s.serve(w, id)
		if w.Code != want || (want == 200 && (!bytes.Equal(w.Body.Bytes(), src.Bytes()) || w.Header().Get("Content-Type") != "image/jpeg")) {
			t.Fatalf("photo response %d, want %d", w.Code, want)
		}
	}
	read(path, 404)
	first := s.selectFiles([]string{path})
	if first[0]["name"] != "a photo.jpg" {
		t.Fatal("expected basename")
	}
	old := first[0]["id"]
	if len(s.selectFiles(nil)) != 0 {
		t.Fatal("cancel")
	}
	read(old, 404)
	ids := s.selectFiles([]string{path, path})
	read(ids[0]["id"], 200)
	read(ids[0]["id"], 404)
	read(ids[1]["id"], 200)
	if err := os.WriteFile(path, []byte("not an image"), 0600); err != nil {
		t.Fatal(err)
	}
	read(s.selectFiles([]string{path})[0]["id"], 400)
	if len(s.selectFiles(make([]string, 40))) != maxPhotos {
		t.Fatal("photo limit")
	}
}
