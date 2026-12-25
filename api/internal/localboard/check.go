// Package localboard checks and sets up a Board in a folder on disk.
package localboard

import (
	"context"
	"errors"
	"strings"
	"time"

	"fuda/internal/board"
	"fuda/internal/source/local"
	"fuda/internal/taskfiles"
)

var ErrNoBoard = errors.New("no Board: there is no docs/board/tasks/, and no tasks/ with a Task")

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
	problems := board.Build(board.Inputs{Parsed: parsed, Today: time.Now()}).Problems
	if local.TasksInBoardDir(folder, board.Dir) {
		return problems, nil
	}

	// A code folder that is only named tasks/ is not a Board.
	if len(parsed.Tasks) == 0 && len(problems) == 0 {
		return nil, ErrNoBoard
	}

	// The source reads the old layout as if it sat in the Board folder; name the files that are on disk.
	inBoardDir := board.Dir + "/"
	for i, p := range problems {
		problems[i].Path = strings.TrimPrefix(p.Path, inBoardDir)
		problems[i].Reason = strings.ReplaceAll(p.Reason, inBoardDir, "")
	}

	return problems, nil
}
