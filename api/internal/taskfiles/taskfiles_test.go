package taskfiles

import (
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

var layout = Layout{BoardDir: "docs/board"}

func taskFile(front, body string) []byte {
	return []byte("---\n" + front + "\n---\n" + body)
}

func TestParseTaskShapes(t *testing.T) {
	files := map[string][]byte{
		"docs/board/tasks/S1-guard.md": taskFile(`id: "S1"
title: "guard the routers"
status: "in progress"
blocked_by: "Q26, J1"
owner: "Ron, Chinmay"
tester: ""
batch: 3
labels: ["sec:security", "area:be", "loose"]
size: "S"
added: "2026-09-25"
pr: [1944, "#1950", "chore/c1-ruff"]
done: ""`, "# S1\n\n## Done when\nit is.\n"),
		"docs/board/tasks/SS-2.md": taskFile(`id: SS-2
title: plain YAML
status: backlog
owner: [Nemanja, "Filip, Milan"]
labels:
  - type:bug
pr: chore/branch-name`, ""),
	}

	r := Parse(files, layout)
	if len(r.Problems) != 0 {
		t.Fatalf("unexpected problems: %+v", r.Problems)
	}
	if len(r.Tasks) != 2 {
		t.Fatalf("want 2 tasks, got %d", len(r.Tasks))
	}

	s1 := r.Tasks[0]
	check(t, "id", s1.ID, "S1")
	check(t, "status", s1.Status, "in progress")
	check(t, "blocked_by", s1.BlockedBy, "Q26, J1")
	checkDeep(t, "owners", s1.Owners, []string{"Ron", "Chinmay"})
	checkDeep(t, "testers", s1.Testers, []string(nil))
	checkDeep(t, "labels", s1.Labels, []Label{{"sec", "security"}, {"area", "be"}, {"", "loose"}})
	checkDeep(t, "prs", s1.PRs, []int{1944, 1950})
	check(t, "pr ref", s1.PRRef, "chore/c1-ruff")
	checkDeep(t, "custom", s1.Custom, []Field{{"batch", "3"}, {"size", "S"}})
	check(t, "body", s1.Body, "# S1\n\n## Done when\nit is.\n")

	ss2 := r.Tasks[1]
	checkDeep(t, "owners", ss2.Owners, []string{"Nemanja", "Filip", "Milan"})
	checkDeep(t, "labels", ss2.Labels, []Label{{"type", "bug"}})
	check(t, "pr ref", ss2.PRRef, "chore/branch-name")
}

func TestParseProblems(t *testing.T) {
	cases := []struct {
		name   string
		path   string
		file   []byte
		reason string
	}{
		{"no frontmatter", "docs/board/tasks/A1.md", []byte("# A1\n"), "no frontmatter"},
		{"unclosed", "docs/board/tasks/A1.md", []byte("---\nid: A1\n"), "not closed"},
		{"broken yaml", "docs/board/tasks/A1.md", taskFile("id: [A1", ""), "invalid YAML"},
		{"missing id", "docs/board/tasks/A1.md", taskFile("title: t\nstatus: backlog", ""), "missing required field id"},
		{"missing title", "docs/board/tasks/A1.md", taskFile("id: A1\nstatus: backlog", ""), "missing required field title"},
		{"missing status", "docs/board/tasks/A1.md", taskFile("id: A1\ntitle: t", ""), "missing required field status"},
		{"filename", "docs/board/tasks/B2-x.md", taskFile("id: A1\ntitle: t\nstatus: backlog", ""), "filename must start with the id"},
		{"prefix is not enough", "docs/board/tasks/A10.md", taskFile("id: A1\ntitle: t\nstatus: backlog", ""), "filename must start with the id"},
		{"nested two deep", "docs/board/tasks/old/new/A1.md", taskFile("id: A1\ntitle: t\nstatus: backlog", ""), "one epic folder"},
		{"archive nested two deep", "docs/board/archive/old/new/A1.md", taskFile("id: A1\ntitle: t\nstatus: done", ""), "one epic folder"},
		{"title is a list", "docs/board/tasks/A1.md", taskFile("id: A1\ntitle: [a, b]\nstatus: backlog", ""), `field "title"`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			r := Parse(map[string][]byte{c.path: c.file}, layout)
			if len(r.Tasks) != 0 || len(r.Problems) != 1 {
				t.Fatalf("want 1 problem and no tasks, got %d tasks, problems %+v", len(r.Tasks), r.Problems)
			}
			if !strings.Contains(r.Problems[0].Reason, c.reason) {
				t.Fatalf("reason %q does not mention %q", r.Problems[0].Reason, c.reason)
			}
		})
	}
}

