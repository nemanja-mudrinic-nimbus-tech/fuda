package board

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"

	"fuda/internal/taskfiles"
)

type SaveTaskRequest struct {
	TaskID  string       `json:"-"`
	Version string       `json:"version"`
	Content string       `json:"content"`
	Media   []AddedMedia `json:"media"`
}

func (s *Service) TaskSource(ctx context.Context, id string) (DocSource, error) {
	editor, _, task, err := s.editableTask(ctx, id)
	if err != nil {
		return DocSource{}, err
	}
	content, _, err := editor.ReadFile(ctx, s.opts.WorkBranch, task.Path)
	if err != nil {
		return DocSource{}, err
	}
	if _, err := taskfiles.ParseTask(task.Path, content); err != nil {
		return DocSource{}, unreadable(task.Path, err)
	}
	text := taskfiles.TextOf(content)
	return DocSource{Content: string(text), Version: textVersion(text)}, nil
}

func (s *Service) SaveTask(ctx context.Context, req SaveTaskRequest) (SavedDoc, error) {
	editor, _, task, err := s.editableTask(ctx, req.TaskID)
	if err != nil {
		return SavedDoc{}, err
	}
	write, err := s.fileWriter(ctx, editor, task.Path, req.Media)
	if err != nil {
		return SavedDoc{}, err
	}
	linked := s.relink(req.Content, task.Path, req.Media)
	text := []byte(linked)
	err = s.commitWith(ctx, editor, task.Path, write, func(content []byte, _ taskfiles.Task) ([]byte, string, error) {
		if textVersion(taskfiles.TextOf(content)) != req.Version {
			who := s.lastEditor(ctx, editor, task.Path)
			return nil, "", &ConflictError{Message: fmt.Sprintf("%s changed this task since you started editing.", who)}
		}
		return taskfiles.ReplaceText(content, text), "Edit " + task.ID, nil
	})
	if err != nil {
		return SavedDoc{}, err
	}
	saved := SavedDoc{Version: textVersion(text)}
	if linked != req.Content {
		saved.Content = linked
	}
	return saved, nil
}

// the version covers the text only, so that a Move or an Assign never conflicts with a Draft
func textVersion(text []byte) string {
	sum := sha256.Sum256(text)
	return hex.EncodeToString(sum[:])
}
