package board

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/gob"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func objectOf(content string) LFSObject {
	sum := sha256.Sum256([]byte(content))
	return LFSObject{OID: hex.EncodeToString(sum[:]), Size: int64(len(content))}
}

func TestPointerParsing(t *testing.T) {
	object := objectOf("movie")
	got, ok := parsePointer(object.pointer())
	if !ok || got != object {
		t.Fatalf("parsePointer = %v, %v; want %v", got, ok, object)
	}
	for name, content := range map[string]string{
		"an image":      "\x89PNG\r\n",
		"without a oid": pointerHeader + "size 5\n",
		"a long file":   string(object.pointer()) + strings.Repeat("x", maxPointerSize),
	} {
		if _, ok := parsePointer([]byte(content)); ok {
			t.Errorf("%s was read as a pointer", name)
		}
	}
}

func TestListFileKeepsOnlyTheSizeOfAMediaFileTooLargeToHold(t *testing.T) {
	read := func() ([]byte, error) { return nil, errors.New("read") }
	content, err := ListFile("a.mp4", MaxAssetSize+1, read)
	if err != nil {
		t.Fatal(err)
	}
	if file := readMedia(content); file.content != nil || file.oid != "" || file.size != MaxAssetSize+1 {
		t.Fatalf("readMedia = %+v", file)
	}
}

func fetching(content string, count *atomic.Int32) func(context.Context) (io.ReadCloser, error) {
	return func(context.Context) (io.ReadCloser, error) {
		count.Add(1)
		return io.NopCloser(strings.NewReader(content)), nil
	}
}

func readCached(t *testing.T, cache *MediaCache, board, content string, count *atomic.Int32) {
	t.Helper()
	f, err := cache.Open(context.Background(), board, objectOf(content), fetching(content, count))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	got, err := io.ReadAll(f)
	if err != nil || string(got) != content {
		t.Fatalf("got %q, %v; want %q", got, err, content)
	}
}

func TestMediaCacheFetchesAFileOnceAlsoAfterARestart(t *testing.T) {
	dir := t.TempDir()
	var count atomic.Int32
	readCached(t, NewMediaCache(dir, 100), "a", "movie", &count)
	readCached(t, NewMediaCache(dir, 100), "a", "movie", &count)
	if count.Load() != 1 {
		t.Fatalf("fetched %d times", count.Load())
	}
	// naming the hash of a file of another Board does not open the copy
	readCached(t, NewMediaCache(dir, 100), "b", "movie", &count)
	if count.Load() != 2 {
		t.Fatalf("fetched %d times for a second Board", count.Load())
	}
}

func TestMediaCacheDeletesTheFileOpenedLongestAgoFirst(t *testing.T) {
	cache := NewMediaCache(t.TempDir(), 10)
	clock := time.Now()
	cache.now = func() time.Time { clock = clock.Add(time.Second); return clock }
	var count atomic.Int32
	readCached(t, cache, "a", "1111", &count)
	readCached(t, cache, "a", "2222", &count)
	readCached(t, cache, "a", "1111", &count)
	readCached(t, cache, "a", "3333", &count)

	kept := func(content string) bool {
		_, err := os.Stat(cache.path("a", objectOf(content)))
		return err == nil
	}
	if !kept("1111") || kept("2222") || !kept("3333") {
		t.Fatalf("kept 1111=%v 2222=%v 3333=%v", kept("1111"), kept("2222"), kept("3333"))
	}
	readCached(t, cache, "a", "larger than the limit", &count)
	if !kept("larger than the limit") || kept("1111") || kept("3333") {
		t.Fatal("a file over the limit should be the only one kept")
	}
}

func TestMediaCacheDownloadsOnceForRequestsAtTheSameTime(t *testing.T) {
	cache := NewMediaCache(t.TempDir(), 100)
	var count atomic.Int32
	release := make(chan struct{})
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			f, err := cache.Open(context.Background(), "a", objectOf("movie"), func(ctx context.Context) (io.ReadCloser, error) {
				<-release
				return fetching("movie", &count)(ctx)
			})
			if err != nil {
				t.Error(err)
				return
			}
			_ = f.Close()
		})
	}
	time.Sleep(20 * time.Millisecond)
	close(release)
	wg.Wait()
	if count.Load() != 1 {
		t.Fatalf("fetched %d times", count.Load())
	}
}

func TestMediaCacheRefusesADownloadThatDoesNotMatchItsHash(t *testing.T) {
	cache := NewMediaCache(t.TempDir(), 100)
	var count atomic.Int32
	if _, err := cache.Open(context.Background(), "a", objectOf("movie"), fetching("other", &count)); err == nil {
		t.Fatal("a wrong download was accepted")
	}
	readCached(t, cache, "a", "movie", &count)
}

type lfsHost struct {
	*fakeHost
	uploaded map[string]bool
	added    map[string][]byte
}

func (h *lfsHost) OpenLFS(context.Context, LFSObject) (io.ReadCloser, error) {
	return nil, ErrNotFound
}

func (h *lfsHost) UploadLFS(_ context.Context, object LFSObject, _ []byte) error {
	h.uploaded[object.OID] = true
	return nil
}

func (h *lfsHost) CheckLFS(_ context.Context, objects []LFSObject) error {
	for _, o := range objects {
		if !h.uploaded[o.OID] {
			return ErrNotFound
		}
	}
	return nil
}

