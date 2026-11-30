package markdown

import "strings"

func Title(source []byte, fallback string) string {
	for line := range strings.SplitSeq(string(source), "\n") {
		if heading, ok := strings.CutPrefix(line, "# "); ok {
			return strings.TrimSpace(heading)
		}
	}
	return fallback
}
