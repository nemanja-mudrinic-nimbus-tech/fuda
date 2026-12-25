package main

import (
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func fuda(answers string, interactive bool, args ...string) (int, string) {
	var out strings.Builder
	code := run(args, terminal{in: strings.NewReader(answers), out: &out, errOut: &out, interactive: interactive})

	return code, out.String()
}

func write(t *testing.T, root, name, content string) {
	t.Helper()
	p := filepath.Join(root, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func entries(t *testing.T, root string) []os.DirEntry {
	t.Helper()
	found, err := os.ReadDir(root)
	if err != nil {
		t.Fatal(err)
	}

	return found
}

func TestCheckExitCodes(t *testing.T) {
	root := t.TempDir()
	if code, out := fuda("", false, "check", root); code != 2 {
		t.Errorf("no Board: %d %s", code, out)
	}

	write(t, root, "docs/board/tasks/T-1.md", "---\nid: T-1\ntitle: One\nstatus: backlog\n---\n")
	if code, out := fuda("", false, "check", root); code != 0 {
		t.Errorf("no Problems: %d %s", code, out)
	}

	write(t, root, "docs/board/tasks/T-2.md", "no frontmatter\n")
	code, out := fuda("", false, "check", root)
	if code != 1 || !strings.Contains(out, "docs/board/tasks/T-2.md: no frontmatter") {
		t.Errorf("Problems: %d %s", code, out)
	}
}

func TestInitWritesNothingWhenNobodyAnswers(t *testing.T) {
	for _, interactive := range []bool{false, true} {
		root := t.TempDir()
		code, out := fuda("", interactive, "init", root)
		if code == 0 || !strings.Contains(out, "--prefix") || len(entries(t, root)) != 0 {
			t.Errorf("interactive %v: %d %s", interactive, code, out)
		}
	}
}

func TestInitTakesThePrefixFromTheAnswerOrTheFlag(t *testing.T) {
	for _, tt := range []struct {
		answers string
		args    []string
	}{
		{answers: "\nF1\nFU\n"},
		{args: []string{"--prefix", "FU"}},
	} {
		root := t.TempDir()
		code, out := fuda(tt.answers, tt.answers != "", append([]string{"init", root}, tt.args...)...)
		if _, err := os.Stat(filepath.Join(root, "docs/board/tasks/FU-1-first-tasks.md")); code != 0 || err != nil {
			t.Errorf("%v: %d %s", tt, code, out)
		}
	}
}

func TestInitMovesOnlyAfterAYes(t *testing.T) {
	task := "---\nid: T-1\ntitle: One\nstatus: backlog\n---\n"
	for _, tt := range []struct {
		name, answers string
		interactive   bool
		args          []string
		moved         bool
	}{
		{name: "no", answers: "n\n", interactive: true},
		{name: "just enter", answers: "\n", interactive: true},
		{name: "no terminal", answers: "y\n"},
		{name: "yes", answers: "y\n", interactive: true, moved: true},
		{name: "--move", args: []string{"--move"}, moved: true},
	} {
		root := t.TempDir()
		write(t, root, "tasks/T-1.md", task)
		code, out := fuda(tt.answers, tt.interactive, append([]string{"init", root}, tt.args...)...)
		_, err := os.Stat(filepath.Join(root, "docs/board/tasks/T-1.md"))
		switch {
		case tt.moved && (code != 0 || err != nil):
			t.Errorf("%s: not moved: %d %s", tt.name, code, out)
		case !tt.moved && (code == 0 || len(entries(t, root)) != 1):
			t.Errorf("%s: something was written: %d %s", tt.name, code, out)
		}
	}
}

func TestNoCommandPrintsHelp(t *testing.T) {
	var out strings.Builder
	if code := run(nil, terminal{out: &out, errOut: io.Discard}); code != 0 || !strings.Contains(out.String(), "fuda check [folder]") {
		t.Errorf("%d %s", code, out.String())
	}
}
