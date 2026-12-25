package github

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"

	"fuda/internal/board"
)

const (
	webBase  = "https://github.com/"
	lfsMedia = "application/vnd.git-lfs+json"
)

// files can take longer than an API call may, so only the wait for an answer is limited
func newTransferClient() *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.ResponseHeaderTimeout = time.Minute
	return &http.Client{Transport: transport}
}

type lfsAction struct {
	Href   string            `json:"href"`
	Header map[string]string `json:"header"`
}

type lfsAnswer struct {
	OID     string               `json:"oid"`
	Actions map[string]lfsAction `json:"actions"`
	Error   *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func (s *Source) batch(ctx context.Context, operation string, objects []board.LFSObject) ([]lfsAnswer, error) {
	token := board.TokenFrom(ctx)
	if token == "" {
		return nil, board.ErrUnauthorized
	}
	payload, err := json.Marshal(map[string]any{"operation": operation, "transfers": []string{"basic"}, "objects": objects})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.web+s.repo+".git/info/lfs/objects/batch", bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth("x-access-token", token)
	req.Header.Set("Accept", lfsMedia)
	req.Header.Set("Content-Type", lfsMedia)
	res, err := s.client.Do(req)
	if err != nil {
		return nil, offline(err)
	}
	defer func() { _ = res.Body.Close() }()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, offline(err)
	}
	if res.StatusCode >= 300 {
		return nil, lfsFailure(res.StatusCode, res.Header, body)
	}
	var out struct {
		Objects []lfsAnswer `json:"objects"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, err
	}
	for _, o := range out.Objects {
		if o.Error != nil {
			return out.Objects, lfsFailure(o.Error.Code, nil, []byte(o.Error.Message))
		}
	}
	if len(out.Objects) != len(objects) {
		return nil, fmt.Errorf("github lfs: asked for %d objects, got %d", len(objects), len(out.Objects))
	}
	return out.Objects, nil
}

func offline(err error) error {
	if errors.Is(err, context.Canceled) {
		return err
	}
	return fmt.Errorf("%w: %w", board.ErrOffline, err)
}

func lfsFailure(status int, header http.Header, body []byte) error {
	failure := fmt.Errorf("github lfs: status %d: %s", status, truncate(body))
	text := strings.ToLower(string(body))
	switch {
	// GitHub words a used-up quota as a data quota or as a budget
	case status == http.StatusInsufficientStorage, status == 509,
		status != http.StatusTooManyRequests && (strings.Contains(text, "quota") || strings.Contains(text, "budget")):
		return fmt.Errorf("%w: %w", board.ErrQuota, failure)
	case status == http.StatusUnauthorized:
		return board.ErrUnauthorized
	case status == http.StatusNotFound:
		return fmt.Errorf("%w: %w", board.ErrNotFound, failure)
	case status == http.StatusForbidden && !rateLimited(header, body):
		return fmt.Errorf("%w: %w", board.ErrForbidden, failure)
	}
	return failure
}

// The action carries its own authorization: the login token must not reach the storage address.
func (s *Source) transfer(ctx context.Context, method string, action lfsAction, contentType string, content []byte) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, method, action.Href, bytes.NewReader(content))
	if err != nil {
		return nil, err
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for name, value := range action.Header {
		req.Header.Set(name, value)
	}
	res, err := s.transfers.Do(req)
	if err != nil {
		// the error names the signed address, which grants access on its own
		var urlError *url.Error
		if errors.As(err, &urlError) {
			err = urlError.Err
		}
		return nil, offline(err)
	}
	if res.StatusCode >= 300 {
		defer func() { _ = res.Body.Close() }()
		body, _ := io.ReadAll(io.LimitReader(res.Body, 4<<10))
		return nil, fmt.Errorf("github lfs transfer: status %d: %s", res.StatusCode, truncate(body))
	}
	return res, nil
}

func (s *Source) OpenLFS(ctx context.Context, object board.LFSObject) (io.ReadCloser, error) {
	answers, err := s.batch(ctx, "download", []board.LFSObject{object})
	if err != nil {
		return nil, err
	}
	action, ok := answers[0].Actions["download"]
	if !ok {
		return nil, board.ErrNotFound
	}
	res, err := s.transfer(ctx, http.MethodGet, action, "", nil)
	if err != nil {
		return nil, err
	}
	return res.Body, nil
}

func (s *Source) UploadLFS(ctx context.Context, object board.LFSObject, content []byte) error {
	answers, err := s.batch(ctx, "upload", []board.LFSObject{object})
	if err != nil {
		return err
	}
	// no action means LFS already has the file
	upload, ok := answers[0].Actions["upload"]
	if !ok {
		return nil
	}
	res, err := s.transfer(ctx, http.MethodPut, upload, "application/octet-stream", content)
	if err != nil {
		return err
	}
	_ = res.Body.Close()
	verify, ok := answers[0].Actions["verify"]
	if !ok {
		return nil
	}
	payload, err := json.Marshal(object)
	if err != nil {
		return err
	}
	res, err = s.transfer(ctx, http.MethodPost, verify, lfsMedia, payload)
	if err != nil {
		return err
	}
	return res.Body.Close()
}

func (s *Source) CheckLFS(ctx context.Context, objects []board.LFSObject) error {
	answers, err := s.batch(ctx, "download", objects)
	if err != nil {
		return err
	}
	for _, answer := range answers {
		if _, ok := answer.Actions["download"]; !ok {
			return board.ErrNotFound
		}
	}
	return nil
}

const commitAttempts = 4

type treeEntry struct {
	Path    string `json:"path"`
	Mode    string `json:"mode"`
	Type    string `json:"type"`
	SHA     string `json:"sha,omitempty"`
	Content string `json:"content,omitempty"`
}

func (s *Source) CommitFiles(ctx context.Context, branch, file string, content []byte, version, message string, added map[string][]byte) (string, error) {
	repo := "/repos/" + s.repo
	// base64 keeps the bytes of a text that is not valid UTF-8
	blob, err := s.post(ctx, repo+"/git/blobs", map[string]string{"content": base64.StdEncoding.EncodeToString(content), "encoding": "base64"})
	if err != nil {
		return "", err
	}
	// another commit can reach the branch between reading its head and moving it
	for range commitAttempts {
		var ref struct {
			Object struct {
				SHA string `json:"sha"`
			} `json:"object"`
		}
		if err := s.getJSON(ctx, repo+"/git/ref/heads/"+url.PathEscape(branch), &ref); err != nil {
			return "", err
		}
		head := ref.Object.SHA
		_, current, err := s.ReadFile(ctx, head, file)
		if errors.Is(err, board.ErrNotFound) || (err == nil && current != version) {
			return "", board.ErrStale
		}
		if err != nil {
			return "", err
		}
		entries := []treeEntry{{Path: file, Mode: "100644", Type: "blob", SHA: blob}}
		for name, addedContent := range added {
			if path.Base(name) == ".gitattributes" {
				_, _, err := s.ReadFile(ctx, head, name)
				if err == nil {
					continue
				}
				if !errors.Is(err, board.ErrNotFound) {
					return "", err
				}
			}
			entries = append(entries, treeEntry{Path: name, Mode: "100644", Type: "blob", Content: string(addedContent)})
		}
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
		commit, err := s.post(ctx, repo+"/git/commits", map[string]any{"message": message, "tree": tree, "parents": []string{head}})
		if err != nil {
			return "", err
		}
		payload, err := json.Marshal(map[string]any{"sha": commit, "force": false})
		if err != nil {
			return "", err
		}
		res, err := s.exchange(ctx, http.MethodPatch, repo+"/git/refs/heads/"+url.PathEscape(branch), "application/vnd.github+json", "", payload)
		if err != nil {
			return "", err
		}
		switch {
		case protectedBranch(res.status, res.body):
			return "", board.ErrProtectedBranch
		case res.status == http.StatusConflict, res.status == http.StatusUnprocessableEntity && bytes.Contains(res.body, []byte("not a fast forward")):
			continue
		case res.status >= 300:
			return "", res.failure()
		}
		return blob, nil
	}
	return "", board.ErrStale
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