func TestParseOverviewsAreNeverTasks(t *testing.T) {
	files := map[string][]byte{
		"docs/board/tasks/overview.md":          []byte("# overview"),
		"docs/board/archive/overview.md":        []byte("# overview"),
		"docs/board/archive/auth/overview.md":   []byte("# overview"),
		"docs/board/tasks/auth/overview.md":     []byte("# overview"),
		"docs/board/tasks/auth/notes.md":        []byte("# no id"),
		"docs/board/tasks/auth/A1.md":           taskFile("id: A1\ntitle: one\nstatus: backlog", ""),
		"docs/board/tasks/auth/sub/overview.md": []byte("# overview"),
		"docs/board/tasks/auth/OVERVIEW.md":     []byte("# not the overview file"),
	}
	r := Parse(files, layout)
	if len(r.Tasks) != 1 {
		t.Fatalf("want only A1, got %+v", r.Tasks)
	}
	if len(r.Overviews) != 1 || r.Overviews[0].Epic != "auth" {
		t.Errorf("want only the auth overview, got %+v", r.Overviews)
	}
	got := map[string]bool{}
	for _, p := range r.Problems {
		got[p.Path] = true
	}
	want := []string{"docs/board/tasks/auth/notes.md", "docs/board/tasks/auth/OVERVIEW.md", "docs/board/tasks/auth/sub/overview.md"}
	if len(got) != len(want) {
		t.Fatalf("want problems for %v, got %+v", want, r.Problems)
	}
	for _, p := range want {
		if !got[p] {
			t.Errorf("want a problem for %s, got %+v", p, r.Problems)
		}
	}
}

func TestParseReadsEpicOverviews(t *testing.T) {
	cases := map[string]struct{ content, body string }{
		"plain":     {"# Sign in\n", "# Sign in\n"},
		"wayfinder": {"---\nlabel: wayfinder:map\n---\n# Destination\n", "# Destination\n"},
		"other":     {"---\nlabel: something-else\n---\nbody\n", "body\n"},
		"crlf":      {"---\r\ntitle: t\r\n---\r\nbody\r\n", "body\n"},
		"bom":       {"\xef\xbb\xbf# Title\r\n", "# Title\n"},
	}
	for epic, c := range cases {
		t.Run(epic, func(t *testing.T) {
			path := "docs/board/tasks/" + epic + "/overview.md"
			r := Parse(map[string][]byte{path: []byte(c.content)}, layout)
			want := []Overview{{Epic: epic, Path: path, Body: c.body}}
			if !reflect.DeepEqual(r.Overviews, want) || len(r.Problems) != 0 {
				t.Errorf("got %+v with problems %+v, want %+v", r.Overviews, r.Problems, want)
			}
		})
	}
}

func TestParseReportsAnOverviewWithBrokenFrontmatter(t *testing.T) {
	cases := map[string]string{
		"invalid":  "---\nlabel: [unclosed\n---\n",
		"unclosed": "---\nlabel: wayfinder:map\n",
		"list":     "---\n- wayfinder:map\n---\n",
	}
	for name, content := range cases {
		t.Run(name, func(t *testing.T) {
			path := "docs/board/tasks/auth/overview.md"
			r := Parse(map[string][]byte{path: []byte(content)}, layout)
			if len(r.Overviews) != 0 || len(r.Problems) != 1 || r.Problems[0].Path != path {
				t.Errorf("want one problem and no overview, got %+v and %+v", r.Problems, r.Overviews)
			}
		})
	}
}

func TestParseAsksToRenameAMapFileInAnEpicFolder(t *testing.T) {
	r := Parse(map[string][]byte{
		"docs/board/tasks/auth/map.md":   []byte("---\nlabel: wayfinder:map\n---\n"),
		"docs/board/tasks/map.md":        []byte("# map"),
		"docs/board/archive/map.md":      []byte("# map"),
		"docs/board/archive/auth/map.md": []byte("# map"),
	}, layout)
	if len(r.Problems) != 1 || r.Problems[0].Path != "docs/board/tasks/auth/map.md" || !strings.Contains(r.Problems[0].Reason, "overview.md") {
		t.Errorf("want one problem that names overview.md, got %+v", r.Problems)
	}
	if len(r.Overviews) != 0 || len(r.Tasks) != 0 || len(r.Archived) != 0 {
		t.Errorf("want map.md read as nothing, got %+v", r)
	}
}

