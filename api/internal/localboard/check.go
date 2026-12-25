// Package localboard checks and sets up a Board in a folder on disk.
package localboard

import (
	"context"
	"errors"

	"fuda/internal/board"
	"fuda/internal/source/local"
)

var ErrNoBoard = errors.New("no Board: there is no docs/board/tasks/ or docs/board/archive/, and no tasks/ with a Task")

func Check(ctx context.Context, folder string) ([]board.Problem, error) {
	if !local.HasBoard(folder, board.Dir) {
		return nil, ErrNoBoard
	}

	source := local.New(folder, board.DocsRoot, board.Dir, board.WorkBranch, false)
	service := board.NewService(source, board.Options{DocsRoot: board.DocsRoot, BoardDir: board.Dir, WorkBranch: board.WorkBranch})
	if err := service.Sync(ctx); err != nil {
		return nil, err
	}

	view, _ := service.Board()

	// A code folder that is only named tasks/ is not a Board.
	if source.ReadsRoot() && len(view.Cards) == 0 && len(service.Archive()) == 0 && len(view.Problems) == 0 {
		return nil, ErrNoBoard
	}

	problems := make([]board.Problem, 0, len(view.Problems))
	for _, p := range view.Problems {
		problems = append(problems, source.OnDisk(p))
	}

	return problems, nil
}
