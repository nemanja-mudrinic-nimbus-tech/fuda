// Package localboard checks and sets up a Board in a folder on disk.
package localboard

import (
	"context"
	"errors"
	"time"

	"fuda/internal/board"
	"fuda/internal/source/local"
	"fuda/internal/taskfiles"
)

var ErrNoBoard = errors.New("no Board: there is no docs/board/tasks/ or tasks/ in the folder")

func Check(ctx context.Context, folder string) ([]board.Problem, error) {
	if !local.HasTasks(folder, board.Dir) {
		return nil, ErrNoBoard
	}

	source := local.New(folder, board.DocsRoot, board.Dir, board.WorkBranch, false)
	files, err := source.Files(ctx, board.WorkBranch)
	if err != nil {
		return nil, err
	}

	parsed := taskfiles.Parse(files, taskfiles.Layout{BoardDir: board.Dir})

	return board.Build(board.Inputs{Parsed: parsed, Today: time.Now()}).Problems, nil
}