func TestParseAcceptsAnyStatusInTasksAndArchive(t *testing.T) {
	r := Parse(map[string][]byte{
		"docs/board/tasks/A1.md":   taskFile("id: A1\ntitle: t\nstatus: done", ""),
		"docs/board/archive/A2.md": taskFile("id: A2\ntitle: t\nstatus: wontfix", ""),
	}, layout)
	if len(r.Problems) != 0 || len(r.Tasks) != 1 || len(r.Archived) != 1 || r.Archived[0].Status != "wontfix" {
		t.Fatalf("want done in tasks and wontfix in archive with no problems, got %+v", r)
	}
}

func TestParseKeepsGoodFilesNextToBadOnes(t *testing.T) {
	files := map[string][]byte{
		"docs/board/tasks/A1.md":      taskFile("id: A1\ntitle: one\nstatus: backlog", ""),
		"docs/board/tasks/A1-copy.md": taskFile("id: A1\ntitle: copy\nstatus: backlog", ""),
		"docs/board/tasks/A2.md":      []byte("not a task"),
		"docs/board/archive/A3.md":    taskFile("id: A3\ntitle: old\nstatus: done\ndone: 2026-09-01", ""),
		"docs/board/README.md":        []byte("# not a task"),
		"docs/other/A4.md":            taskFile("id: A4\ntitle: elsewhere\nstatus: backlog", ""),
	}
	r := Parse(files, layout)
	if len(r.Tasks) != 1 || r.Tasks[0].Path != "docs/board/tasks/A1-copy.md" {
		t.Fatalf("want only the first A1 by path (A1-copy.md sorts before A1.md), got %+v", r.Tasks)
	}
	if len(r.Archived) != 1 || !r.Archived[0].Archived || r.Archived[0].Done != "2026-09-01" {
		t.Fatalf("want archived A3, got %+v", r.Archived)
	}
	if len(r.Problems) != 2 {
		t.Fatalf("want duplicate + broken file problems, got %+v", r.Problems)
	}
}

func TestParseEpicFolders(t *testing.T) {
	files := map[string][]byte{
		"docs/board/tasks/auth/A1.md":    taskFile("id: A1\ntitle: in folder\nstatus: backlog\nlabels: [\"type:bug\"]", ""),
		"docs/board/tasks/auth/A2.md":    taskFile("id: A2\ntitle: ignored labels\nstatus: backlog\nlabels: [\"epic:other\", \"theme:x\", \"area:be\"]", ""),
		"docs/board/tasks/B1.md":         taskFile("id: B1\ntitle: flat twin\nstatus: backlog", ""),
		"docs/board/tasks/E1.md":         taskFile("id: E1\ntitle: flat\nstatus: backlog\nlabels: [\"theme:legacy\"]", ""),
		"docs/board/tasks/billing/A1.md": taskFile("id: A1\ntitle: dup\nstatus: backlog", ""),
		"docs/board/archive/B1.md":       taskFile("id: B1\ntitle: archived twin\nstatus: done", ""),
		"docs/board/archive/auth/C1.md":  taskFile("id: C1\ntitle: old\nstatus: done", ""),
	}
	r := Parse(files, layout)

	byID := map[string]Task{}
	for _, task := range slices.Concat(r.Tasks, r.Archived) {
		byID[task.ID] = task
	}
	checkDeep(t, "A1 labels", byID["A1"].Labels, []Label{{"type", "bug"}, {"epic", "auth"}})
	checkDeep(t, "A2 labels", byID["A2"].Labels, []Label{{"area", "be"}, {"epic", "auth"}})
	checkDeep(t, "E1 labels", byID["E1"].Labels, []Label{{"theme", "legacy"}})
	checkDeep(t, "C1 labels", byID["C1"].Labels, []Label{{"epic", "auth"}})
	check(t, "A2 path", byID["A2"].Path, "docs/board/tasks/auth/A2.md")

	reasons := map[string]string{}
	for _, p := range r.Problems {
		reasons[p.Path] = p.Reason
	}
	if len(reasons) != 4 {
		t.Fatalf("want deprecation for A2 and B1 plus the duplicate, got %+v", r.Problems)
	}
	for _, p := range []string{"docs/board/tasks/auth/A2.md", "docs/board/tasks/E1.md"} {
		if !strings.Contains(reasons[p], "deprecated") {
			t.Errorf("%s: want a deprecation notice, got %q", p, reasons[p])
		}
	}
	if !strings.Contains(reasons["docs/board/tasks/B1.md"], "duplicate id B1") {
		t.Errorf("want duplicate across tasks and archive, got %q", reasons["docs/board/tasks/B1.md"])
	}
	if !strings.Contains(reasons["docs/board/tasks/auth/A2.md"], "remove the label") {
		t.Errorf("want remove-the-label advice inside a folder, got %q", reasons["docs/board/tasks/auth/A2.md"])
	}
	if !strings.Contains(reasons["docs/board/tasks/billing/A1.md"], "duplicate id A1") {
		t.Errorf("want duplicate across folders, got %q", reasons["docs/board/tasks/billing/A1.md"])
	}
}

