package board

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"
)

const (
	downloadTimeout = 30 * time.Minute
	partPrefix      = ".part-"
)

// MediaCache keeps the files fetched from LFS on disk, for all Boards together.
type MediaCache struct {
	dir   string
	limit int64
	now   func() time.Time

	group    singleflight.Group
	evicting sync.Mutex
}

func NewMediaCache(dir string, limit int64) *MediaCache {
	return &MediaCache{dir: dir, limit: limit, now: time.Now}
}

// A copy belongs to one Board: naming the hash of another Board's file must not open it.
func (c *MediaCache) path(board string, object LFSObject) string {
	sum := sha256.Sum256([]byte(board))
	return filepath.Join(c.dir, object.OID+"-"+hex.EncodeToString(sum[:8]))
}

func (c *MediaCache) Open(ctx context.Context, board string, object LFSObject, fetch func(context.Context) (io.ReadCloser, error)) (*os.File, error) {
	target := c.path(board, object)
	if f, err := c.opened(target); !errors.Is(err, fs.ErrNotExist) {
		return f, err
	}
	done := c.group.DoChan(target, func() (any, error) {
		// others wait for this download too, so it goes on when its first reader leaves
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), downloadTimeout)
		defer cancel()
		body, err := fetch(ctx)
		if err != nil {
			return nil, err
		}
		defer func() { _ = body.Close() }()
		return nil, c.store(target, object, body)
	})
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case result := <-done:
		if result.Err != nil {
			return nil, result.Err
		}
	}
	return c.opened(target)
}

func (c *MediaCache) Put(board string, object LFSObject, content []byte) error {
	return c.store(c.path(board, object), object, bytes.NewReader(content))
}

func (c *MediaCache) opened(target string) (*os.File, error) {
	f, err := os.Open(target)
	if err != nil {
		return nil, err
	}
	// the modification time records when the file was last opened
	now := c.now()
	_ = os.Chtimes(target, now, now)
	return f, nil
}

func (c *MediaCache) store(target string, object LFSObject, content io.Reader) error {
	if err := os.MkdirAll(c.dir, 0o750); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(c.dir, partPrefix+"*")
	if err != nil {
		return err
	}
	defer func() { _ = os.Remove(tmp.Name()) }()
	hash := sha256.New()
	size, err := io.Copy(io.MultiWriter(tmp, hash), io.LimitReader(content, object.Size+1))
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if size != object.Size || hex.EncodeToString(hash.Sum(nil)) != object.OID {
		return fmt.Errorf("the download of %s does not match its hash", object.OID)
	}
	if err := os.Rename(tmp.Name(), target); err != nil {
		return err
	}
	now := c.now()
	_ = os.Chtimes(target, now, now)
	c.evict(target)
	return nil
}

// evict deletes the files opened longest ago. The file just fetched stays even when it alone is over the
// limit, or every request for a part of it would download it again.
func (c *MediaCache) evict(keep string) {
	c.evicting.Lock()
	defer c.evicting.Unlock()
	entries, err := os.ReadDir(c.dir)
	if err != nil {
		return
	}
	var files []fs.FileInfo
	total := int64(0)
	for _, entry := range entries {
		info, err := entry.Info()
		if err != nil {
			continue
		}
		if strings.HasPrefix(info.Name(), partPrefix) {
			if c.now().Sub(info.ModTime()) > downloadTimeout {
				_ = os.Remove(filepath.Join(c.dir, info.Name()))
			}
			continue
		}
		files = append(files, info)
		total += info.Size()
	}
	slices.SortFunc(files, func(a, b fs.FileInfo) int {
		return cmp.Compare(a.ModTime().UnixNano(), b.ModTime().UnixNano())
	})
	for _, info := range files {
		if total <= c.limit {
			return
		}
		name := filepath.Join(c.dir, info.Name())
		if name != keep && os.Remove(name) == nil {
			total -= info.Size()
		}
	}
}
