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
	DocsRoot   = "docs"
	Dir        = "docs/board"
	WorkBranch = "main"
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

// File is what a Source lists. A Media file too large to hold has a Size and no Content.
type File struct {
	Content []byte
	Size    int64
}

func NewFile(content []byte) File {
	return File{Content: content, Size: int64(len(content))}
}

// Holds reports whether a Source reads the content of a listed file.
func Holds(name string, size int64) bool {
	_, isAsset := AssetType(name)
	return !isAsset || size <= MaxAssetSize
}

func markdownContents(files map[string]File) map[string][]byte {
	contents := map[string][]byte{}
	for name, file := range files {
		if strings.EqualFold(path.Ext(name), ".md") {
			contents[name] = file.Content
		}
	}
	return contents
}

const (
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

func readMedia(file File) mediaFile {
	if object, ok := parsePointer(file.Content); ok {
		return mediaFile{size: object.Size, oid: object.OID}
	}
	return mediaFile{size: file.Size, content: file.Content}
}
