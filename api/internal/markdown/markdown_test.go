package markdown

import "testing"

func TestTitle(t *testing.T) {
	if got := Title([]byte("intro\n# The title\n## sub"), "fallback"); got != "The title" {
		t.Errorf("got %q", got)
	}
	if got := Title([]byte("no heading"), "fallback"); got != "fallback" {
		t.Errorf("got %q", got)
	}
}
