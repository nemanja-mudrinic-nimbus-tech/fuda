package board

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	ErrTooLarge      = errors.New("too large: a file over 5 MB shows only when it is in Git LFS")
	ErrQuota         = errors.New("the Git LFS quota is used up")
	ErrUnsupported   = errors.New("not supported on this Board: fuda cannot read this file from Git LFS")
	ErrPointer       = errors.New("only a Git LFS pointer is in this folder: run git lfs pull")
	ErrOffline       = errors.New("no connection to the host of this Board")
	ErrNoMedia       = errors.New("files cannot be added on this Board")
	ErrMediaTooLarge = errors.New("the file is larger than 50 MB")
	ErrBadMedia      = errors.New("this file cannot be added: use PNG, JPEG, GIF, SVG, WebP, MP4, MOV or WebM")
)

// A source that keeps Media files in Git LFS.
type LFSStore interface {
	OpenLFS(ctx context.Context, object LFSObject) (io.ReadCloser, error)
	UploadLFS(ctx context.Context, object LFSObject, content []byte) error
	// CheckLFS fails with ErrNotFound when LFS lacks one of the objects.
	CheckLFS(ctx context.Context, objects []LFSObject) error
	// CommitFiles writes path and the added files in one commit. It fails with ErrStale when path is not at
	// version, and leaves an added .gitattributes that already exists.
	CommitFiles(ctx context.Context, branch, path string, content []byte, version, message string, added map[string][]byte) (string, error)
}

// A source whose Media files are files on this machine.
type MediaFolder interface {
	OpenFile(ctx context.Context, path string) (io.ReadSeekCloser, error)
	// AddFile leaves a file that already exists.
	AddFile(ctx context.Context, path string, content []byte) error
}

const attributesFile = ".gitattributes"

// without the second line the file would put itself in LFS
var mediaAttributes = []byte("* filter=lfs diff=lfs merge=lfs -text\n" + attributesFile + " !filter !diff !merge text\n")

