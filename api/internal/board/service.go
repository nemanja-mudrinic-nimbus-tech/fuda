package board

import (
	"context"
	"errors"
	"log/slog"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/sync/singleflight"

	"fuda/internal/markdown"
	"fuda/internal/taskfiles"
)

type Source interface {
	Head(ctx context.Context, branch string) (string, error)
	Files(ctx context.Context, branch string) (map[string][]byte, error)
}

var ErrBranchMissing = errors.New("the repository has no main branch")

var ErrNotFound = errors.New("not found")

var ErrUnauthorized = errors.New("login required")

var ErrForbidden = errors.New("no access")

type Options struct {
	Title      string
	DocsRoot   string
	BoardDir   string
	WorkBranch string
	Cooldown   time.Duration
	CacheDir   string
	Logger     *slog.Logger
	CodeURL    string
	PRLink     string
	Origin     Origin
	InCodeRepo bool
}

type Origin struct {
	Host Host   `json:"host"`
	Repo string `json:"repo"`
	URL  string `json:"url,omitempty"`
	Path string `json:"path"`
}

type Service struct {
	source Source
	opts   Options
	now    func() time.Time

	snapshot atomic.Pointer[snapshot]
	group    singleflight.Group

	mu          sync.Mutex
	lastRequest time.Time
	access      map[string]knownAccess
	logins      map[string]string
	status      SyncStatus
}

type SyncStatus struct {
	Branch      BranchStatus `json:"branch"`
	LastAttempt time.Time    `json:"lastAttempt"`
	LastError   string       `json:"lastError,omitempty"`
}

type BranchStatus struct {
	Branch   string    `json:"branch"`
	SHA      string    `json:"sha"`
	SyncedAt time.Time `json:"syncedAt"`
}

type snapshot struct {
	board   Board
	parsed  taskfiles.Result
	files   map[string][]byte
	reviews prsByTask
	docs    map[string][]byte
	assets  map[string][]byte
	links   LinkData
	byID    map[string]taskfiles.Task
	heads   map[string]string
	day     string
}

func NewService(source Source, opts Options) *Service {
	if opts.Logger == nil {
		opts.Logger = slog.New(slog.DiscardHandler)
	}
	return &Service{source: source, opts: opts, now: time.Now, access: map[string]knownAccess{}, logins: map[string]string{}}
}

type BoardView struct {
	Board
	Title  string     `json:"title"`
	PRLink string     `json:"prLink,omitempty"`
	Origin Origin     `json:"origin"`
	Sync   SyncStatus `json:"sync"`

	ReadOnly bool `json:"readOnly"`
	Me       *Me  `json:"me,omitempty"`
}

func (s *Service) Board() (BoardView, bool) {
	snap := s.snapshot.Load()
	if snap == nil {
		return BoardView{Title: s.opts.Title, PRLink: s.opts.PRLink, Origin: s.opts.Origin, Sync: s.Status()}, false
	}
	return BoardView{Title: s.opts.Title, PRLink: s.opts.PRLink, Origin: s.opts.Origin, Board: snap.board, Sync: s.Status()}, true
}

func (s *Service) Status() SyncStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.status
}

type TaskView struct {
	Card
	Path       string               `json:"path"`
	Custom     []taskfiles.Field    `json:"custom"`
	Activities []taskfiles.Activity `json:"activities"`
	Markdown   string               `json:"markdown"`
}

func (s *Service) Task(id string) (TaskView, error) {
	snap := s.snapshot.Load()
	if snap == nil {
		return TaskView{}, ErrNotFound
	}
	t, ok := snap.byID[id]
	if !ok {
		return TaskView{}, ErrNotFound
	}
	body, activities := taskfiles.SplitActivity(t.Body)
	view := TaskView{Path: t.Path, Custom: orEmpty(t.Custom), Activities: orEmpty(activities), Markdown: body}
	if card, found := snap.cardByID(id); found {
		view.Card = card
	} else {
		view.Card = archivedCard(t)
	}
	return view, nil
}

