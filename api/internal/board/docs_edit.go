package board

import (
	"context"
	"errors"
	"fmt"
	"path"
	"slices"
	"strings"
)

var ErrNotEditable = errors.New("this document cannot be edited")

var boardConfigFiles = []string{"stages.md", "labels.md", "people.md", "repos.md"}

type DocSource struct {
	Content string `json:"content"`
	Version string `json:"version"`
}

type SaveDocRequest struct {
	Path    string       `json:"path"`
	Version string       `json:"version"`
	Content string       `json:"content"`
	Message string       `json:"message"`
	Media   []AddedMedia `json:"media"`
}

type SavedDoc struct {
	Version string `json:"version"`
	// set when the Save wrote another text than the one it got
	Content string `json:"content,omitempty"`
}

func (s *Service) editableDoc(relative string) (string, error) {
	repoPath := path.Clean(path.Join(s.opts.DocsRoot, relative))
	if !strings.HasPrefix(repoPath, s.opts.DocsRoot+"/") {
		return "", ErrNotEditable
	}
	for _, folder := range []string{"tasks", "archive"} {
		if strings.HasPrefix(repoPath, path.Join(s.opts.BoardDir, folder)+"/") {
			return "", ErrNotEditable
		}
	}
	if path.Dir(repoPath) == s.opts.BoardDir && slices.Contains(boardConfigFiles, path.Base(repoPath)) {
		return "", ErrNotEditable
	}
	snap := s.snapshot.Load()
	if snap == nil {
		return "", ErrNotFound
	}
	if _, ok := snap.docs[repoPath]; !ok {
		return "", ErrNotFound
	}
	return repoPath, nil
}

func (s *Service) DocSource(ctx context.Context, relative string) (DocSource, error) {
	editor, err := s.requireEditor(ctx)
	if err != nil {
		return DocSource{}, err
	}
	repoPath, err := s.editableDoc(relative)
	if err != nil {
		return DocSource{}, err
	}
	content, version, err := editor.ReadFile(ctx, s.opts.WorkBranch, repoPath)
	if err != nil {
		return DocSource{}, err
	}
	return DocSource{Content: string(content), Version: version}, nil
}

func (s *Service) SaveDoc(ctx context.Context, req SaveDocRequest) (SavedDoc, error) {
	editor, err := s.requireEditor(ctx)
	if err != nil {
		return SavedDoc{}, err
	}
	repoPath, err := s.editableDoc(req.Path)
	if err != nil {
		return SavedDoc{}, err
	}
	message := strings.TrimSpace(req.Message)
	if message == "" {
		message = "docs: edit " + strings.TrimPrefix(repoPath, s.opts.DocsRoot+"/")
	}
	added, err := s.checkedMedia(ctx, req.Media)
	if err != nil {
		return SavedDoc{}, err
	}
	version, err := s.write(ctx, editor, repoPath, []byte(req.Content), req.Version, message, added)
	if errors.Is(err, ErrStale) {
		who := s.lastEditor(ctx, editor, repoPath)
		return SavedDoc{}, &ConflictError{Message: fmt.Sprintf("%s changed this document since you started editing.", who)}
	}
	if err != nil {
		return SavedDoc{}, err
	}
	return SavedDoc{Version: version}, nil
}

func (s *Service) RefreshAfterSave(ctx context.Context, err error) {
	s.syncAfterCommit(ctx, err)
}
