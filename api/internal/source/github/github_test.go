package github

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"fuda/internal/board"
)

func serve(t *testing.T, handler http.HandlerFunc) *Source {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	s := New("o/fuda-x", "docs")
	s.base = server.URL
	s.client = server.Client()
	return s
}

func TestListBoardsKeepsOnlyFudaRepositories(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer user-token" {
			t.Errorf("authorization: %q", r.Header.Get("Authorization"))
		}
		_, _ = w.Write([]byte(`[{"full_name":"o/fuda-tasks","name":"fuda-tasks"},{"full_name":"o/api","name":"api"},{"full_name":"o/not-fuda-x","name":"not-fuda-x"}]`))
	})
	got, err := s.listBoards(board.WithToken(context.Background(), "user-token"), nil)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got, []string{"o/fuda-tasks"}) {
		t.Errorf("got %v", got)
	}
}

func TestListBoardsFollowsPages(t *testing.T) {
	pages := 0
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		pages++
		if r.URL.Query().Get("page") == "1" {
			body := "["
			for i := range 100 {
				if i > 0 {
					body += ","
				}
				body += `{"full_name":"o/other","name":"other"}`
			}
			_, _ = w.Write([]byte(body + "]"))
			return
		}
		_, _ = w.Write([]byte(`[{"full_name":"o/fuda-late","name":"fuda-late"}]`))
	})
	got, err := s.listBoards(board.WithToken(context.Background(), "t"), nil)
	if err != nil || !slices.Equal(got, []string{"o/fuda-late"}) || pages != 2 {
		t.Errorf("got %v, %v after %d pages", got, err, pages)
	}
}

func TestHostRefusalsBecomeBoardErrors(t *testing.T) {
	status := http.StatusUnauthorized
	s := serve(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) })
	ctx := board.WithToken(context.Background(), "t")

	if _, err := s.Head(ctx, "develop"); !errors.Is(err, board.ErrUnauthorized) {
		t.Errorf("401: %v", err)
	}
	status = http.StatusForbidden
	if _, err := s.Head(ctx, "develop"); !errors.Is(err, board.ErrForbidden) {
		t.Errorf("403: %v", err)
	}
	status = http.StatusNotFound
	if _, err := s.Head(ctx, "main"); !errors.Is(err, board.ErrNotFound) {
		t.Errorf("404: %v", err)
	}
	if _, err := s.Head(context.Background(), "develop"); !errors.Is(err, board.ErrUnauthorized) {
		t.Errorf("no token: %v", err)
	}
}

func TestARateLimitIsNotARefusal(t *testing.T) {
	for _, answer := range []struct{ header, value, body string }{
		{header: "X-RateLimit-Remaining", value: "0"},
		{header: "Retry-After", value: "60"},
		{body: `{"message":"You have exceeded a secondary rate limit."}`},
	} {
		s := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			if answer.header != "" {
				w.Header().Set(answer.header, answer.value)
			}
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(answer.body))
		})
		_, err := s.Head(board.WithToken(context.Background(), "t"), "main")
		if err == nil || errors.Is(err, board.ErrForbidden) {
			t.Errorf("%+v: %v", answer, err)
		}
	}
}

func TestHeadAsksWithTheLastETag(t *testing.T) {
	calls := 0
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("If-None-Match") == `"v1"` {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		w.Header().Set("ETag", `"v1"`)
		_, _ = w.Write([]byte(`{"commit":{"sha":"abc"}}`))
	})
	ctx := board.WithToken(context.Background(), "t")
	for range 2 {
		sha, err := s.Head(ctx, "develop")
		if err != nil || sha != "abc" {
			t.Fatalf("got %q, %v", sha, err)
		}
	}
	if calls != 2 {
		t.Errorf("calls: %d", calls)
	}
}

func repositoryWithoutBranch(exists bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/repos/o/fuda-x" && exists {
			_, _ = w.Write([]byte(`{"full_name":"o/fuda-x"}`))
			return
		}
		http.NotFound(w, r)
	}
}

func TestMissingBranchOnAReadableRepositoryIsReportedAsMissing(t *testing.T) {
	s := serve(t, repositoryWithoutBranch(true))
	ctx := board.WithToken(context.Background(), "t")
	if _, err := s.Head(ctx, "main"); !errors.Is(err, board.ErrBranchMissing) {
		t.Fatalf("head: %v", err)
	}
	files, err := s.Files(ctx, "main")
	if err != nil || len(files) != 0 {
		t.Fatalf("files: %v, %v", files, err)
	}
}

