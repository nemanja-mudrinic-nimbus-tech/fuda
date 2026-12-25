package localboard

import (
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"go.yaml.in/yaml/v3"

	"fuda/internal/board"
	"fuda/internal/source/local"
	"fuda/internal/taskfiles"
	"fuda/internal/templates"
)

const skillPath = ".claude/skills/fuda-tasks/SKILL.md"

// tasks comes last: until it moves, a rerun still sees the old layout and finishes an interrupted move.
var oldLayoutItems = append(append([]string{"archive", "media", "TASKS.md", "WORKFLOW.md"}, taskfiles.ConfigFiles...), "tasks")

var idPrefix = regexp.MustCompile(`^[A-Za-z]+$`)

type Plan struct {
	Moves       []Move
	NeedsPrefix bool

	root   string
	prefix string
	files  []newFile
}

type Move struct {
	From, To string
	Folder   bool
}

type Change struct {
	Action string
	Path   string
	From   string
}

const (
	Created = "created"
	Kept    = "kept"
	Moved   = "moved"
)

type newFile struct {
	path    string
	content []byte
}

// Prepare reads the folder and decides what Apply will do, so that every question is asked and
// every refusal made before anything is written.
func Prepare(root string, people, repos []string) (Plan, error) {
	p := Plan{root: root, files: []newFile{
		{path.Join(board.Dir, "TASKS.md"), templates.Workflow},
		{skillPath, templates.Skill},
	}}

	if len(people) > 0 {
		content, err := peopleFile(people)
		if err != nil {
			return Plan{}, err
		}

		p.files = append(p.files, newFile{path.Join(board.Dir, "people.md"), content})
	}

	if len(repos) > 0 {
		content := []byte("---\ncode_repos: [" + strings.Join(repos, ", ") + "]\n---\n")
		if err := validConfig("repos.md", content); err != nil {
			return Plan{}, err
		}

		p.files = append(p.files, newFile{path.Join(board.Dir, "repos.md"), content})
	}

	old, err := p.oldLayoutTasks()
	if err != nil {
		return Plan{}, err
	}

	// An interrupted move leaves part of an old Board in docs/board/ already, so both are read.
	parsed, err := p.readTasks(board.Dir)
	if err != nil {
		return Plan{}, err
	}

	tasks := slices.Concat(old, parsed.Tasks, parsed.Archived)
	// A first Task could take the id of one of these files once it is repaired.
	if len(tasks) == 0 && len(parsed.Problems) > 0 {
		return Plan{}, fmt.Errorf("fuda cannot read the files in %s/: run fuda check and fix the listed files first", board.Dir)
	}

	p.prefix = sharedPrefix(tasks)
	p.NeedsPrefix = len(tasks) == 0

	// Git keeps no empty folder, and without docs/board/tasks/ a code folder named tasks/ is read instead.
	if len(old) == 0 && len(parsed.Archived) > 0 && !local.TasksInBoardDir(root, board.Dir) {
		p.files = append(p.files, newFile{path: path.Join(board.Dir, "tasks", ".gitkeep")})
	}

	if len(old) > 0 {
		for _, item := range oldLayoutItems {
			if err := p.planMove(item); err != nil {
				return Plan{}, err
			}
		}
	}

	return p, nil
}

func sharedPrefix(tasks []taskfiles.Task) string {
	shared := ""
	for i, task := range tasks {
		prefix := board.IDPrefix(task.ID)
		if i > 0 && prefix != shared {
			return ""
		}

		shared = prefix
	}

	if ValidPrefix(shared) != nil {
		return ""
	}

	return shared
}

func ValidPrefix(prefix string) error {
	if !idPrefix.MatchString(prefix) {
		return fmt.Errorf("the id prefix %q must be letters only, such as FU", prefix)
	}

	return nil
}

func (p Plan) Apply(prefix string, today time.Time) ([]Change, error) {
	files := p.files
	if p.NeedsPrefix {
		if err := ValidPrefix(prefix); err != nil {
			return nil, err
		}

		p.prefix = prefix
		files = append(slices.Clip(files), newFile{
			path.Join(board.Dir, "tasks", prefix+"-1-first-tasks.md"),
			templates.FirstTask(prefix, today.Format(time.DateOnly)),
		})
	}

	files = append([]newFile{{path.Join(board.Dir, "stages.md"), templates.Stages(p.prefix)}}, files...)

	var changes []Change
	moved := map[string]bool{}
	for _, m := range p.Moves {
		inside, err := p.move(m)
		if err != nil {
			return changes, err
		}

		for _, c := range inside {
			moved[c.Path] = true
		}

		changes = append(changes, inside...)
	}

	for _, f := range files {
		if moved[f.path] {
			continue
		}

		action, err := p.create(f)
		if err != nil {
			return changes, err
		}

		changes = append(changes, Change{Action: action, Path: f.path})
	}

	return changes, nil
}

