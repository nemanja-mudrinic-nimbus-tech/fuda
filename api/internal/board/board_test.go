package board

import (
	"context"
	"errors"
	"reflect"
	"slices"
	"testing"
	"time"

	"fuda/internal/taskfiles"
)

func task(id, status string, mods ...func(*taskfiles.Task)) taskfiles.Task {
	t := taskfiles.Task{ID: id, Title: id + " title", Status: status, Path: "docs/board/tasks/" + id + ".md"}
	for _, m := range mods {
		m(&t)
	}
	return t
}

func owners(names ...string) func(*taskfiles.Task) {
	return func(t *taskfiles.Task) { t.Owners = names }
}

func labels(ls ...taskfiles.Label) func(*taskfiles.Task) {
	return func(t *taskfiles.Task) { t.Labels = ls }
}

func body(b string) func(*taskfiles.Task) {
	return func(t *taskfiles.Task) { t.Body = b }
}

func blockedBy(b string) func(*taskfiles.Task) {
	return func(t *taskfiles.Task) { t.BlockedBy = b }
}

func columnOf(b Board, id string) string {
	for _, c := range b.Cards {
		if c.ID == id {
			return c.Column
		}
	}
	return ""
}

func card(b Board, id string) Card {
	for _, c := range b.Cards {
		if c.ID == id {
			return c
		}
	}
	return Card{}
}

func columnIDs(b Board) []string {
	ids := []string{}
	for _, c := range b.Columns {
		ids = append(ids, c.ID)
	}
	return ids
}

func TestDefaultColumnsWithoutStages(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{Tasks: []taskfiles.Task{
		task("A1", "backlog"),
		task("A2", "In Progress"),
		task("A3", "qa"),
	}}})

	want := []string{"backlog", "in-progress", "in-review", "merged", "testing", "validated", "done", "unknown-qa"}
	if got := columnIDs(b); !reflect.DeepEqual(got, want) {
		t.Fatalf("columns: got %v, want %v", got, want)
	}
	if !b.Columns[len(b.Columns)-1].Unknown {
		t.Error("unlisted status must give a column marked unknown")
	}
	if got := columnOf(b, "A2"); got != "in-progress" {
		t.Errorf("status matching is case-insensitive: got %q", got)
	}
	if got := columnOf(b, "A1"); got != "backlog" {
		t.Errorf("A1 column %q", got)
	}
}

func TestConfiguredStagesWithSeveralStatuses(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{
		Tasks: []taskfiles.Task{task("A1", "in qa"), task("A2", "testing"), task("A3", "blocked-ish")},
		Config: taskfiles.Config{Stages: []taskfiles.Stage{
			{Name: "Todo", Statuses: []string{"backlog"}},
			{Name: "Testing", Statuses: []string{"testing", "in qa"}},
		}},
	}})

	if got := columnIDs(b); !reflect.DeepEqual(got, []string{"todo", "testing", "unknown-blocked-ish"}) {
		t.Fatalf("columns: %v", got)
	}
	if columnOf(b, "A1") != "testing" || columnOf(b, "A2") != "testing" {
		t.Error("both statuses of a stage go to its column")
	}
}

func TestOpenPRMovesToReviewOnlyWhenAStageAllowsIt(t *testing.T) {
	tasks := []taskfiles.Task{task("A1", "in progress")}
	prs := map[string][]LinkedPR{"A1": {{Number: 42}}}

	withReview := Build(Inputs{Parsed: taskfiles.Result{Tasks: tasks}, OpenPRs: prs})
	if columnOf(withReview, "A1") != "in-review" {
		t.Error("default stages include In review")
	}
	if got := card(withReview, "A1").OpenPRs; !reflect.DeepEqual(got, []LinkedPR{{Number: 42}}) {
		t.Errorf("open PRs %v", got)
	}

	without := Build(Inputs{Parsed: taskfiles.Result{Tasks: tasks, Config: taskfiles.Config{Stages: []taskfiles.Stage{
		{Name: "Doing", Statuses: []string{"in progress"}},
	}}}, OpenPRs: prs})
	if columnOf(without, "A1") != "doing" {
		t.Error("without a pr-open stage the status decides")
	}
}

func TestClaimedTaskStaysInItsStatus(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{Tasks: []taskfiles.Task{task("A1", "backlog", owners("Ana"))}}})
	if columnOf(b, "A1") != "backlog" || len(b.Problems) != 0 {
		t.Error("an owner does not move a task or raise a problem")
	}
}

func TestReferencesAndBlocks(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{Tasks: []taskfiles.Task{
		task("SS-1", "backlog", blockedBy("SS-2, waiting on data"), body("See SS-3. Not SS-30 or SS-1.")),
		task("SS-2", "backlog"),
		task("SS-3", "backlog"),
	}}})

	c := card(b, "SS-1")
	check(t, "blocked by", c.BlockedByIDs, []string{"SS-2"})
	check(t, "references", c.References, []string{"SS-3"})
	check(t, "blocks", card(b, "SS-2").Blocks, []string{"SS-1"})
	check(t, "referenced by", card(b, "SS-3").ReferencedBy, []string{"SS-1"})
}

