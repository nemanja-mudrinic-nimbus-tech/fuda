package board

import (
	"encoding/gob"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"fuda/internal/taskfiles"
)

const cacheFile = "snapshot.gob"

// raised when a Source lists other files than before, so that an unchanged head is read again
const cacheVersion = 1

type cachedFiles struct {
	Version int
	Heads   map[string]string
	// not "Files": older caches hold bytes under that name, which gob would fail to decode
	Listed  map[string]File
	SavedAt time.Time
}

func (s *Service) saveCache(heads map[string]string, files map[string]File) error {
	if s.opts.CacheDir == "" {
		return nil
	}
	if err := os.MkdirAll(s.opts.CacheDir, 0o750); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(s.opts.CacheDir, cacheFile+".*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	err = gob.NewEncoder(tmp).Encode(cachedFiles{Version: cacheVersion, Heads: heads, Listed: files, SavedAt: s.now()})
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp.Name(), filepath.Join(s.opts.CacheDir, cacheFile))
}

func (s *Service) Restore() error {
	if s.opts.CacheDir == "" {
		return nil
	}
	f, err := os.Open(filepath.Join(s.opts.CacheDir, cacheFile))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	var cached cachedFiles
	if err := gob.NewDecoder(f).Decode(&cached); err != nil {
		return fmt.Errorf("read %s: %w", f.Name(), err)
	}
	if len(cached.Listed) == 0 || cached.Version != cacheVersion {
		return nil
	}
	snap := s.build(taskfiles.Parse(markdownContents(cached.Listed), s.layout()), cached.Listed, cached.Heads, prsByTask{})
	s.snapshot.Store(snap)
	s.markSyncedAt(cached.Heads, cached.SavedAt)
	return nil
}