var mediaName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$`)

type AddedMedia struct {
	Name string `json:"name"`
	LFSObject
}

type MediaFile struct {
	io.ReadSeekCloser
	ContentType string
}

func (s *Service) addsMedia() bool {
	switch s.source.(type) {
	case MediaFolder, LFSStore:
		return true
	}
	return false
}

// RefreshAfterMedia shows an added file at once where adding it already changed the Board.
func (s *Service) RefreshAfterMedia(ctx context.Context) {
	if _, ok := s.source.(MediaFolder); ok {
		s.syncAfterWrite(ctx)
	}
}

type bytesFile struct{ *bytes.Reader }

func (bytesFile) Close() error { return nil }

func (s *Service) mediaFolder() string {
	return path.Join(s.opts.BoardDir, "media")
}

func (s *Service) OpenMedia(ctx context.Context, repoPath string) (MediaFile, error) {
	snap := s.snapshot.Load()
	if snap == nil {
		return MediaFile{}, ErrNotFound
	}
	repoPath = path.Clean(repoPath)
	file, ok := snap.media[repoPath]
	if !ok {
		return MediaFile{}, ErrNotFound
	}
	contentType, _ := AssetType(repoPath)
	content, err := s.mediaContent(ctx, repoPath, file)
	return MediaFile{ReadSeekCloser: content, ContentType: contentType}, err
}

func (s *Service) mediaContent(ctx context.Context, repoPath string, file mediaFile) (io.ReadSeekCloser, error) {
	// an empty file can come back from the disk cache without a slice
	if file.oid == "" && int64(len(file.content)) == file.size {
		return bytesFile{bytes.NewReader(file.content)}, nil
	}
	folder, isFolder := s.source.(MediaFolder)
	switch {
	case file.oid == "" && isFolder:
		return folder.OpenFile(ctx, repoPath)
	case file.oid == "":
		return nil, ErrTooLarge
	case isFolder:
		return nil, ErrPointer
	}
	store, ok := s.source.(LFSStore)
	if !ok || s.opts.Media == nil {
		return nil, ErrUnsupported
	}
	object := LFSObject{OID: file.oid, Size: file.size}
	return s.opts.Media.Open(ctx, s.opts.Origin.Path, object, func(ctx context.Context) (io.ReadCloser, error) {
		return store.OpenLFS(ctx, object)
	})
}

// AddMedia stores one file: in LFS, ready for the next Save, or at once in the folder of a Local Board.
func (s *Service) AddMedia(ctx context.Context, name string, content []byte) (AddedMedia, error) {
	if _, err := s.requireEditor(ctx); err != nil {
		return AddedMedia{}, err
	}
	if err := checkMedia(name, int64(len(content))); err != nil {
		return AddedMedia{}, err
	}
	sum := sha256.Sum256(content)
	added := AddedMedia{Name: name, LFSObject: LFSObject{OID: hex.EncodeToString(sum[:]), Size: int64(len(content))}}
	switch source := s.source.(type) {
	case MediaFolder:
		if err := source.AddFile(ctx, path.Join(s.mediaFolder(), attributesFile), mediaAttributes); err != nil {
			return AddedMedia{}, err
		}
		return added, source.AddFile(ctx, path.Join(s.mediaFolder(), name), content)
	case LFSStore:
		if err := source.UploadLFS(ctx, added.LFSObject, content); err != nil {
			return AddedMedia{}, err
		}
		if s.opts.Media != nil {
			if err := s.opts.Media.Put(s.opts.Origin.Path, added.LFSObject, content); err != nil {
				s.opts.Logger.Warn("the added file was not kept", "error", err)
			}
		}
		return added, nil
	}
	return AddedMedia{}, ErrNoMedia
}

func checkMedia(name string, size int64) error {
	if _, ok := AssetType(name); !ok || !mediaName.MatchString(name) || size <= 0 {
		return ErrBadMedia
	}
	if size > MaxMediaSize {
		return ErrMediaTooLarge
	}
	return nil
}

// checkedMedia returns the files that a Save with media adds to its commit.
func (s *Service) checkedMedia(ctx context.Context, media []AddedMedia) (map[string][]byte, error) {
	if len(media) == 0 {
		return nil, nil
	}
	store, ok := s.source.(LFSStore)
	if !ok {
		return nil, ErrNoMedia
	}
	files := map[string][]byte{path.Join(s.mediaFolder(), attributesFile): mediaAttributes}
	objects := make([]LFSObject, len(media))
	for i, m := range media {
		if err := checkMedia(m.Name, m.Size); err != nil {
			return nil, err
		}
		if !validOID(m.OID) {
			return nil, ErrBadMedia
		}
		files[path.Join(s.mediaFolder(), m.Name)] = m.pointer()
		objects[i] = m.LFSObject
	}
	if err := store.CheckLFS(ctx, objects); err != nil {
		return nil, fmt.Errorf("an added file is not in Git LFS: %w", err)
	}
	return files, nil
}

func (s *Service) write(ctx context.Context, editor TaskEditor, repoPath string, content []byte, version, message string, added map[string][]byte) (string, error) {
	if len(added) == 0 {
		return editor.WriteFile(ctx, s.opts.WorkBranch, repoPath, content, version, message)
	}
	// checkedMedia returns files only for an LFSStore
	return s.source.(LFSStore).CommitFiles(ctx, s.opts.WorkBranch, repoPath, content, version, message, added)
}

func validOID(oid string) bool {
	raw, err := hex.DecodeString(oid)
	return err == nil && len(raw) == sha256.Size && oid == strings.ToLower(oid)
}

// relink points the links to the added files at the media folder, because the Task may have
// moved to another folder since they were written.
func (s *Service) relink(text, filePath string, media []AddedMedia) string {
	for _, m := range media {
		target, err := filepath.Rel(path.Dir(filePath), path.Join(s.mediaFolder(), m.Name))
		if err != nil {
			continue
		}
		link := regexp.MustCompile(`\]\((?:[^()\s]*/)?` + regexp.QuoteMeta(m.Name) + `\)`)
		text = link.ReplaceAllLiteralString(text, "]("+filepath.ToSlash(target)+")")
	}
	return text
}
