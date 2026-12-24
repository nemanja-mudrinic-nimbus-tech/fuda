package main

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"sync/atomic"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"fuda/internal/board"
)

func addressOpener(window *application.WebviewWindow) func(address string) {
	var pageReady atomic.Bool
	window.OnWindowEvent(events.Common.WindowRuntimeReady, func(*application.WindowEvent) {
		pageReady.Store(true)
	})
	return func(address string) {
		// ExecJS drops the script while the window does not exist yet.
		if !pageReady.Load() {
			window.SetURL(address)
			return
		}
		window.ExecJS(openScript(address))
	}
}

func openLinks(desktop *application.App, window *application.WebviewWindow, open func(address string), log *slog.Logger) {
	desktop.Event.OnApplicationEvent(events.Common.ApplicationLaunchedWithUrl, func(event *application.ApplicationEvent) {
		link := event.Context().URL()
		window.Show()
		window.UnMinimise()
		window.Focus()
		address, err := board.LinkPath(link)
		if err != nil {
			log.Warn("could not read a link", "link", link, "error", err)
			desktop.Dialog.Warning().SetTitle("fuda").SetMessage("fuda cannot open this link:\n\n" + link).Show()
			return
		}
		open(address)
	})
}

// The app's page cancels the event and navigates itself; any other page, such as the login, is replaced.
func openScript(address string) string {
	quoted, _ := json.Marshal(address)
	return fmt.Sprintf(`if (window.dispatchEvent(new CustomEvent("fuda:open", { detail: %[1]s, cancelable: true }))) { window.location.assign(%[1]s) }`, quoted)
}