func TestParseConfig(t *testing.T) {
	files := map[string][]byte{
		"docs/board/stages.md": []byte(`---
stages:
  - name: Backlog
    status: [backlog]
  - name: In review
    when: pr-open
  - name: Testing
    status: [testing, in qa]
    activity: true
---
# Stages
`),
		"docs/board/labels.md": []byte(`---
groups:
  type: [bug, feat]
  epic: []
colors:
  "type:bug": "#ff0000"
---
`),
		"docs/board/people.md": []byte(`---
people:
  - id: nemanja
    name: Nemanja Mudrinic
    aliases: [Nemanja]
    github: nmudrinic
  - id: research-agent
    name: Research agent
    kind: agent
---
| table | stays |
`),
		"docs/board/repos.md": []byte("---\ncode_repos: [acme/app, acme/web]\n---\n"),
	}
	r := Parse(files, layout)
	if len(r.Problems) != 0 {
		t.Fatalf("unexpected problems: %+v", r.Problems)
	}
	checkDeep(t, "stages", r.Config.Stages, []Stage{
		{Name: "Backlog", Statuses: []string{"backlog"}},
		{Name: "In review", WhenPROpen: true},
		{Name: "Testing", Statuses: []string{"testing", "in qa"}, Activity: true},
	})
	checkDeep(t, "label groups", r.Config.LabelGroups, []LabelGroup{
		{Name: "type", Values: []string{"bug", "feat"}},
		{Name: "epic", Values: []string{}},
	})
	checkDeep(t, "label colors", r.Config.LabelColors, map[string]string{"type:bug": "#ff0000"})
	checkDeep(t, "people", r.Config.People, []Person{
		{ID: "nemanja", Name: "Nemanja Mudrinic", Aliases: []string{"Nemanja"}, GitHub: "nmudrinic", Kind: KindHuman},
		{ID: "research-agent", Name: "Research agent", Kind: KindAgent},
	})
	checkDeep(t, "code repos", r.Config.CodeRepos, []string{"acme/app", "acme/web"})
}

func TestParseDoneStage(t *testing.T) {
	cases := []struct {
		name     string
		days     string
		want     int
		problems int
	}{
		{"default window", "", defaultDoneDays, 0},
		{"set window", "\n    days: 7", 7, 0},
		{"zero days", "\n    days: 0", defaultDoneDays, 1},
		{"text days", "\n    days: soon", defaultDoneDays, 1},
		{"fraction days", "\n    days: 1.5", defaultDoneDays, 1},
		{"list days", "\n    days: [3]", defaultDoneDays, 1},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			content := "---\nstages:\n  - name: Backlog\n    status: [backlog]\n  - name: Done\n    when: done" + c.days + "\n---\n"
			r := Parse(map[string][]byte{"docs/board/stages.md": []byte(content)}, layout)
			if len(r.Problems) != c.problems {
				t.Fatalf("want %d problems, got %+v", c.problems, r.Problems)
			}
			if c.problems > 0 && r.Problems[0].Path != "docs/board/stages.md" {
				t.Errorf("problem path %q", r.Problems[0].Path)
			}
			checkDeep(t, "stages", r.Config.Stages, []Stage{
				{Name: "Backlog", Statuses: []string{"backlog"}},
				{Name: "Done", WhenDone: true, Days: c.want},
			})
		})
	}
}