func TestPeopleFromConfigMatchIdsOnly(t *testing.T) {
	b := Build(Inputs{
		Parsed: taskfiles.Result{
			Tasks: []taskfiles.Task{task("A1", "backlog", owners("Nemanja", "nemanja", "Guest"))},
			Config: taskfiles.Config{People: []taskfiles.Person{
				{ID: "nemanja", Name: "Nemanja Mudrinic", Aliases: []string{"Nemanja"}, GitHub: "nmudrinic", Kind: taskfiles.KindHuman},
				{ID: "research-agent", Name: "Research agent", Kind: taskfiles.KindAgent},
			}},
		},
		OpenPRs: map[string][]LinkedPR{"A1": {{Number: 7, Author: "NMudrinic"}, {Number: 8, Author: "stranger"}}},
	})
	check(t, "facet", b.Facets.People, []Person{
		{ID: "nemanja", Name: "Nemanja Mudrinic", Aliases: []string{"Nemanja"}, GitHub: "nmudrinic", Kind: "human"},
		{ID: "research-agent", Name: "Research agent", Aliases: []string{}, Kind: "agent"},
	})
	check(t, "card owners", card(b, "A1").Owners, []string{"Nemanja", "nemanja", "Guest"})
	check(t, "problems", b.Problems, []Problem{
		{Path: "docs/board/tasks/A1.md", Reason: `owner "Nemanja" is not an id in people.md`},
		{Path: "docs/board/tasks/A1.md", Reason: `owner "Guest" is not an id in people.md`},
	})
	check(t, "pr authors", card(b, "A1").OpenPRs, []LinkedPR{{Number: 7, Author: "NMudrinic", AuthorID: "nemanja"}, {Number: 8, Author: "stranger"}})
}

func TestPeopleDerivedFoldUniqueFirstNames(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{Tasks: []taskfiles.Task{
		task("A1", "backlog", owners("Nemanja", "Jack")),
		task("A2", "backlog", owners("Nemanja Mudrinic", "Jack Westbrock", "Jack Black")),
	}}})
	var ids []string
	for _, p := range b.Facets.People {
		ids = append(ids, p.ID)
	}
	check(t, "facet", ids, []string{"Jack", "Jack Black", "Jack Westbrock", "Nemanja Mudrinic"})
	check(t, "derived person", b.Facets.People[0], Person{ID: "Jack", Name: "Jack", Aliases: []string{}, Kind: "human"})
	check(t, "A1 owners", card(b, "A1").Owners, []string{"Nemanja Mudrinic", "Jack"})
}

func TestLabelGroups(t *testing.T) {
	tasks := []taskfiles.Task{task("A1", "backlog", labels(
		taskfiles.Label{Group: "theme", Value: "security"},
		taskfiles.Label{Group: "area", Value: "be"},
		taskfiles.Label{Group: "type", Value: "spike"},
		taskfiles.Label{Value: "loose"},
	))}

	derived := Build(Inputs{Parsed: taskfiles.Result{Tasks: tasks}})
	check(t, "derived groups", derived.Facets.LabelGroups, []LabelGroup{
		{Name: "epic", Values: []string{"security"}},
		{Name: "area", Values: []string{"be"}},
		{Name: "type", Values: append(append([]string{}, defaultTypes...), "spike")},
		{Name: "label", Values: []string{"loose"}},
	})
	check(t, "card labels", card(derived, "A1").Labels, []string{"epic:security", "area:be", "type:spike", "label:loose"})

	configured := Build(Inputs{Parsed: taskfiles.Result{Tasks: tasks, Config: taskfiles.Config{LabelGroups: []taskfiles.LabelGroup{
		{Name: "type", Values: []string{"bug"}},
		{Name: "theme", Values: []string{"security"}},
	}}}})
	check(t, "configured groups are strict", configured.Facets.LabelGroups, []LabelGroup{
		{Name: "type", Values: []string{"bug"}},
		{Name: "epic", Values: []string{"security"}},
	})

	foldered := append(slices.Clone(tasks), task("A2", "backlog", labels(taskfiles.Label{Group: "epic", Value: "billing"})))
	withoutEpic := Build(Inputs{Parsed: taskfiles.Result{Tasks: foldered, Config: taskfiles.Config{LabelGroups: []taskfiles.LabelGroup{
		{Name: "area", Values: []string{"web"}},
	}}}})
	check(t, "epics always become a group", withoutEpic.Facets.LabelGroups, []LabelGroup{
		{Name: "area", Values: []string{"web"}},
		{Name: "epic", Values: []string{"billing", "security"}},
	})
}