func (snap *snapshot) cardByID(id string) (Card, bool) {
	for _, c := range snap.board.Cards {
		if c.ID == id {
			return c, true
		}
	}
	return Card{}, false
}

func (s *Service) Search(query string) []string {
	snap := s.snapshot.Load()
	if snap == nil {
		return []string{}
	}
	return Search(snap.parsed.Tasks, query)
}

func (s *Service) Archive() []Card {
	snap := s.snapshot.Load()
	if snap == nil {
		return []Card{}
	}
	out := make([]Card, 0, len(snap.parsed.Archived))
	for _, t := range snap.parsed.Archived {
		out = append(out, archivedCard(t))
	}
	return out
}

var markdownLink = regexp.MustCompile(`\]\(([^)\s#]+)`)

func linksTo(t taskfiles.Task, repoPath string) bool {
	for _, m := range markdownLink.FindAllStringSubmatch(t.Body, -1) {
		if path.Clean(path.Join(path.Dir(t.Path), m[1])) == repoPath {
			return true
		}
	}
	return false
}

type DocView struct {
	Path      string   `json:"path"`
	Title     string   `json:"title"`
	Markdown  string   `json:"markdown"`
	Backlinks []string `json:"backlinks"`
}

func (s *Service) Doc(relative string) (DocView, error) {
	snap := s.snapshot.Load()
	if snap == nil {
		return DocView{}, ErrNotFound
	}
	repoPath := path.Clean(path.Join(s.opts.DocsRoot, relative))
	content, ok := snap.docs[repoPath]
	if !ok || !strings.HasPrefix(repoPath, s.opts.DocsRoot+"/") || s.isConfigFile(repoPath) {
		return DocView{}, ErrNotFound
	}
	name := path.Base(repoPath)
	backlinks := []string{}
	for _, t := range snap.parsed.Tasks {
		if linksTo(t, repoPath) {
			backlinks = append(backlinks, t.ID)
		}
	}
	return DocView{
		Path:      strings.TrimPrefix(repoPath, s.opts.DocsRoot+"/"),
		Title:     markdown.Title(content, name),
		Markdown:  string(content),
		Backlinks: backlinks,
	}, nil
}

type LinkData struct {
	Prefix   string            `json:"prefix"`
	DocsRoot string            `json:"docsRoot"`
	Docs     []string          `json:"docs"`
	Assets   []string          `json:"assets"`
	Tasks    map[string]string `json:"tasks"`
	CodeURL  string            `json:"codeUrl"`
}

func (s *Service) Links() (LinkData, error) {
	snap := s.snapshot.Load()
	if snap == nil {
		return LinkData{}, ErrNotFound
	}
	return snap.links, nil
}

func (s *Service) isConfigFile(repoPath string) bool {
	return path.Dir(repoPath) == path.Clean(s.opts.BoardDir) && slices.Contains(taskfiles.ConfigFiles, path.Base(repoPath))
}

func (s *Service) Docs() []string {
	snap := s.snapshot.Load()
	if snap == nil {
		return []string{}
	}
	taskRoots := []string{path.Join(s.opts.BoardDir, "tasks") + "/", path.Join(s.opts.BoardDir, "archive") + "/"}
	paths := []string{}
	for repoPath := range snap.docs {
		if s.isConfigFile(repoPath) || slices.ContainsFunc(taskRoots, func(root string) bool { return strings.HasPrefix(repoPath, root) }) {
			continue
		}
		paths = append(paths, strings.TrimPrefix(repoPath, s.opts.DocsRoot+"/"))
	}
	slices.Sort(paths)
	return paths
}

func (s *Service) Asset(repoPath string) ([]byte, string, error) {
	snap := s.snapshot.Load()
	if snap == nil {
		return nil, "", ErrNotFound
	}
	content, ok := snap.assets[path.Clean(repoPath)]
	if !ok {
		return nil, "", ErrNotFound
	}
	contentType, _ := AssetType(repoPath)
	return content, contentType, nil
}
