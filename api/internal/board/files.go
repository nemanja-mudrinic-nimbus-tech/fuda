package board

import (
	"bytes"
	"fmt"
	"path"
	"regexp"
	"strconv"
	"strings"
)

const (
	// files committed normally are held in memory
	MaxAssetSize = 5 << 20
	MaxMediaSize = 50 << 20
)

var assetTypes = map[string]string{
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".gif":  "image/gif",
	".webp": "image/webp",
	".svg":  "image/svg+xml",
	".mp4":  "video/mp4",
	".mov":  "video/quicktime",
	".webm": "video/webm",
}

func AssetType(name string) (string, bool) {
	t, ok := assetTypes[strings.ToLower(path.Ext(name))]
	return t, ok
}

func ListedFile(name string) bool {
	_, isAsset := AssetType(name)
	return isAsset || strings.EqualFold(path.Ext(name), ".md")
}

// ListFile is what a Source lists for a file: its content, or only the size of a Media file too large to hold.
func ListFile(name string, size int64, read func() ([]byte, error)) ([]byte, error) {
	if _, isAsset := AssetType(name); isAsset && size > MaxAssetSize {
		return fmt.Appendf(nil, "%s%d\n", unreadHeader, size), nil
	}
	return read()
}

const (
	unreadHeader  = "fuda/unread\nsize "
	pointerHeader = "version https://git-lfs.github.com/spec/v1\n"
	// the LFS specification keeps pointers below this size
	maxPointerSize = 1024
)

var pointerLines = regexp.MustCompile(`(?m)^oid sha256:([0-9a-f]{64})\nsize (\d+)$`)

type LFSObject struct {
	OID  string `json:"oid"`
	Size int64  `json:"size"`
}

func (o LFSObject) pointer() []byte {
	return fmt.Appendf(nil, "%soid sha256:%s\nsize %d\n", pointerHeader, o.OID, o.Size)
}

func parsePointer(content []byte) (LFSObject, bool) {
	if len(content) > maxPointerSize || !bytes.HasPrefix(content, []byte(pointerHeader)) {
		return LFSObject{}, false
	}
	m := pointerLines.FindSubmatch(content)
	if m == nil {
		return LFSObject{}, false
	}
	size, err := strconv.ParseInt(string(m[2]), 10, 64)
	return LFSObject{OID: string(m[1]), Size: size}, err == nil
}

type mediaFile struct {
	size int64
	// set when the repository holds an LFS pointer
	oid string
	// absent when the file is in LFS or too large to hold
	content []byte
}

func readMedia(content []byte) mediaFile {
	if object, ok := parsePointer(content); ok {
		return mediaFile{size: object.Size, oid: object.OID}
	}
	if rest, ok := bytes.CutPrefix(content, []byte(unreadHeader)); ok {
		if size, err := strconv.ParseInt(string(bytes.TrimSpace(rest)), 10, 64); err == nil {
			return mediaFile{size: size}
		}
	}
	return mediaFile{size: int64(len(content)), content: content}
}
