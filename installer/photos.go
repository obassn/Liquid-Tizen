package main

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

// The webview receives one-use handles for files selected by the user.
// No caller can supply a filesystem path. A new selection expires old handles.
type photoSelection struct {
	mu    sync.Mutex
	paths map[string]string
}

func (s *photoSelection) selectFiles(files []string) []map[string]string {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.paths = make(map[string]string)
	items := []map[string]string{}
	for _, path := range files[:min(len(files), maxPhotos)] {
		id := randomText(16)
		s.paths[id] = path
		items = append(items, map[string]string{"id": id, "name": filepath.Base(path)})
	}
	return items
}

func (s *photoSelection) serve(w http.ResponseWriter, id string) {
	s.mu.Lock()
	path, ok := s.paths[id]
	delete(s.paths, id)
	s.mu.Unlock()
	if !ok {
		http.Error(w, "Select the image again.", 404)
		return
	}
	f, err := os.Open(path)
	if err != nil {
		http.Error(w, "Could not open this file.", 400)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() > 40<<20 {
		http.Error(w, "Choose an image up to 40 MB.", 400)
		return
	}
	var header [512]byte
	n, _ := io.ReadFull(f, header[:])
	mime := http.DetectContentType(header[:n])
	switch mime {
	case "image/jpeg", "image/png", "image/webp":
	default:
		http.Error(w, "Choose a JPEG, PNG or WebP.", 400)
		return
	}
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	io.Copy(w, io.NewSectionReader(f, 0, info.Size()))
}