func TestParseSecondDoneStageIsAProblem(t *testing.T) {
	content := "---\nstages:\n  - name: Done\n    when: done\n  - name: Shipped\n    when: done\n    days: 3\n---\n"
	r := Parse(map[string][]byte{"docs/board/stages.md": []byte(content)}, layout)
	if len(r.Problems) != 1 || !strings.Contains(r.Problems[0].Reason, "Shipped") {
		t.Fatalf("want one problem about Shipped, got %+v", r.Problems)
	}
	checkDeep(t, "stages", r.Config.Stages, []Stage{{Name: "Done", WhenDone: true, Days: defaultDoneDays}})
}

func TestParseDoneStageWithStatusIsIgnored(t *testing.T) {
	content := "---\nstages:\n  - name: Done\n    when: done\n    status: [done]\n---\n"
	r := Parse(map[string][]byte{"docs/board/stages.md": []byte(content)}, layout)
	if len(r.Problems) != 1 || r.Config.Stages != nil {
		t.Fatalf("want the file ignored with one problem, got %+v %+v", r.Problems, r.Config.Stages)
	}
}

func TestParseInvalidConfigIsIgnored(t *testing.T) {
	cases := map[string]string{
		"docs/board/stages.md": "---\nstages:\n  - status: [backlog]\n---\n",
		"docs/board/labels.md": "---\ngroups: [type]\n---\n",
		"docs/board/people.md": "# no frontmatter\n",
		"docs/board/repos.md":  "---\ncode_repos: [not-a-repo]\n---\n",
	}
	for p, content := range cases {
		r := Parse(map[string][]byte{p: []byte(content)}, layout)
		if len(r.Problems) != 1 || r.Problems[0].Path != p {
			t.Fatalf("%s: want one problem, got %+v", p, r.Problems)
		}
		if r.Config.Stages != nil || r.Config.LabelGroups != nil || r.Config.People != nil || r.Config.CodeRepos != nil {
			t.Fatalf("%s: invalid config must be ignored, got %+v", p, r.Config)
		}
	}
}

func TestParseInvalidPeople(t *testing.T) {
	cases := map[string]string{
		"no id":        "---\npeople:\n  - name: Ann\n---\n",
		"duplicate id": "---\npeople:\n  - id: ann\n    name: Ann\n  - id: Ann\n    name: Ann B\n---\n",
		"unknown kind": "---\npeople:\n  - id: ann\n    name: Ann\n    kind: robot\n---\n",
		"no name":      "---\npeople:\n  - id: ann\n---\n",
	}
	for name, content := range cases {
		r := Parse(map[string][]byte{"docs/board/people.md": []byte(content)}, layout)
		if len(r.Problems) != 1 || r.Config.People != nil {
			t.Errorf("%s: want one problem and no people, got %+v / %+v", name, r.Problems, r.Config.People)
		}
	}
}

func TestParseRealRepo(t *testing.T) {
	root := os.Getenv("FUDA_REAL_REPO")
	if root == "" {
		t.Skip("set FUDA_REAL_REPO to a checkout with docs/board to run")
	}
	files := map[string][]byte{}
	err := filepath.WalkDir(filepath.Join(root, "docs/board"), func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, _ := filepath.Rel(root, p)
		content, err := os.ReadFile(p)
		files[filepath.ToSlash(rel)] = content
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	r := Parse(files, layout)

	counts := map[string]int{}
	for _, task := range r.Tasks {
		counts[task.Status]++
	}
	t.Logf("tasks %d, archived %d, by status %v", len(r.Tasks), len(r.Archived), counts)
	t.Logf("config: %d stages, %d label groups, %d people", len(r.Config.Stages), len(r.Config.LabelGroups), len(r.Config.People))
	for _, p := range r.Problems {
		t.Errorf("problem: %s: %s", p.Path, p.Reason)
	}
}

func check(t *testing.T, what, got, want string) {
	t.Helper()
	if got != want {
		t.Errorf("%s: got %q, want %q", what, got, want)
	}
}

func checkDeep(t *testing.T, what string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s:\n got  %#v\n want %#v", what, got, want)
	}
}
