package board

import (
	"context"
	"errors"
	"log/slog"
	"reflect"
	"sync/atomic"
	"testing"
	"time"
)

type fakeRepos map[string]map[string][]byte

type fakeSource struct{ files map[string][]byte }

func (f fakeSource) Head(context.Context, string) (string, error) { return "head", nil }

func (f fakeSource) Files(context.Context, string) (map[string]File, error) {
	return listed(f.files), nil
}

func listed(contents map[string][]byte) map[string]File {
	files := map[string]File{}
	for name, content := range contents {
		files[name] = NewFile(content)
	}
	return files
}

type missingSource struct{}

func (missingSource) Head(context.Context, string) (string, error) {
	return "", ErrNotFound
}

func (missingSource) Files(context.Context, string) (map[string]File, error) {
	return nil, ErrNotFound
}

func taskFile(id string) map[string][]byte {
	return map[string][]byte{"docs/board/tasks/" + id + ".md": []byte("---\nid: " + id + "\ntitle: " + id + "\nstatus: backlog\n---\n")}
}

func newTestRegistry(t *testing.T, repos fakeRepos) *Registry {
	t.Helper()
	return NewRegistry(slog.New(slog.DiscardHandler), func(id ID) (*Service, error) {
		files, ok := repos[id.Repo]
		if !ok {
			return nil, ErrNotFound
		}
		var source Source = fakeSource{files}
		if files == nil {
			source = missingSource{}
		}
		return NewService(source, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main", Origin: Origin{Path: id.Path()}}), nil
	}, nil, nil)
}

func TestTwoBoardsKeepTheirOwnTasks(t *testing.T) {
	boards := newTestRegistry(t, fakeRepos{"a/one": taskFile("ONE-1"), "a/two": taskFile("TWO-1")})

	one, err := boards.Get(context.Background(), ID{"github", "a/one"})
	if err != nil {
		t.Fatal(err)
	}
	two, err := boards.Get(context.Background(), ID{"github", "a/two"})
	if err != nil {
		t.Fatal(err)
	}

	viewOne, _ := one.Board()
	viewTwo, _ := two.Board()
	if len(viewOne.Cards) != 1 || viewOne.Cards[0].ID != "ONE-1" {
		t.Errorf("first board: %+v", viewOne.Cards)
	}
	if len(viewTwo.Cards) != 1 || viewTwo.Cards[0].ID != "TWO-1" {
		t.Errorf("second board: %+v", viewTwo.Cards)
	}
	if _, err := two.Task("ONE-1"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a task of the first board is visible in the second: %v", err)
	}
}

func TestGetReturnsTheSameServiceEachTime(t *testing.T) {
	boards := newTestRegistry(t, fakeRepos{"a/one": taskFile("ONE-1")})
	first, _ := boards.Get(context.Background(), ID{"github", "a/one"})
	second, _ := boards.Get(context.Background(), ID{"github", "a/one"})
	if first != second {
		t.Error("a Board was opened twice")
	}
}

func TestGetUnknownBoardIsNotFound(t *testing.T) {
	boards := newTestRegistry(t, fakeRepos{"a/gone": nil})
	for _, id := range []ID{
		{"github", "a/nothing"},
		{"github", "a/gone"},
		{"github", "../etc"},
		{"github", ""},
	} {
		if _, err := boards.Get(context.Background(), id); !errors.Is(err, ErrNotFound) {
			t.Errorf("%v: got %v, want not found", id, err)
		}
	}
}

type memberSource struct {
	fakeSource
	allowed string
}

func (m memberSource) Head(ctx context.Context, branch string) (string, error) {
	switch TokenFrom(ctx) {
	case "":
		return "", ErrUnauthorized
	case m.allowed:
		return m.fakeSource.Head(ctx, branch)
	}
	return "", ErrNotFound
}

func TestACachedBoardIsNotShownToSomeoneWithoutAccess(t *testing.T) {
	boards := NewRegistry(slog.New(slog.DiscardHandler), func(ID) (*Service, error) {
		source := memberSource{fakeSource{taskFile("ONE-1")}, "member"}
		return NewService(source, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main"}), nil
	}, nil, nil)
	id := ID{"github", "a/one"}

	if _, err := boards.Get(WithToken(context.Background(), "member"), id); err != nil {
		t.Fatal(err)
	}
	if _, err := boards.Get(WithToken(context.Background(), "stranger"), id); !errors.Is(err, ErrNotFound) {
		t.Errorf("stranger: got %v, want not found", err)
	}
	if _, err := boards.Get(context.Background(), id); !errors.Is(err, ErrUnauthorized) {
		t.Errorf("no token: got %v, want login required", err)
	}
}

type countingSource struct {
	heads atomic.Int32
	head  atomic.Value
}

func (c *countingSource) Head(context.Context, string) (string, error) {
	c.heads.Add(1)
	if h, ok := c.head.Load().(string); ok {
		return h, nil
	}
	return "one", nil
}

func (c *countingSource) Files(context.Context, string) (map[string]File, error) {
	return listed(taskFile("ONE-1")), nil
}

func TestPollReadsFilesOnlyWhenTheHeadMoved(t *testing.T) {
	source := &countingSource{}
	s := NewService(source, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main", Cooldown: time.Hour})
	ctx := context.Background()

	if err := s.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	first, _ := s.Board()
	if err := s.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	second, _ := s.Board()
	if first.Sync.Branch.SyncedAt != second.Sync.Branch.SyncedAt {
		t.Error("an unchanged head caused a read")
	}

	source.head.Store("two")
	if err := s.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	third, _ := s.Board()
	if third.Sync.Branch.SHA != "two" {
		t.Errorf("a moved head was not read: %+v", third.Sync.Branch)
	}
}

func emptyBoardService(files map[string][]byte) *Service {
	return NewService(fakeSource{files}, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main"})
}

func TestRepositoryWithoutTasksIsAnEmptyBoardWithDefaultStages(t *testing.T) {
	s := emptyBoardService(map[string][]byte{})
	if err := s.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}
	view, ok := s.Board()
	if !ok {
		t.Fatal("an empty repository must still give a board")
	}
	if len(view.Cards) != 0 || len(view.Problems) != 0 {
		t.Errorf("cards %d, problems %v", len(view.Cards), view.Problems)
	}
	want := []string{"backlog", "in-progress", "in-review", "merged", "testing", "validated", "done"}
	if got := columnIDs(view.Board); !reflect.DeepEqual(got, want) {
		t.Errorf("columns: got %v, want %v", got, want)
	}
}

func TestInvalidBoardConfigIsAProblemOnAnEmptyBoard(t *testing.T) {
	s := emptyBoardService(map[string][]byte{"docs/board/stages.md": []byte("---\nstages: [\n---\n")})
	if err := s.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}
	view, _ := s.Board()
	if len(view.Problems) != 1 || view.Problems[0].Path != "docs/board/stages.md" {
		t.Errorf("problems: %v", view.Problems)
	}
	if len(view.Columns) == 0 {
		t.Error("default stages must still apply")
	}
}

func TestAccessIsCheckedOncePerTokenInAFewSeconds(t *testing.T) {
	source := &countingSource{}
	boards := NewRegistry(slog.New(slog.DiscardHandler), func(ID) (*Service, error) {
		return NewService(source, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main", Cooldown: time.Hour}), nil
	}, nil, nil)
	now := time.Date(2026, 10, 9, 12, 0, 0, 0, time.UTC)
	boards.now = func() time.Time { return now }
	id := ID{HostGitHub, "a/one"}
	ann := WithToken(context.Background(), "ann")

	if _, err := boards.Get(ann, id); err != nil {
		t.Fatal(err)
	}
	opened := source.heads.Load()
	for range 3 {
		if _, err := boards.Get(ann, id); err != nil {
			t.Fatal(err)
		}
	}
	if got := source.heads.Load(); got != opened {
		t.Errorf("head checks within the window: %d more", got-opened)
	}

	if _, err := boards.Get(WithToken(context.Background(), "ben"), id); err != nil {
		t.Fatal(err)
	}
	if got := source.heads.Load(); got != opened+1 {
		t.Errorf("a second token is checked on its own: %d more, want 1", got-opened)
	}

	now = now.Add(gateTTL)
	if _, err := boards.Get(ann, id); err != nil {
		t.Fatal(err)
	}
	if got := source.heads.Load(); got != opened+2 {
		t.Errorf("head checks after the window: %d more, want 2", got-opened)
	}
}
