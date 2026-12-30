package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"os"
	"path/filepath"
	"regexp"
)

const maxPhotoBytes = 3 << 20
const maxPhotos = 24

var photoKey = regexp.MustCompile("^[a-f0-9]{64}$")

type picture struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Thumb string `json:"thumb"`
}

func picturePath(id string) string { return filepath.Join(dataFolder(), "backgrounds", id+".jpg") }
func digestPhoto(b []byte) string  { hash := sha256.Sum256(b); return hex.EncodeToString(hash[:]) }
func savePhoto(source io.Reader) (map[string]string, error) {
	raw, e := io.ReadAll(io.LimitReader(source, maxPhotoBytes+1))
	if e != nil || len(raw) > maxPhotoBytes {
		return nil, errors.New("This photo is too large after compression.")
	}
	cfg, e := jpeg.DecodeConfig(bytes.NewReader(raw))
	if e != nil || cfg.Width != 1920 || cfg.Height != 1080 {
		return nil, errors.New("Could not read the prepared 1080p photo.")
	}
	if _, e = jpeg.Decode(bytes.NewReader(raw)); e != nil {
		return nil, errors.New("Incomplete JPEG. Choose another image.")
	}
	id := digestPhoto(raw)
	path := picturePath(id)
	if e = os.MkdirAll(filepath.Dir(path), 0700); e != nil {
		return nil, e
	}
	if e = os.WriteFile(path, raw, 0600); e != nil {
		return nil, e
	}
	return map[string]string{"id": id}, nil
}
func addPictures(app map[string][]byte, config map[string]any, pics []picture) error {
	if len(pics) == 0 {
		return nil
	}
	if len(pics) > maxPhotos {
		return errors.New("Choose up to 24 backgrounds.")
	}
	var entries []map[string]string
	seen := map[string]bool{}
	for _, p := range pics {
		if !photoKey.MatchString(p.ID) || len(p.Name) > 256 {
			return errors.New("Invalid wallpaper entry. Remove and add the photo again.")
		}
		if seen[p.ID] {
			continue
		}
		seen[p.ID] = true
		file, e := os.Open(picturePath(p.ID))
		if e != nil {
			return fmt.Errorf("Add %q again. The original background is missing.", p.Name)
		}
		b, e := io.ReadAll(io.LimitReader(file, maxPhotoBytes+1))
		file.Close()
		if e != nil || len(b) > maxPhotoBytes || digestPhoto(b) != p.ID {
			return errors.New("One of the backgrounds changed. Import it again.")
		}
		name := "wallpapers/user-" + p.ID[:20] + ".jpg"
		app[name] = b
		entries = append(entries, map[string]string{"id": "user-" + p.ID[:20], "file": name, "name": p.Name})
	}
	config["pictures"] = entries
	return nil
}
