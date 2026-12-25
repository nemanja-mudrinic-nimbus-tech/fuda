package local

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"
	"sync"

	"fuda/internal/board"
)

type Source struct {
	root       string
	docsRoot   string
	boardDir   string
	workBranch string
	tasksRepo  bool
	writable   bool

	writing sync.Mutex
}

func HasTasks(root, boardDir string) bool {
	return TasksInBoardDir(root, boardDir) ||
		isDir(filepath.Join(root, filepath.FromSlash(boardDir), "archive")) ||
		isDir(filepath.Join(root, "tasks"))
}

func TasksInBoardDir(root, boardDir string) bool {
	return isDir(filepath.Join(root, filepath.FromSlash(boardDir), "tasks"))
}

func New(root, docsRoot, boardDir, workBranch string, writable bool) *Source {
	s := &Source{root: root, docsRoot: docsRoot, boardDir: boardDir, workBranch: workBranch, writable: writable}
	s.tasksRepo = !TasksInBoardDir(root, boardDir) && isDir(filepath.Join(root, "tasks"))
	return s
}

func isDir(p string) bool {
	info, err := os.Stat(p)
	return err == nil && info.IsDir()
}

func (s *Source) Head(ctx context.Context, branch string) (string, error) {
	if branch == s.workBranch {
		return s.workingTreeHash()
	}
	if s.tasksRepo {
		return "", board.ErrBranchMissing
	}
	ref, err := s.resolve(ctx, branch)
	if err != nil {
		return "", err
	}
	out, err := s.git(ctx, "rev-parse", ref)
	return strings.TrimSpace(string(out)), err
}

func (s *Source) Files(ctx context.Context, branch string) (map[string]board.File, error) {
	if branch == s.workBranch {
		return s.workingTreeFiles()
	}
	if s.tasksRepo {
		return nil, board.ErrBranchMissing
	}
	ref, err := s.resolve(ctx, branch)
	if err != nil {
		return nil, err
	}
	if _, err := s.git(ctx, "rev-parse", "--verify", "--quiet", ref+":"+s.docsRoot); err != nil {
		return map[string]board.File{}, nil
	}
	archive, err := s.git(ctx, "archive", "--format=tar", ref, s.docsRoot)
	if err != nil {
		return nil, err
	}
	return docsFromTar(archive)
}

func (s *Source) resolve(ctx context.Context, branch string) (string, error) {
	for _, ref := range []string{"origin/" + branch, branch} {
		if _, err := s.git(ctx, "rev-parse", "--verify", "--quiet", ref+"^{commit}"); err == nil {
			return ref, nil
		}
	}
	return "", board.ErrBranchMissing
}

func (s *Source) git(ctx context.Context, args ...string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", s.root}, args...)...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("git %s: %w: %s", args[0], err, strings.TrimSpace(stderr.String()))
	}
	return out, nil
}

func (s *Source) walkDocs(visit func(rel string, d fs.DirEntry) error) error {
	dir := filepath.Join(s.root, s.docsRoot)
	if s.tasksRepo {
		dir = s.root
	}
	return filepath.WalkDir(dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				return nil
			}
			return err
		}
		if d.IsDir() {
			if s.tasksRepo && p != dir && strings.HasPrefix(d.Name(), ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if !board.ListedFile(d.Name()) {
			return nil
		}
		rel, err := filepath.Rel(s.root, p)
		if err != nil {
			return err
		}
		return visit(s.boardPath(filepath.ToSlash(rel)), d)
	})
}

// A tasks repository keeps tasks/ at its root; the board reads every board as if it sat in boardDir.
func (s *Source) boardPath(rel string) string {
	if s.tasksRepo {
		return path.Join(s.boardDir, rel)
	}
	return rel
}

// OnDisk undoes boardPath for a Problem, whose reason can name another file of the Board.
func (s *Source) OnDisk(p board.Problem) board.Problem {
	if !s.tasksRepo {
		return p
	}
	p.Path = strings.TrimPrefix(p.Path, s.boardDir+"/")
	for _, dir := range []string{"tasks/", "archive/"} {
		p.Reason = strings.ReplaceAll(p.Reason, s.boardDir+"/"+dir, dir)
	}
	return p
}

func (s *Source) ReadsRoot() bool {
	return s.tasksRepo
}

func (s *Source) diskPath(boardPath string) (string, error) {
	rel := path.Clean(boardPath)
	if s.tasksRepo {
		var ok bool
		if rel, ok = strings.CutPrefix(rel, s.boardDir+"/"); !ok {
			return "", board.ErrNotFound
		}
	}
	if !fs.ValidPath(rel) {
		return "", board.ErrNotFound
	}
	return filepath.Join(s.root, filepath.FromSlash(rel)), nil
}

func (s *Source) workingTreeHash() (string, error) {
	h := sha256.New()
	err := s.walkDocs(func(rel string, d fs.DirEntry) error {
		info, err := d.Info()
		if err != nil {
			return err
		}
		_, _ = fmt.Fprintf(h, "%s\x00%d\x00%d\n", rel, info.Size(), info.ModTime().UnixNano())
		return nil
	})
	return "worktree-" + hex.EncodeToString(h.Sum(nil))[:12], err
}

func (s *Source) workingTreeFiles() (map[string]board.File, error) {
	files := map[string]board.File{}
	err := s.walkDocs(func(rel string, d fs.DirEntry) error {
		disk, err := s.diskPath(rel)
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		file := board.File{Size: info.Size()}
		if board.Holds(rel, file.Size) {
			file.Content, err = os.ReadFile(disk)
		}
		files[rel] = file
		return err
	})
	return files, err
}

func docsFromTar(archive []byte) (map[string]board.File, error) {
	files := map[string]board.File{}
	r := tar.NewReader(bytes.NewReader(archive))
	for {
		h, err := r.Next()
		if errors.Is(err, io.EOF) {
			return files, nil
		}
		if err != nil {
			return nil, err
		}
		if h.Typeflag != tar.TypeReg || !board.ListedFile(h.Name) {
			continue
		}
		file := board.File{Size: h.Size}
		if board.Holds(h.Name, file.Size) {
			if file.Content, err = io.ReadAll(r); err != nil {
				return nil, err
			}
		}
		files[h.Name] = file
	}
}