func TestPrefixes(t *testing.T) {
	for id, want := range map[string]string{"SS-12": "SS", "S3b": "S", "TG-1": "TG", "0.1": "0", "N": "N"} {
		if got := IDPrefix(id); got != want {
			t.Errorf("IDPrefix(%q) = %q, want %q", id, got, want)
		}
	}
}

func TestSearch(t *testing.T) {
	tasks := []taskfiles.Task{task("A1", "backlog", body("Rotate the API key")), task("A2", "backlog")}
	check(t, "body match", Search(tasks, "api KEY"), []string{"A1"})
	check(t, "title match", Search(tasks, "a2 title"), []string{"A2"})
	check(t, "empty", Search(tasks, "  "), []string{})
}

func check(t *testing.T, what string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s:\n got  %#v\n want %#v", what, got, want)
	}
}

func TestLabelColorsAreDistinctWithinAGroupAndConfigurable(t *testing.T) {
	b := Build(Inputs{Parsed: taskfiles.Result{
		Tasks: []taskfiles.Task{task("A1", "backlog", labels(
			taskfiles.Label{Group: "epic", Value: "one"},
			taskfiles.Label{Group: "epic", Value: "two"},
			taskfiles.Label{Group: "type", Value: "bug"},
			taskfiles.Label{Group: "theme", Value: "three"},
		))},
		Config: taskfiles.Config{LabelColors: map[string]string{"theme:three": "#123456"}},
	}})
	c := b.Facets.LabelColors
	if c["epic:one"] == c["epic:two"] {
		t.Errorf("values in one group share a color: %v", c)
	}
	if c["type:bug"] != "#ef4444" {
		t.Errorf("type bug keeps its default color, got %q", c["type:bug"])
	}
	if c["epic:three"] != "#123456" {
		t.Errorf("configured color (theme folds into epic) wins, got %q", c["epic:three"])
	}
}

func TestEpicOverviewsCountTasksPerColumn(t *testing.T) {
	epic := labels(taskfiles.Label{Group: "epic", Value: "auth"})
	archived := task("A9", "done", epic)
	archived.Archived = true
	b := Build(Inputs{
		Parsed: taskfiles.Result{
			Tasks: []taskfiles.Task{
				task("A1", "backlog", epic),
				task("A2", "backlog", epic),
				task("A3", "in progress", epic),
				task("A4", "merged", epic),
				task("B1", "backlog"),
			},
			Archived: []taskfiles.Task{archived, task("B9", "done")},
			Overviews: []taskfiles.Overview{
				{Epic: "auth", Path: "docs/board/tasks/auth/overview.md", Body: "# Destination\n"},
			},
		},
		OpenPRs: map[string][]LinkedPR{"A3": {{Number: 7}}},
	})
	if len(b.Overviews) != 1 {
		t.Fatalf("want one overview, got %+v", b.Overviews)
	}
	o := b.Overviews[0]
	want := map[string]int{"backlog": 2, "in-review": 1, "merged": 1}
	if o.Epic != "auth" || o.Path != "docs/board/tasks/auth/overview.md" || o.Body != "# Destination\n" || !reflect.DeepEqual(o.Counts, want) || o.Archived != 1 {
		t.Errorf("unexpected overview %+v, want counts %v", o, want)
	}
}

func TestBoardWithoutOverviewsHasEmptyList(t *testing.T) {
	b := Build(Inputs{})
	if b.Overviews == nil || len(b.Overviews) != 0 {
		t.Errorf("want an empty, non-nil list, got %#v", b.Overviews)
	}
}

func archived(id, done string, mods ...func(*taskfiles.Task)) taskfiles.Task {
	t := task(id, "done", mods...)
	t.Archived = true
	t.Done = done
	t.Path = "docs/board/archive/" + id + ".md"
	return t
}