func TestMissingRepositoryStaysMissing(t *testing.T) {
	s := serve(t, repositoryWithoutBranch(false))
	ctx := board.WithToken(context.Background(), "t")
	if _, err := s.Head(ctx, "main"); !errors.Is(err, board.ErrNotFound) {
		t.Fatalf("head: %v", err)
	}
}

func TestAppInstalledReadsTheInstallationCount(t *testing.T) {
	for _, tc := range []struct {
		name   string
		status int
		body   string
		want   bool
		failed bool
	}{
		{"installed", 200, `{"total_count":2,"installations":[{"id":1}]}`, true, false},
		{"not installed", 200, `{"total_count":0,"installations":[]}`, false, false},
		{"call failed", 500, `boom`, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := serve(t, func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/user/installations" || r.Header.Get("Authorization") != "Bearer user-token" {
					t.Errorf("request: %s, %q", r.URL.Path, r.Header.Get("Authorization"))
				}
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			})
			got, err := s.appInstalled(board.WithToken(context.Background(), "user-token"))
			if got != tc.want || (err != nil) != tc.failed {
				t.Errorf("got %v, %v", got, err)
			}
		})
	}
}

func TestWriteFileReportsAProtectedBranch(t *testing.T) {
	for _, tc := range []struct {
		status int
		body   string
	}{
		{http.StatusForbidden, `{"message":"Protected branch update failed for refs/heads/main."}`},
		{http.StatusConflict, `{"message":"Repository rule violations found\n\nChanges must be made through a pull request."}`},
	} {
		s := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(tc.status)
			_, _ = w.Write([]byte(tc.body))
		})
		_, err := s.WriteFile(board.WithToken(context.Background(), "t"), "main", "docs/a.md", []byte("x"), "sha", "m")
		if !errors.Is(err, board.ErrProtectedBranch) {
			t.Errorf("%d: %v", tc.status, err)
		}
	}
}

func TestWriteFileKeepsAStaleShaApart(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"message":"docs/a.md does not match abc"}`))
	})
	_, err := s.WriteFile(board.WithToken(context.Background(), "t"), "main", "docs/a.md", []byte("x"), "sha", "m")
	if !errors.Is(err, board.ErrStale) {
		t.Errorf("%v", err)
	}
}

func TestWriteFileReturnsTheNewBlobSha(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"content":{"sha":"new-sha"},"commit":{"sha":"commit-sha"}}`))
	})
	got, err := s.WriteFile(board.WithToken(context.Background(), "t"), "main", "docs/a.md", []byte("x"), "sha", "m")
	if err != nil || got != "new-sha" {
		t.Errorf("got %q, %v", got, err)
	}
}

func TestViewerLoginAndPullRequestAuthors(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/user":
			_, _ = w.Write([]byte(`{"login":"ann-gh"}`))
		case "/repos/o/app/pulls":
			_, _ = w.Write([]byte(`[{"number":3,"title":"T-1","head":{"ref":"t-1"},"user":{"login":"ben-gh"}}]`))
		default:
			t.Errorf("unexpected %s", r.URL.Path)
		}
	})
	ctx := board.WithToken(context.Background(), "user-token")

	login, err := s.ViewerLogin(ctx)
	if err != nil || login != "ann-gh" {
		t.Errorf("login: %q, %v", login, err)
	}
	pulls, err := s.OpenPRs(ctx, "o/app")
	if err != nil || len(pulls) != 1 || pulls[0].Author != "ben-gh" {
		t.Errorf("pulls: %+v, %v", pulls, err)
	}
}

func TestListBoardsAddsTheListedRepositories(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`[{"full_name":"o/fuda-tasks","name":"fuda-tasks"},{"full_name":"o/activity-tracker","name":"activity-tracker"},{"full_name":"o/api","name":"api"}]`))
	})
	tests := []struct {
		name   string
		listed []string
		want   []string
	}{
		{"prefix only", nil, []string{"o/fuda-tasks"}},
		{"listed", []string{"o/activity-tracker"}, []string{"o/fuda-tasks", "o/activity-tracker"}},
		{"case ignored", []string{"O/Activity-Tracker"}, []string{"o/fuda-tasks", "o/activity-tracker"}},
		{"prefix and listed once", []string{"o/fuda-tasks"}, []string{"o/fuda-tasks"}},
		{"listed but not returned", []string{"o/secret"}, []string{"o/fuda-tasks"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := s.listBoards(board.WithToken(context.Background(), "t"), tt.listed)
			if err != nil || !slices.Equal(got, tt.want) {
				t.Errorf("got %v, %v, want %v", got, err, tt.want)
			}
		})
	}
}