func (p Plan) disk(rel string) string {
	return filepath.Join(p.root, filepath.FromSlash(rel))
}

func (p Plan) oldLayoutTasks() ([]taskfiles.Task, error) {
	if local.TasksInBoardDir(p.root, board.Dir) {
		return nil, nil
	}

	// A code folder that is only named tasks/ holds no Task and stays where it is.
	parsed, err := p.readTasks("")
	if err != nil || len(parsed.Tasks) == 0 {
		return nil, err
	}

	return slices.Concat(parsed.Tasks, parsed.Archived), nil
}

func (p Plan) readTasks(dir string) (taskfiles.Result, error) {
	files := map[string][]byte{}
	for _, name := range []string{"tasks", "archive"} {
		err := filepath.WalkDir(p.disk(path.Join(dir, name)), func(file string, d fs.DirEntry, err error) error {
			if errors.Is(err, fs.ErrNotExist) {
				return nil
			}

			if err != nil || d.IsDir() || !strings.HasSuffix(d.Name(), ".md") {
				return err
			}

			rel, err := filepath.Rel(p.root, file)
			if err != nil {
				return err
			}

			files[filepath.ToSlash(rel)], err = os.ReadFile(file)

			return err
		})
		if err != nil {
			return taskfiles.Result{}, err
		}
	}

	return taskfiles.Parse(files, taskfiles.Layout{BoardDir: dir}), nil
}

func (p *Plan) planMove(from string) error {
	to := path.Join(board.Dir, from)
	source, err := os.Lstat(p.disk(from))
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}

	if err != nil {
		return err
	}

	_, err = os.Lstat(p.disk(to))
	if errors.Is(err, fs.ErrNotExist) {
		p.Moves = append(p.Moves, Move{From: from, To: to, Folder: source.IsDir()})
		return nil
	}

	if err != nil {
		return err
	}

	return fmt.Errorf("%s already exists, so %s cannot move there", to, from)
}

func (p Plan) move(m Move) ([]Change, error) {
	var changes []Change
	err := filepath.WalkDir(p.disk(m.From), func(file string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}

		rel, err := filepath.Rel(p.disk(m.From), file)
		if err != nil {
			return err
		}

		changes = append(changes, Change{
			Action: Moved,
			From:   path.Join(m.From, filepath.ToSlash(rel)),
			Path:   path.Join(m.To, filepath.ToSlash(rel)),
		})

		return nil
	})
	if err != nil {
		return nil, err
	}

	if err := os.MkdirAll(filepath.Dir(p.disk(m.To)), 0o755); err != nil {
		return nil, err
	}

	if err := os.Rename(p.disk(m.From), p.disk(m.To)); err != nil {
		return nil, err
	}

	return changes, nil
}

func (p Plan) create(f newFile) (string, error) {
	_, err := os.Lstat(p.disk(f.path))
	if err == nil {
		return Kept, nil
	}

	if !errors.Is(err, fs.ErrNotExist) {
		return "", err
	}

	if err := os.MkdirAll(filepath.Dir(p.disk(f.path)), 0o755); err != nil {
		return "", err
	}

	file, err := os.OpenFile(p.disk(f.path), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return "", err
	}

	_, err = file.Write(f.content)

	return Created, errors.Join(err, file.Close())
}

type person struct {
	ID     string `yaml:"id"`
	Name   string `yaml:"name"`
	GitHub string `yaml:"github,omitempty"`
}

func peopleFile(values []string) ([]byte, error) {
	list := make([]person, 0, len(values))
	for _, value := range values {
		parts := strings.Split(value, ",")
		for i := range parts {
			parts[i] = strings.TrimSpace(parts[i])
		}

		if len(parts) < 2 || len(parts) > 3 || parts[0] == "" || parts[1] == "" {
			return nil, fmt.Errorf(`--person %q is not "<id>, <name>[, <GitHub login>]"`, value)
		}

		entry := person{ID: parts[0], Name: parts[1]}
		if len(parts) == 3 {
			entry.GitHub = parts[2]
		}

		list = append(list, entry)
	}

	var out bytes.Buffer
	out.WriteString("---\n")
	encoder := yaml.NewEncoder(&out)
	encoder.SetIndent(2)
	if err := encoder.Encode(map[string][]person{"people": list}); err != nil {
		return nil, err
	}

	if err := encoder.Close(); err != nil {
		return nil, err
	}

	out.WriteString("---\n")

	return out.Bytes(), validConfig("people.md", out.Bytes())
}

func validConfig(name string, content []byte) error {
	if err := taskfiles.ValidateConfig(name, content); err != nil {
		return fmt.Errorf("%s would be invalid: %w", name, err)
	}

	return nil
}
