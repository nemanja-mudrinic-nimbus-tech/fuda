package localboard

import (
	"context"
	"maps"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

var today = time.Date(2026, 10, 5, 12, 0, 0, 0, time.UTC)

func apply(t *testing.T, root, prefix string, people, repos []string) []Change {
	t.Helper()
	plan, err := Prepare(root, people, repos)
	if err != nil {
		t.Fatal(err)
	}

	changes, err := plan.Apply(prefix, today)
	if err != nil {
		t.Fatal(err)
	}

	return changes
}

func TestInitMakesABoardWithoutProblemsAndASecondRunChangesNothing(t *testing.T) {
	root := t.TempDir()
	// A code repository: its own files and a folder that is only named tasks/.
	writeFiles(t, root, map[string]string{"main.go": "package main\n", "tasks/build.go": "package tasks\n", "tasks/README.md": "# Jobs\n"})

	apply(t, root, "AB", []string{"ana, Ana: the first, ana-gh", "bo,Bo"}, []string{"acme/app", "acme/web"})

	if problems := openBoard(t, root).Problems; len(problems) != 0 {
		t.Fatalf("problems: %v", problems)
	}

	first := readFiles(t, root)
	if got := first["docs/board/stages.md"]; !strings.Contains(got, "\nformat: 0.3\nprefix: AB\n") {
		t.Errorf("stages.md of a new Board: %q", got)
	}

	want := []string{
		".claude/skills/fuda-tasks/SKILL.md", "docs/board/TASKS.md", "docs/board/people.md", "docs/board/repos.md",
		"docs/board/stages.md", "docs/board/tasks/AB-1-first-tasks.md", "main.go", "tasks/README.md", "tasks/build.go",
	}
	if got := slices.Sorted(maps.Keys(first)); !slices.Equal(got, want) {
		t.Fatalf("files: %v", got)
	}

	plan, err := Prepare(root, []string{"cy, Cy"}, nil)
	if err != nil {
		t.Fatal(err)
	}

	if plan.NeedsPrefix {
		t.Error("a Board with Tasks asks for a prefix")
	}

	changes, err := plan.Apply("", today)
	if err != nil {
		t.Fatal(err)
	}

	for _, c := range changes {
		if c.Action != Kept {
			t.Errorf("second run: %v", c)
		}
	}

	if !reflect.DeepEqual(readFiles(t, root), first) {
		t.Error("the second run changed files")
	}
}

func TestInitStatesFormat03ForABoardThatAlreadyHasTasks(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"docs/board/tasks/T-1.md": "---\nid: T-1\ntitle: One\nstatus: ready\n---\n"})

	apply(t, root, "", nil, nil)

	// A literal: these Tasks are in 0.3 even after a new Board starts in a newer format.
	if got := readFiles(t, root)["docs/board/stages.md"]; !strings.Contains(got, "\nformat: 0.3\n") {
		t.Errorf("stages.md: %q", got)
	}
}

func TestInitWritesThePrefixOnlyWhenEveryTaskSharesIt(t *testing.T) {
	for archived, want := range map[string]string{
		"T-2":   "\nprefix: T\n",
		"OLD-2": "",
	} {
		root := t.TempDir()
		writeFiles(t, root, map[string]string{
			"docs/board/tasks/T-1.md":                "---\nid: T-1\ntitle: One\nstatus: ready\n---\n",
			"docs/board/archive/" + archived + ".md": "---\nid: " + archived + "\ntitle: Two\nstatus: done\n---\n",
		})

		apply(t, root, "", nil, nil)

		got := readFiles(t, root)["docs/board/stages.md"]
		if want == "" && strings.Contains(got, "prefix:") || !strings.Contains(got, want) {
			t.Errorf("archived %s: stages.md: %q", archived, got)
		}
	}
}

func TestInitKeepsAnArchivedOnlyBoardWithoutAFirstTask(t *testing.T) {
	for _, code := range []map[string]string{nil, {"tasks/build.go": "package tasks\n"}} {
		root := t.TempDir()
		writeFiles(t, root, map[string]string{"docs/board/archive/T-1.md": "---\nid: T-1\ntitle: Old\nstatus: done\n---\n"})
		writeFiles(t, root, code)

		plan, err := Prepare(root, nil, nil)
		if err != nil {
			t.Fatal(err)
		}

		if plan.NeedsPrefix {
			t.Error("asks for a prefix, which would give T-1 twice")
		}

		if _, err := plan.Apply("", today); err != nil {
			t.Fatal(err)
		}

		if problems, err := Check(context.Background(), root); err != nil || len(problems) != 0 {
			t.Errorf("code %v: check: %v %v", code, problems, err)
		}
	}
}

