package board

import (
	"errors"
	"net/url"
	"slices"
	"strings"
)

var errLink = errors.New("not a link to a Task or a Doc")

func LinkPath(link string) (string, error) {
	parsed, err := url.Parse(link)
	if err != nil {
		return "", err
	}
	host := Host(parsed.Host)
	count, ok := RepoParts[host]
	if parsed.Scheme != "fuda" || parsed.User != nil || !ok || host == HostLocal {
		return "", errLink
	}
	parts := strings.Split(strings.TrimPrefix(parsed.EscapedPath(), "/"), "/")
	if len(parts) < count+2 {
		return "", errLink
	}
	for i, part := range parts {
		parts[i], err = url.PathUnescape(part)
		if err != nil || slices.Contains([]string{"", ".", ".."}, parts[i]) || strings.Contains(parts[i], "/") {
			return "", errLink
		}
	}
	id := ID{Host: host, Repo: strings.Join(parts[:count], "/")}
	if !id.valid() {
		return "", errLink
	}
	kind, target := parts[count], parts[count+1:]
	switch {
	case kind == "task" && len(target) == 1:
		return id.Path() + "/?task=" + url.QueryEscape(target[0]), nil
	case kind == "docs":
		doc := url.URL{Path: "/docs/" + strings.Join(target, "/")}
		return id.Path() + doc.EscapedPath(), nil
	}
	return "", errLink
}
