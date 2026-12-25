package github

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"

	"fuda/internal/board"
)

func serveLFS(t *testing.T, handler http.HandlerFunc) *Source {
	t.Helper()
	s := serve(t, handler)
	s.web = s.base + "/"
	s.transfers = s.client
	return s
}

func TestTheLoginTokenDoesNotReachTheStorageAddress(t *testing.T) {
	var server *Source
	server = serveLFS(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/storage" {
			if r.Header.Get("Authorization") != "" {
				t.Errorf("the storage got %q", r.Header.Get("Authorization"))
			}
			_, _ = w.Write([]byte("movie"))
			return
		}
		user, password, _ := r.BasicAuth()
		if r.URL.Path != "/o/fuda-x.git/info/lfs/objects/batch" || user == "" || password != "user-token" {
			t.Errorf("batch at %s with %q", r.URL.Path, password)
		}
		_, _ = w.Write([]byte(`{"objects":[{"oid":"a","actions":{"download":{"href":"` + server.base + `/storage"}}}]}`))
	})
	body, err := server.OpenLFS(board.WithToken(context.Background(), "user-token"), board.LFSObject{OID: "a", Size: 5})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = body.Close() }()
	if got, _ := io.ReadAll(body); string(got) != "movie" {
		t.Errorf("got %q", got)
	}
}

func TestLFSRefusalsSayWhy(t *testing.T) {
	for name, tc := range map[string]struct {
		status int
		body   string
		want   error
	}{
		"missing file": {http.StatusOK, `{"objects":[{"oid":"a","error":{"code":404,"message":"Object does not exist on the server"}}]}`, board.ErrNotFound},
		"data quota":   {http.StatusForbidden, `{"message":"This repository is over its data quota."}`, board.ErrQuota},
		"budget":       {http.StatusForbidden, `{"message":"This repository exceeded its LFS budget."}`, board.ErrQuota},
		"no access":    {http.StatusForbidden, `{"message":"Bad credentials"}`, board.ErrForbidden},
	} {
		s := serveLFS(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(tc.status)
			_, _ = w.Write([]byte(tc.body))
		})
		_, err := s.OpenLFS(board.WithToken(context.Background(), "t"), board.LFSObject{OID: "a", Size: 5})
		if !errors.Is(err, tc.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

type gitData struct {
	t *testing.T
	// how often the branch moves on before the ref can follow
	races   int
	version string
	trees   [][]treeEntry
	updates int
}

func (g *gitData) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	answer := func(v any) { _ = json.NewEncoder(w).Encode(v) }
	switch path := strings.TrimPrefix(r.URL.Path, "/repos/o/fuda-x"); {
	case path == "/git/blobs":
		answer(map[string]string{"sha": "new-blob"})
	case path == "/git/ref/heads/main":
		answer(map[string]any{"object": map[string]string{"sha": "head"}})
	case path == "/contents/docs/a.md":
		answer(map[string]string{"sha": g.version, "encoding": "base64", "content": base64.StdEncoding.EncodeToString([]byte("old"))})
	case path == "/contents/docs/board/media/.gitattributes":
		w.WriteHeader(http.StatusNotFound)
	case path == "/git/commits/head":
		answer(map[string]any{"tree": map[string]string{"sha": "tree"}})
	case path == "/git/trees":
		var body struct {
			Tree []treeEntry `json:"tree"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			g.t.Error(err)
		}
		g.trees = append(g.trees, body.Tree)
		answer(map[string]string{"sha": "tree2"})
	case path == "/git/commits":
		answer(map[string]string{"sha": "commit"})
	case path == "/git/refs/heads/main" && r.Method == http.MethodPatch:
		body, _ := io.ReadAll(r.Body)
		if strings.Contains(string(body), `"force":true`) {
			g.t.Error("forced")
		}
		g.updates++
		if g.updates <= g.races {
			w.WriteHeader(http.StatusUnprocessableEntity)
			_, _ = w.Write([]byte(`{"message":"Update is not a fast forward"}`))
			return
		}
		answer(map[string]any{})
	default:
		g.t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		w.WriteHeader(http.StatusInternalServerError)
	}
}

func commitFiles(t *testing.T, g *gitData) (string, error) {
	t.Helper()
	s := serve(t, g.ServeHTTP)
	return s.CommitFiles(board.WithToken(context.Background(), "t"), "main", "docs/a.md", []byte("new"), "v1", "Edit", map[string][]byte{
		"docs/board/media/.gitattributes": []byte("rules"),
		"docs/board/media/x.png":          []byte("pointer"),
	})
}

func TestCommitFilesWritesOneCommitAndTriesAgainWhenTheBranchMoved(t *testing.T) {
	g := &gitData{t: t, version: "v1", races: 1}
	version, err := commitFiles(t, g)
	if err != nil || version != "new-blob" || g.updates != 2 {
		t.Fatalf("version %q, %v after %d updates", version, err, g.updates)
	}
	var paths []string
	for _, e := range g.trees[0] {
		paths = append(paths, e.Path)
	}
	slices.Sort(paths)
	if want := []string{"docs/a.md", "docs/board/media/.gitattributes", "docs/board/media/x.png"}; !slices.Equal(paths, want) {
		t.Errorf("tree has %v", paths)
	}
}

func TestCommitFilesIsStaleWhenTheFileChanged(t *testing.T) {
	g := &gitData{t: t, version: "v2"}
	if _, err := commitFiles(t, g); !errors.Is(err, board.ErrStale) || g.updates != 0 {
		t.Fatalf("%v after %d updates", err, g.updates)
	}
}
