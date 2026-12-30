package main

import (
	"bytes"
	"image"
	"image/jpeg"
	"os"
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
