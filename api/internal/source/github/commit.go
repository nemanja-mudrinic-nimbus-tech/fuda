package github

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"path"

	"fuda/internal/board"
)

const commitAttempts = 4

type treeEntry struct {
	Path    string `json:"path"`
	Mode    string `json:"mode"`
	Type    string `json:"type"`
	SHA     string `json:"sha,omitempty"`
	Content string `json:"content,omitempty"`
}

func (s *Source) CommitFiles(ctx context.Context, branch, file string, content []byte, version, message string, added map[string][]byte) (string, error) {
	// base64 keeps the bytes of a text that is not valid UTF-8
	blob, err := s.post(ctx, "/repos/"+s.repo+"/git/blobs", map[string]string{"content": base64.StdEncoding.EncodeToString(content), "encoding": "base64"})
	if err != nil {
		return "", err
	}
	// another commit can reach the branch between reading its head and moving it
	for range commitAttempts {
		head, err := s.headAt(ctx, branch, file, version)
		if err != nil {
			return "", err
		}
		entries, err := s.treeEntries(ctx, head, file, blob, added)
		if err != nil {
			return "", err
		}
		commit, err := s.commitOn(ctx, head, message, entries)
		if err != nil {
			return "", err
		}
		moved, err := s.moveBranch(ctx, branch, commit)
		if err != nil {
			return "", err
		}
		if moved {
			return blob, nil
		}
	}
	return "", board.ErrStale
}

// headAt returns the head of the branch, where file still has to be at version.
func (s *Source) headAt(ctx context.Context, branch, file, version string) (string, error) {
	var ref struct {
		Object struct {
			SHA string `json:"sha"`
		} `json:"object"`
	}
	if err := s.getJSON(ctx, "/repos/"+s.repo+"/git/ref/heads/"+url.PathEscape(branch), &ref); err != nil {
		return "", err
	}
	_, current, err := s.ReadFile(ctx, ref.Object.SHA, file)
	if errors.Is(err, board.ErrNotFound) || (err == nil && current != version) {
		return "", board.ErrStale
	}
	return ref.Object.SHA, err
}

func (s *Source) treeEntries(ctx context.Context, head, file, blob string, added map[string][]byte) ([]treeEntry, error) {
	entries := []treeEntry{{Path: file, Mode: "100644", Type: "blob", SHA: blob}}
	for name, content := range added {
		kept, err := s.keeps(ctx, head, name)
		if err != nil {
			return nil, err
		}
		if !kept {
			entries = append(entries, treeEntry{Path: name, Mode: "100644", Type: "blob", Content: string(content)})
		}
	}
	return entries, nil
}

// keeps reports whether the repository has its own version of an added file: a .gitattributes can be edited by hand.
func (s *Source) keeps(ctx context.Context, head, name string) (bool, error) {
	if path.Base(name) != ".gitattributes" {
		return false, nil
	}
	_, _, err := s.ReadFile(ctx, head, name)
	if errors.Is(err, board.ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

func (s *Source) commitOn(ctx context.Context, head, message string, entries []treeEntry) (string, error) {
	repo := "/repos/" + s.repo
	var parent struct {
		Tree struct {
			SHA string `json:"sha"`
		} `json:"tree"`
	}
	if err := s.getJSON(ctx, repo+"/git/commits/"+head, &parent); err != nil {
		return "", err
	}
	tree, err := s.post(ctx, repo+"/git/trees", map[string]any{"base_tree": parent.Tree.SHA, "tree": entries})
	if err != nil {
		return "", err
	}
	return s.post(ctx, repo+"/git/commits", map[string]any{"message": message, "tree": tree, "parents": []string{head}})
}

// moveBranch reports false when another commit reached the branch first, so that the commit has to be made again.
func (s *Source) moveBranch(ctx context.Context, branch, commit string) (bool, error) {
	payload, err := json.Marshal(map[string]any{"sha": commit, "force": false})
	if err != nil {
		return false, err
	}
	res, err := s.exchange(ctx, http.MethodPatch, "/repos/"+s.repo+"/git/refs/heads/"+url.PathEscape(branch), "application/vnd.github+json", "", payload)
	if err != nil {
		return false, err
	}
	switch {
	case protectedBranch(res.status, res.body):
		return false, board.ErrProtectedBranch
	case res.status == http.StatusConflict, res.status == http.StatusUnprocessableEntity && bytes.Contains(res.body, []byte("not a fast forward")):
		return false, nil
	case res.status >= 300:
		return false, res.failure()
	}
	return true, nil
}

// post creates a Git object and returns its hash.
func (s *Source) post(ctx context.Context, apiPath string, body any) (string, error) {
	payload, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	res, err := s.exchange(ctx, http.MethodPost, apiPath, "application/vnd.github+json", "", payload)
	if err != nil {
		return "", err
	}
	if res.status >= 300 {
		return "", res.failure()
	}
	var out struct {
		SHA string `json:"sha"`
	}
	err = json.Unmarshal(res.body, &out)
	return out.SHA, err
}