func TestPrepareRefusesABoardWhoseTasksCannotBeRead(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"docs/board/tasks/T-1.md": "---\nid: [\n---\n"})

	if _, err := Prepare(root, nil, nil); err == nil || !strings.Contains(err.Error(), "fuda check") {
		t.Errorf("got %v", err)
	}
}

var oldBoard = map[string]string{
	"tasks/T-1.md":         "---\r\nid: T-1\r\ntitle: One\r\nstatus: ready\r\nowner: ana\r\n---\r\n",
	"tasks/login/T-2.md":   "---\nid: T-2\ntitle: Two\nstatus: ready\n---\n",
	"tasks/login/a.png":    "png",
	"archive/T-3.md":       "---\nid: T-3\ntitle: Three\nstatus: done\ndone: 2026-10-01\n---\n",
	"stages.md":            "---\nstages:\n  - name: Ready\n    status: [ready]\n---\n",
	"people.md":            "---\npeople:\n  - id: ana\n    name: Ana\n---\n",
	"WORKFLOW.md":          "# Rules\n",
	"media/a.png":          "png",
	"media/.gitattributes": "* filter=lfs diff=lfs merge=lfs -text\n",
	"tasks/T-4.md":         "---\nid: T-4\ntitle: Four\nstatus: ready\n---\n![shot](../media/a.png)\n",
	"README.md":            "# Board\n",
	"docs/board/notes.md":  "# Already here\n",
}

func TestInitMovesAnOldBoard(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, oldBoard)
	before := openBoard(t, root)

	apply(t, root, "", nil, nil)

	after := openBoard(t, root)
	if !reflect.DeepEqual(after.Columns, before.Columns) || !reflect.DeepEqual(after.Cards, before.Cards) ||
		!reflect.DeepEqual(after.Facets, before.Facets) || len(after.Problems) != 0 {
		t.Errorf("the Board changed:\n%+v\n%+v", before, after)
	}

	files := readFiles(t, root)
	for name, content := range oldBoard {
		moved := name
		if name != "README.md" && !strings.HasPrefix(name, "docs/") {
			moved = "docs/board/" + name
		}

		if files[moved] != content {
			t.Errorf("%s is not at %s with the same text", name, moved)
		}
	}

	for _, gone := range []string{"tasks", "archive"} {
		if _, err := os.Stat(root + "/" + gone); !os.IsNotExist(err) {
			t.Errorf("%s/ is still at the top", gone)
		}
	}
}

func TestInitFinishesAnInterruptedMove(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, oldBoard)
	before := openBoard(t, root)

	if err := os.Rename(root+"/stages.md", root+"/docs/board/stages.md"); err != nil {
		t.Fatal(err)
	}

	apply(t, root, "", nil, nil)

	after := openBoard(t, root)
	if !reflect.DeepEqual(after.Columns, before.Columns) || !reflect.DeepEqual(after.Cards, before.Cards) {
		t.Errorf("the Board changed:\n%+v\n%+v", before, after)
	}

	if got := readFiles(t, root)["docs/board/stages.md"]; got != oldBoard["stages.md"] {
		t.Errorf("stages.md: %q", got)
	}
}

func TestInitMovesNothingWhenAFileIsInTheWay(t *testing.T) {
	for taken, named := range map[string]string{
		"docs/board/people.md":      "docs/board/people.md",
		"docs/board/archive/T-9.md": "docs/board/archive",
	} {
		root := t.TempDir()
		writeFiles(t, root, oldBoard)
		writeFiles(t, root, map[string]string{taken: "mine\n"})
		before := readFiles(t, root)

		_, err := Prepare(root, nil, nil)
		if err == nil || !strings.Contains(err.Error(), named+" already exists") {
			t.Errorf("%s: got %v", taken, err)
		}

		if !reflect.DeepEqual(readFiles(t, root), before) {
			t.Errorf("%s: files changed", taken)
		}
	}
}

func TestPrepareRefusesValuesThatWouldMakeAnInvalidFile(t *testing.T) {
	for _, tt := range []struct{ people, repos []string }{
		{people: []string{"ana"}},
		{people: []string{"ana, Ana", "ANA, Other"}},
		{repos: []string{"app"}},
	} {
		if _, err := Prepare(t.TempDir(), tt.people, tt.repos); err == nil {
			t.Errorf("%v was accepted", tt)
		}
	}
}
