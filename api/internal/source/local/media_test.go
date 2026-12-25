package local

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"testing"

	"fuda/internal/board"
)

func TestALocalBoardShowsAndAddsMediaFilesInItsFolder(t *testing.T) {
	root := t.TempDir()
	write := func(name string, content []byte) {
		t.Helper()
		full := filepath.Join(root, name)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, content, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	large := bytes.Repeat([]byte("v"), board.MaxAssetSize+1)
	write("tasks/A-1.md", []byte("---\nid: A-1\ntitle: T\nstatus: open\n---\n"))
	write("assets/large.mp4", large)
	write("assets/pointer.png", []byte("version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 12345\n"))

	source := New(root, "docs", "docs/board", "main", true)
	s := board.NewService(source, board.Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main"})
	ctx := context.Background()
	if err := s.Poll(ctx); err != nil {
		t.Fatal(err)
	}

	video, err := s.OpenMedia(ctx, "docs/board/assets/large.mp4")
	if err != nil {
		t.Fatal(err)
	}
	got, err := io.ReadAll(video)
	_ = video.Close()
	if err != nil || !bytes.Equal(got, large) {
		t.Fatalf("read %d bytes, %v", len(got), err)
	}
	if _, err := s.OpenMedia(ctx, "docs/board/assets/pointer.png"); !errors.Is(err, board.ErrPointer) {
		t.Errorf("a pointer: %v", err)
	}

	if _, err := s.AddMedia(ctx, "abc-shot.webp", []byte("pixels")); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"media/abc-shot.webp": "pixels", "media/.gitattributes": "* filter=lfs"} {
		content, err := os.ReadFile(filepath.Join(root, name))
		if err != nil || !bytes.HasPrefix(content, []byte(want)) {
			t.Errorf("%s = %q, %v", name, content, err)
		}
	}
}
