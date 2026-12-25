package main

import (
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

const (
	commandName = "fuda"
	commandLink = "/usr/local/bin/" + commandName
)

var (
	errTemporaryApp    = errors.New("fuda runs from a temporary place")
	errLinkTaken       = errors.New(commandLink + " belongs to something else")
	errPromptCancelled = errors.New("the password prompt was cancelled")
)

func installFudaCommand(desktop *application.App, log *slog.Logger) {
	program, err := os.Executable()
	if err == nil {
		program = filepath.Join(filepath.Dir(program), commandName)
		err = linkCommand(program, commandLink, onReadOnlyVolume(program), linkAsAdministrator)
	}

	switch {
	case err == nil:
		desktop.Dialog.Info().SetTitle("fuda").SetMessage("The fuda command is installed. Run fuda in a terminal to see what it does.").Show()
	case errors.Is(err, errPromptCancelled):
		desktop.Dialog.Info().SetTitle("fuda").SetMessage("The fuda command was not installed: the password prompt was cancelled.").Show()
	case errors.Is(err, errTemporaryApp):
		desktop.Dialog.Warning().SetTitle("fuda").SetMessage("Move fuda to the Applications folder first, open it from there and try again.").Show()
	case errors.Is(err, errLinkTaken):
		desktop.Dialog.Warning().SetTitle("fuda").SetMessage(commandLink + " belongs to something else, so fuda did not replace it.").Show()
	default:
		log.Error("install the fuda command", "error", err)
		desktop.Dialog.Error().SetTitle("fuda").SetMessage("Could not install the fuda command: " + err.Error()).Show()
	}
}

// linkCommand points link at the program in the app bundle. An app that runs from a DMG is on a
// read-only volume, and so is one that macOS started from its hidden translocation folder.
func linkCommand(program, link string, readOnly bool, elevate func(program, link string) error) error {
	if readOnly || strings.Contains(program, "/AppTranslocation/") {
		return errTemporaryApp
	}

	if _, err := os.Stat(program); err != nil {
		return err
	}

	_, err := os.Lstat(link)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}

	if err == nil {
		// Only a link into a fuda bundle is ours; one that no longer resolves was left by a moved app.
		target, _ := os.Readlink(link)
		if target == program {
			return nil
		}

		if !strings.HasSuffix(target, ".app/Contents/MacOS/"+commandName) {
			return errLinkTaken
		}
	}

	if createLink(program, link) == nil {
		return nil
	}

	return elevate(program, link)
}

func createLink(program, link string) error {
	if err := os.MkdirAll(filepath.Dir(link), 0o755); err != nil {
		return err
	}

	if err := os.Remove(link); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}

	return os.Symlink(program, link)
}

func linkAsAdministrator(program, link string) error {
	// The paths are arguments of the script, so no character in them is read as code.
	out, err := exec.Command("/usr/bin/osascript",
		"-e", "on run argv",
		"-e", `do shell script "mkdir -p " & quoted form of item 2 of argv & " && ln -sfn " & quoted form of item 1 of argv & " " & quoted form of item 3 of argv with administrator privileges`,
		"-e", "end run",
		program, filepath.Dir(link), link,
	).CombinedOutput()

	// -128 is AppleScript's "user cancelled".
	if err != nil && strings.Contains(string(out), "(-128)") {
		return errPromptCancelled
	}

	if err != nil {
		return fmt.Errorf("%w: %s", err, strings.TrimSpace(string(out)))
	}

	return nil
}
