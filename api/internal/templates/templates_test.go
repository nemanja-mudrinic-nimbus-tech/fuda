package templates

import (
	"reflect"
	"strings"
	"testing"

	"fuda/internal/board"
	"fuda/internal/guide"
	"fuda/internal/taskfiles"
	"fuda/internal/version"
)

func TestStagesAreTheDefaultStagesOfTheCode(t *testing.T) {
	columns := func(files map[string][]byte) []board.Column {
		parsed := taskfiles.Parse(files, taskfiles.Layout{BoardDir: board.Dir})
		if len(parsed.Problems) > 0 {
			t.Fatalf("problems: %v", parsed.Problems)
		}

		return board.Build(board.Inputs{Parsed: parsed}).Columns
	}

	got := columns(map[string][]byte{board.Dir + "/stages.md": Stages("FU")})
	if want := columns(nil); !reflect.DeepEqual(got, want) {
		t.Errorf("stages.md gives the columns\n%+v\nwithout it they are\n%+v", got, want)
	}

	if line := "\nformat: " + version.BoardFormat + "\n"; !strings.Contains(string(Stages("FU")), line) {
		t.Errorf("stages.md does not state Board format %s", version.BoardFormat)
	}
}

func guidePage(t *testing.T, slug string) string {
	t.Helper()
	page, err := guide.Read(slug)
	if err != nil {
		t.Fatal(err)
	}

	return page.Markdown
}

func TestGuideShowsTheTextOfTheTemplates(t *testing.T) {
	for _, tt := range []struct {
		page, after string
		template    []byte
	}{
		{"board-config", "## stages.md", Stages("<PREFIX>")},
		{"agent-guide", "## The skill", Skill},
		{"setup-a-repo", "## The first Task", FirstTask("<PREFIX>", "YYYY-MM-DD")},
	} {
		_, section, _ := strings.Cut(guidePage(t, tt.page), "\n"+tt.after)
		_, block, _ := strings.Cut(section, "\n```markdown\n")
		block, _, closed := strings.Cut(block, "\n```\n")
		if !closed || block+"\n" != string(tt.template) {
			t.Errorf("the markdown block under %q on the Guide page %s differs from the template:\n%s", tt.after, tt.page, block)
		}
	}

	// The Workflow page is itself the text to copy, below its own introduction.
	body, _ := strings.CutPrefix(string(Workflow), "# Workflow\n\n")
	if !strings.HasSuffix(guidePage(t, "workflow"), "\n\n"+body) {
		t.Error("the Guide page workflow does not end with the text of TASKS.md")
	}
}
