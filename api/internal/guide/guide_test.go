package guide

import (
	"strings"
	"testing"
)

func TestPagesListInOrderWithTitles(t *testing.T) {
	pages := List()
	if len(pages) < 8 || pages[0].Slug != "overview" || pages[0].Title == "" {
		t.Fatalf("pages: %+v", pages)
	}
	for _, p := range pages {
		if _, err := Read(p.Slug); err != nil {
			t.Errorf("%s: %v", p.Slug, err)
		}
	}
}

func TestGuidePageKeepsItsLinksInsideTheGuide(t *testing.T) {
	page, err := Read("overview")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(page.Markdown, "(/guide/setup-a-repo)") {
		t.Errorf("guide link missing: %s", page.Markdown)
	}
	if _, err := Read("nope"); err == nil {
		t.Error("unknown page must fail")
	}
}
