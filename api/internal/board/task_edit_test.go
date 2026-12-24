package board

import (
	"context"
	"errors"
	"testing"
)

const editedTask = "---\r\nid: T-1\r\ntitle: One\r\nstatus: backlog\r\n---\r\n\r\nBody\r\n\r\n## Activity\r\n\r\n- note\r\n"

func newTaskEditService(t *testing.T) (*messageHost, *Service) {
	t.Helper()
	host := &messageHost{fakeHost: newFakeHost(map[string]string{
		taskPath:                    editedTask,
		"docs/board/archive/T-2.md": "---\nid: T-2\ntitle: Two\nstatus: done\n---\n",
	})}
	return host, newDocsService(t, host)
}

func TestSaveTaskChangesOnlyTheTextInOneCommit(t *testing.T) {
	host, s := newTaskEditService(t)
	ctx := context.Background()
	source, err := s.TaskSource(ctx, "T-1")
	if err != nil {
		t.Fatal(err)
	}
	check(t, "text", source.Content, "\r\nBody\r\n\r\n## Activity\r\n\r\n- note\r\n")

	saved, err := s.SaveTask(ctx, SaveTaskRequest{TaskID: "T-1", Version: source.Version, Content: "\r\nNew body\r\n\r\n## Activity\r\n\r\n- note\r\n"})
	if err != nil {
		t.Fatal(err)
	}

	check(t, "file", host.file(), "---\r\nid: T-1\r\ntitle: One\r\nstatus: backlog\r\n---\r\n\r\nNew body\r\n\r\n## Activity\r\n\r\n- note\r\n")
	check(t, "message", host.message, "Edit T-1")
	check(t, "writes", host.writes, 1)
	next, err := s.TaskSource(ctx, "T-1")
	if err != nil {
		t.Fatal(err)
	}
	check(t, "saved version", saved.Version, next.Version)
}

func TestAMoveAndAnAssignAfterLoadingDoNotConflictWithTheSave(t *testing.T) {
	host, s := newTaskEditService(t)
	ctx := context.Background()
	source, err := s.TaskSource(ctx, "T-1")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Move(ctx, MoveRequest{TaskID: "T-1", FromStatus: "backlog", ToColumn: "done"}); err != nil {
		t.Fatal(err)
	}
	if err := s.Assign(ctx, AssignRequest{TaskID: "T-1", Owners: []string{"ben"}}); err != nil {
		t.Fatal(err)
	}
	moved := host.file()

	if _, err := s.SaveTask(ctx, SaveTaskRequest{TaskID: "T-1", Version: source.Version, Content: "mine\r\n"}); err != nil {
		t.Fatal(err)
	}

	check(t, "file", host.file(), moved[:len(moved)-len(source.Content)]+"mine\r\n")
}

func TestSaveTaskConflictsWhenTheTextChanged(t *testing.T) {
	host, s := newTaskEditService(t)
	host.editor = "Ben"
	ctx := context.Background()
	source, err := s.TaskSource(ctx, "T-1")
	if err != nil {
		t.Fatal(err)
	}
	host.edit(func(c string) string { return c + "- Ben was here\r\n" })
	theirs := host.file()

	_, err = s.SaveTask(ctx, SaveTaskRequest{TaskID: "T-1", Version: source.Version, Content: "mine"})

	var conflict *ConflictError
	if !errors.As(err, &conflict) {
		t.Fatalf("got %v, want a conflict", err)
	}
	check(t, "message", conflict.Message, "Ben changed this task since you started editing.")
	check(t, "file", host.file(), theirs)
	check(t, "writes", host.writes, 0)
}

func TestSaveTaskRefusesAFileFudaCannotRead(t *testing.T) {
	host, s := newTaskEditService(t)
	ctx := context.Background()
	source, err := s.TaskSource(ctx, "T-1")
	if err != nil {
		t.Fatal(err)
	}
	host.edit(func(string) string { return "---\nid: T-1\nstatus: backlog\n---\n" })

	_, sourceErr := s.TaskSource(ctx, "T-1")
	_, saveErr := s.SaveTask(ctx, SaveTaskRequest{TaskID: "T-1", Version: source.Version, Content: "mine"})

	if !errors.Is(sourceErr, ErrUnreadable) || !errors.Is(saveErr, ErrUnreadable) {
		t.Fatalf("got %v and %v, want ErrUnreadable", sourceErr, saveErr)
	}
	check(t, "writes", host.writes, 0)
}

func TestTaskEditingRefusals(t *testing.T) {
	tests := []struct {
		name, id string
		readOnly bool
		want     error
	}{
		{"an archived task", "T-2", false, ErrNotMovable},
		{"an unknown task", "T-9", false, ErrNotFound},
		{"a read-only account", "T-1", true, ErrForbidden},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			host, s := newTaskEditService(t)
			host.readOnly = tt.readOnly
			ctx := context.Background()

			_, sourceErr := s.TaskSource(ctx, tt.id)
			_, saveErr := s.SaveTask(ctx, SaveTaskRequest{TaskID: tt.id, Version: "0", Content: "x"})

			if !errors.Is(sourceErr, tt.want) || !errors.Is(saveErr, tt.want) {
				t.Errorf("got %v and %v, want %v", sourceErr, saveErr, tt.want)
			}
			check(t, "writes", host.writes, 0)
		})
	}
}
