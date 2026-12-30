package main

import (
	"context"
	"encoding/json"
	"io/fs"
	"net/http"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func desktop(s *server) error {
	assets, err := fs.Sub(files, "ui")
	if err != nil {
		return err
	}
	icon, _ := files.ReadFile("icons/home.png")
	var picker photoSelection
	var appContext context.Context
	var dialog sync.Mutex
	// The desktop asset handler has no TCP listener. Only local app assets may call it.
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/icons/") {
			http.ServeFileFS(w, r, files, strings.TrimPrefix(r.URL.Path, "/"))
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/api/") || r.Header.Get("X-Setup") != "desktop" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Path == "/api/pick-backgrounds" && r.Method == http.MethodPost {
			w.Header().Set("Content-Type", "application/json")
			if !dialog.TryLock() {
				http.Error(w, `{"error":"The photo chooser is already open."}`, 409)
				return
			}
			defer dialog.Unlock()
			if appContext == nil {
				http.Error(w, `{"error":"Setup is still starting."}`, 503)
				return
			}
			files, err := runtime.OpenMultipleFilesDialog(appContext, runtime.OpenDialogOptions{
				Title:   "Choose Clean Home backgrounds",
				Filters: []runtime.FileFilter{{DisplayName: "JPEG, PNG and WebP", Pattern: "*.jpg;*.jpeg;*.png;*.webp"}},
			})
			if err != nil {
				http.Error(w, `{"error":"Could not open the photo chooser. Drop photos here instead."}`, 400)
				return
			}
			json.NewEncoder(w).Encode(picker.selectFiles(files))
			return
		}
		if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/api/selected-photo/") {
			picker.serve(w, strings.TrimPrefix(r.URL.Path, "/api/selected-photo/"))
			return
		}
		s.api(w, r)
	})
	return wails.Run(&options.App{
		Title: "Clean Home", Width: 1180, Height: 810, MinWidth: 880, MinHeight: 620, Frameless: true,
		BackgroundColour: options.NewRGB(10, 21, 39),
		AssetServer:      &assetserver.Options{Assets: assets, Handler: handler},
		Windows:          &windows.Options{Theme: windows.Dark},
		Linux:            &linux.Options{Icon: icon},
		OnStartup:        func(ctx context.Context) { dialog.Lock(); appContext = ctx; dialog.Unlock() },
		OnBeforeClose:    func(ctx context.Context) bool { s.Lock(); defer s.Unlock(); return s.job.Running || s.listening },
	})
}