func (h *lfsHost) CommitFiles(ctx context.Context, branch, path string, content []byte, version, message string, added map[string][]byte) (string, error) {
	next, err := h.WriteFile(ctx, branch, path, content, version, message)
	if err == nil {
		h.added = added
	}
	return next, err
}

const mediaTask = "---\nid: A-1\ntitle: T\nstatus: open\n---\n\nbefore\n"

func newMediaService(t *testing.T) (*Service, *lfsHost) {
	t.Helper()
	host := &lfsHost{uploaded: map[string]bool{}, fakeHost: newFakeHost(map[string]string{
		"docs/board/tasks/epic/A-1.md": mediaTask,
		"docs/board/media/big.mp4":     string(objectOf("movie").pointer()),
	})}
	s := NewService(host, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "main"})
	if err := s.Poll(context.Background()); err != nil {
		t.Fatal(err)
	}
	return s, host
}

func TestSavingATaskWithAFileCommitsTheTextThePointerAndTheAttributes(t *testing.T) {
	s, host := newMediaService(t)
	ctx := context.Background()
	added, err := s.AddMedia(ctx, "abc-shot.webp", []byte("pixels"))
	if err != nil {
		t.Fatal(err)
	}
	source, err := s.TaskSource(ctx, "A-1")
	if err != nil {
		t.Fatal(err)
	}
	// written while the Task was one folder up
	content := source.Content + "![shot](../media/abc-shot.webp)\n"
	saved, err := s.SaveTask(ctx, SaveTaskRequest{TaskID: "A-1", Version: source.Version, Content: content, Media: []AddedMedia{added}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(saved.Content, "](../../media/abc-shot.webp)") {
		t.Errorf("the link was not corrected: %q", saved.Content)
	}
	if !bytes.Contains(host.files["docs/board/tasks/epic/A-1.md"], []byte("](../../media/abc-shot.webp)")) {
		t.Errorf("the file has %q", host.files["docs/board/tasks/epic/A-1.md"])
	}
	if got := string(host.added["docs/board/media/abc-shot.webp"]); got != string(objectOf("pixels").pointer()) {
		t.Errorf("pointer = %q", got)
	}
	if !bytes.HasPrefix(host.added["docs/board/media/.gitattributes"], []byte("* filter=lfs")) {
		t.Errorf("attributes = %q", host.added["docs/board/media/.gitattributes"])
	}
}

func TestSavingWithAFileConflictsAsWithoutOne(t *testing.T) {
	s, host := newMediaService(t)
	ctx := context.Background()
	added, err := s.AddMedia(ctx, "abc-shot.webp", []byte("pixels"))
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.SaveTask(ctx, SaveTaskRequest{TaskID: "A-1", Version: "old", Content: "mine", Media: []AddedMedia{added}})
	var conflict *ConflictError
	if !errors.As(err, &conflict) || host.writes != 0 {
		t.Fatalf("err = %v, writes = %d", err, host.writes)
	}
}

func TestSavingCommitsNothingWhenLFSLacksAFile(t *testing.T) {
	s, host := newMediaService(t)
	missing := AddedMedia{Name: "abc-shot.webp", LFSObject: objectOf("never uploaded")}
	_, err := s.SaveTask(context.Background(), SaveTaskRequest{TaskID: "A-1", Content: "x", Media: []AddedMedia{missing}})
	if !errors.Is(err, ErrNotFound) || host.writes != 0 {
		t.Fatalf("err = %v, writes = %d", err, host.writes)
	}
}

func TestSavingRefusesAFileOutsideTheMediaFolder(t *testing.T) {
	s, host := newMediaService(t)
	outside := AddedMedia{Name: "../x.png", LFSObject: objectOf("pixels")}
	_, err := s.SaveTask(context.Background(), SaveTaskRequest{TaskID: "A-1", Content: "x", Media: []AddedMedia{outside}})
	if !errors.Is(err, ErrBadMedia) || host.writes != 0 {
		t.Fatalf("err = %v, writes = %d", err, host.writes)
	}
}

func TestOnlyFilesTheBoardNamesAreOpened(t *testing.T) {
	s, _ := newMediaService(t)
	if _, err := s.OpenMedia(context.Background(), "docs/board/tasks/epic/A-1.md"); !errors.Is(err, ErrNotFound) {
		t.Errorf("a Task file: %v", err)
	}
	links, err := s.Links()
	if err != nil || links.Videos["docs/board/media/big.mp4"] != 5 {
		t.Errorf("videos = %v, %v", links.Videos, err)
	}
}

func TestACachedSnapshotOfAnOlderVersionIsReadAgain(t *testing.T) {
	dir := t.TempDir()
	f, err := os.Create(filepath.Join(dir, cacheFile))
	if err != nil {
		t.Fatal(err)
	}
	// without a Version, as fuda wrote it before it listed videos
	err = gob.NewEncoder(f).Encode(cachedFiles{Heads: map[string]string{"main": "sha1"}, Files: map[string][]byte{"docs/board/tasks/A-1.md": []byte(mediaTask)}})
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	s := NewService(fixedSource{}, Options{BoardDir: "docs/board", DocsRoot: "docs", WorkBranch: "main", CacheDir: dir})
	if err := s.Restore(); err != nil {
		t.Fatal(err)
	}
	if _, ready := s.Board(); ready {
		t.Fatal("an old cache was restored, so an unchanged head would never be read")
	}
}
