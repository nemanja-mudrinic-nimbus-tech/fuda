package main

import (
	"errors"

	"github.com/wailsapp/wails/v3/pkg/application"

	"fuda/internal/workspace"
)

func openFolder(desktop *application.App, folders *workspace.Folders, open func(address string)) {
	folder, err := desktop.Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("Open a folder with Tasks").
		PromptForSingleSelection()
	if err != nil || folder == "" {
		return
	}
	id, err := folders.Add(folder)
	if errors.Is(err, workspace.ErrNoTasks) {
		desktop.Dialog.Warning().SetTitle("fuda").SetMessage("There is no tasks/, docs/board/tasks/ or docs/board/archive/ folder in that folder.").Show()
		return
	}
	if err != nil {
		desktop.Dialog.Error().SetTitle("fuda").SetMessage("Could not open that folder: " + err.Error()).Show()
		return
	}
	open(id.Path() + "/")
}
