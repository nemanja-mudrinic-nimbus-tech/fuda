package localboard

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"fuda/internal/board"
	"fuda/internal/source/local"
)

func writeFiles(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		p := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}

		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func readFiles(t *testing.T, root string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := fs.WalkDir(os.DirFS(root), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}

		content, err := os.ReadFile(filepath.Join(root, p))
		files[p] = string(content)

		return err
	})
	if err != nil {
		t.Fatal(err)
	}

	return files
}

func openBoard(t *testing.T, root string) board.Board {
	t.Helper()
	service := board.NewService(local.New(root, board.DocsRoot, board.Dir, board.WorkBranch, false), board.Options{
		DocsRoot: board.DocsRoot, BoardDir: board.Dir, WorkBranch: board.WorkBranch,
	})
	if err := service.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}

	view, _ := service.Board()

	return view.Board
}

func TestCheckListsTheProblemsOfTheApp(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{
		"docs/board/people.md":    "---\npeople:\n  - id: ana\n    name: Ana\n---\n",
		"docs/board/stages.md":    "---\nstages: []\n---\n",
		"docs/board/tasks/T-1.md": "---\nid: T-1\ntitle: One\nstatus: nobody lists this\nowner: bob\ntester: cy\n---\n",
		"docs/board/tasks/T-2.md": "---\nid: T-2\nstatus: backlog\n---\n",
	})

	problems, err := Check(context.Background(), root)
	if err != nil {
		t.Fatal(err)
	}

	if want := openBoard(t, root).Problems; !reflect.DeepEqual(problems, want) {
		t.Errorf("check lists\n%v\nthe app\n%v", problems, want)
	}

	// stages.md, the missing title, the unlisted owner and tester; not the unlisted status.
	if len(problems) != 4 {
		t.Errorf("got %d problems: %v", len(problems), problems)
	}
}

func TestCheckNamesTheFilesOfAnOldBoardAsTheyAreOnDisk(t *testing.T) {
	root := t.TempDir()
	task := "---\nid: T-1\ntitle: One\nstatus: ready\n---\n"
	writeFiles(t, root, map[string]string{"tasks/T-1.md": task, "tasks/later/T-1.md": task})

	problems, err := Check(context.Background(), root)
	if err != nil {
		t.Fatal(err)
	}

	want := []board.Problem{{Path: "tasks/later/T-1.md", Reason: "duplicate id T-1 (also in tasks/T-1.md)"}}
	if !reflect.DeepEqual(problems, want) {
		t.Errorf("got %v", problems)
	}
}

func TestCheckKnowsAnOldBoardByItsArchiveAlone(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{
		"tasks/.gitkeep": "",
		"archive/T-1.md": "---\nid: T-1\ntitle: One\nstatus: done\ndone: 2000-01-01\n---\n",
	})

	if _, err := Check(context.Background(), root); err != nil {
		t.Errorf("got %v", err)
	}
}

func TestCheckNeedsABoard(t *testing.T) {
	root := t.TempDir()
	writeFiles(t, root, map[string]string{"docs/readme.md": "# Not a Board\n"})
	code := t.TempDir()
	writeFiles(t, code, map[string]string{"tasks/build.go": "package tasks\n"})

	for _, folder := range []string{root, code, filepath.Join(root, "missing")} {
		if _, err := Check(context.Background(), folder); !errors.Is(err, ErrNoBoard) {
			t.Errorf("%s: got %v", folder, err)
		}
	}
}
