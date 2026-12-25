package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func bundledProgram(t *testing.T, app string) string {
	t.Helper()
	program := filepath.Join(t.TempDir(), app, "Contents", "MacOS", "fuda")
	if err := os.MkdirAll(filepath.Dir(program), 0o755); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(program, nil, 0o755); err != nil {
		t.Fatal(err)
	}

	return program
}

func noPassword(t *testing.T) func(string, string) error {
	return func(string, string) error {
		t.Error("asked for a password")

		return nil
	}
}

func TestLinkCommandCreatesTheLinkAndFollowsAMovedApp(t *testing.T) {
	link := filepath.Join(t.TempDir(), "bin", "fuda")
	for _, program := range []string{bundledProgram(t, "fuda.app"), bundledProgram(t, "fuda 2.app")} {
		if err := linkCommand(program, link, false, noPassword(t)); err != nil {
			t.Fatal(err)
		}

		if target, _ := os.Readlink(link); target != program {
			t.Errorf("the link points to %q, want %q", target, program)
		}
	}
}

func TestLinkCommandLeavesWhatBelongsToSomethingElse(t *testing.T) {
	program := bundledProgram(t, "fuda.app")
	dir := t.TempDir()
	file := filepath.Join(dir, "file")
	if err := os.WriteFile(file, []byte("mine"), 0o755); err != nil {
		t.Fatal(err)
	}

	link := filepath.Join(dir, "link")
	if err := os.Symlink("/opt/other/fuda", link); err != nil {
		t.Fatal(err)
	}

	for _, taken := range []string{file, link} {
		if err := linkCommand(program, taken, false, noPassword(t)); !errors.Is(err, errLinkTaken) {
			t.Errorf("%s: got %v", taken, err)
		}
	}

	if content, _ := os.ReadFile(file); string(content) != "mine" {
		t.Error("the file was replaced")
	}

	if target, _ := os.Readlink(link); target != "/opt/other/fuda" {
		t.Error("the link was replaced")
	}
}

func TestLinkCommandRefusesATemporaryApp(t *testing.T) {
	link := filepath.Join(t.TempDir(), "fuda")
	for _, tt := range []struct {
		program  string
		readOnly bool
	}{
		{program: bundledProgram(t, "fuda.app"), readOnly: true},
		{program: bundledProgram(t, "AppTranslocation/X/d/fuda.app")},
	} {
		if err := linkCommand(tt.program, link, tt.readOnly, noPassword(t)); !errors.Is(err, errTemporaryApp) {
			t.Errorf("%s: got %v", tt.program, err)
		}
	}

	if _, err := os.Lstat(link); !os.IsNotExist(err) {
		t.Error("a link was created")
	}
}

func TestLinkCommandAsksForAPasswordWhenTheLinkCannotBeCreated(t *testing.T) {
	dir := t.TempDir()
	if err := os.Chmod(dir, 0o555); err != nil {
		t.Fatal(err)
	}

	if os.WriteFile(filepath.Join(dir, "probe"), nil, 0o600) == nil {
		t.Skip("this user writes into read-only folders")
	}

	err := linkCommand(bundledProgram(t, "fuda.app"), filepath.Join(dir, "fuda"), false, func(string, string) error {
		return errPromptCancelled
	})
	if !errors.Is(err, errPromptCancelled) {
		t.Errorf("got %v", err)
	}
}