func TestDoneColumnHoldsTasksDoneWithinTheWindow(t *testing.T) {
	today := time.Date(2026, 10, 28, 15, 0, 0, 0, time.Local)
	b := Build(Inputs{Today: today, Parsed: taskfiles.Result{
		Tasks: []taskfiles.Task{task("A1", "backlog")},
		Archived: []taskfiles.Task{
			archived("A2", "2026-10-20", owners("Ana"), labels(taskfiles.Label{Group: "type", Value: "bug"})),
			archived("A3", "2026-10-28"),
			archived("A4", "2026-10-15"),
			archived("A5", "2026-10-14"),
			archived("A6", "not a date"),
			archived("A7", "2026-10-29"),
			archived("A8", ""),
		},
		Config: taskfiles.Config{Stages: []taskfiles.Stage{
			{Name: "Done", WhenDone: true, Days: 14},
			{Name: "Backlog", Statuses: []string{"backlog"}},
		}},
	}})

	var ids []string
	for _, c := range b.Cards {
		if c.Column == "done" {
			ids = append(ids, c.ID)
			if !c.Archived {
				t.Errorf("%s is not marked archived", c.ID)
			}
		}
	}
	if !reflect.DeepEqual(ids, []string{"A3", "A2", "A4"}) {
		t.Errorf("done column %v, want newest first within 14 days", ids)
	}
	last := b.Columns[len(b.Columns)-1]
	if last.ID != "done" || !last.Done || last.Days != 14 || len(last.Statuses) != 0 {
		t.Errorf("done column must be last with no statuses, got %+v", b.Columns)
	}
	if !slices.Contains(b.Facets.Statuses, "done") || !slices.ContainsFunc(b.Facets.People, func(p Person) bool { return p.Name == "Ana" }) {
		t.Errorf("facets must cover done cards, got %+v", b.Facets)
	}
	if !slices.Contains(b.Facets.LabelGroups[0].Values, "bug") {
		t.Errorf("label facets %+v", b.Facets.LabelGroups)
	}
}

func TestNoDoneStageKeepsArchivedTasksOffTheBoard(t *testing.T) {
	b := Build(Inputs{Today: time.Now(), Parsed: taskfiles.Result{
		Tasks:    []taskfiles.Task{task("A1", "backlog")},
		Archived: []taskfiles.Task{archived("A2", time.Now().Format(time.DateOnly))},
	}})
	if len(b.Cards) != 1 || slices.ContainsFunc(b.Columns, func(c Column) bool { return c.Done }) {
		t.Errorf("want only active cards and no done column, got %+v", b)
	}
}

func TestDoneColumnFollowsTheDateWithoutNewCommits(t *testing.T) {
	files := map[string][]byte{
		"docs/board/stages.md":     []byte("---\nstages:\n  - name: Backlog\n    status: [backlog]\n  - name: Done\n    when: done\n    days: 2\n---\n"),
		"docs/board/archive/A1.md": []byte("---\nid: A1\ntitle: t\nstatus: done\ndone: 2026-10-27\n---\n"),
		"docs/board/tasks/A2.md":   []byte("---\nid: A2\ntitle: t\nstatus: backlog\n---\n"),
	}
	s := NewService(fakeSource{files}, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "develop"})
	now := time.Date(2026, 10, 28, 23, 0, 0, 0, time.Local)
	s.now = func() time.Time { return now }
	doneCards := func() int {
		if err := s.Sync(context.Background()); err != nil {
			t.Fatal(err)
		}
		view, _ := s.Board()
		return len(slices.DeleteFunc(slices.Clone(view.Cards), func(c Card) bool { return c.Column != "done" }))
	}
	if got := doneCards(); got != 1 {
		t.Fatalf("want A1 in Done on day 2 of the window, got %d", got)
	}
	now = now.Add(2 * time.Hour)
	if got := doneCards(); got != 0 {
		t.Errorf("want A1 out of Done the next day, got %d", got)
	}
}

func TestDoneColumnFollowsTheDateWhenOpenPRsFail(t *testing.T) {
	files := map[string][]byte{
		"docs/board/stages.md":     []byte("---\nstages:\n  - name: Backlog\n    status: [backlog]\n  - name: Done\n    when: done\n    days: 1\n---\n"),
		"docs/board/repos.md":      []byte("---\ncode_repos: [acme/app]\n---\n"),
		"docs/board/archive/A1.md": []byte("---\nid: A1\ntitle: t\nstatus: done\ndone: 2026-10-28\n---\n"),
	}
	source := &failingPRSource{fakeSource: fakeSource{files}}
	s := NewService(source, Options{DocsRoot: "docs", BoardDir: "docs/board", WorkBranch: "develop"})
	now := time.Date(2026, 10, 28, 12, 0, 0, 0, time.Local)
	s.now = func() time.Time { return now }
	if err := s.Sync(context.Background()); err != nil {
		t.Fatal(err)
	}
	if view, _ := s.Board(); !slices.ContainsFunc(view.Cards, func(c Card) bool { return c.Column == "done" }) {
		t.Fatal("want A1 in Done on its done day")
	}
	source.fail = true
	now = now.AddDate(0, 0, 1)
	if err := s.Sync(context.Background()); err == nil {
		t.Fatal("want the open-PR error reported")
	}
	view, _ := s.Board()
	if slices.ContainsFunc(view.Cards, func(c Card) bool { return c.Column == "done" }) {
		t.Error("want A1 out of Done the next day even when open PRs fail")
	}
}

type failingPRSource struct {
	fakeSource
	fail bool
}

func (f *failingPRSource) OpenPRs(context.Context, string) ([]PullRequest, error) {
	if f.fail {
		return nil, errors.New("host is down")
	}
	return nil, nil
}
