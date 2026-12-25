package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"fuda/internal/board"
	"fuda/internal/guide"
	"fuda/internal/version"
)

type api struct {
	log    *slog.Logger
	boards *board.Registry
	logins []Login
}

type boardHandler func(w http.ResponseWriter, r *http.Request, service *board.Service)

func (a api) routes(mux *http.ServeMux) {
	for host, count := range board.RepoParts {
		prefix := "/api/" + string(host)
		for i := range count {
			prefix += "/{" + repoPart(i) + "}"
		}
		for pattern, handler := range map[string]boardHandler{
			"GET /board":              a.board,
			"GET /tasks/{id}":         a.task,
			"POST /tasks/{id}/move":   a.move,
			"POST /tasks/{id}/assign": a.assign,
			"GET /tasks/{id}/source":  a.taskSource,
			"POST /tasks/{id}/save":   a.taskSave,
			"GET /search":             a.search,
			"GET /archive":            a.archive,
			"GET /links":              a.links,
			"GET /docs":               a.doc,
			"GET /docs/list":          a.docList,
			"GET /docs/source":        a.docSource,
			"POST /docs/save":         a.docSave,
			"GET /files":              a.file,
			"POST /media":             a.addMedia,
			"POST /sync":              a.sync,
		} {
			method, suffix, _ := strings.Cut(pattern, " ")
			mux.HandleFunc(method+" "+prefix+suffix, a.onBoard(host, count, handler))
		}
	}
	mux.HandleFunc("GET /api/boards", a.boardList)
	mux.HandleFunc("GET /api/version", a.version)
	mux.HandleFunc("GET /api/guide", a.guideList)
	mux.HandleFunc("GET /api/guide/{slug}", a.guidePage)
}

func repoPart(i int) string {
	return "repo" + strconv.Itoa(i)
}

func (a api) onBoard(host board.Host, count int, handler boardHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		parts := make([]string, count)
		for i := range parts {
			parts[i] = r.PathValue(repoPart(i))
		}
		ctx, err := a.withToken(w, r, host)
		if err != nil {
			a.result(w, nil, err)
			return
		}
		service, err := a.boards.Get(ctx, board.ID{Host: host, Repo: strings.Join(parts, "/")})
		if err != nil {
			a.result(w, nil, err)
			return
		}
		handler(w, r.WithContext(ctx), service)
	}
}

func (a api) withToken(w http.ResponseWriter, r *http.Request, host board.Host) (context.Context, error) {
	if host == board.HostLocal {
		return r.Context(), nil
	}
	login := a.loginFor(host)
	if login == nil {
		return nil, board.ErrNotFound
	}
	token, err := login.Token(w, r)
	if err != nil {
		return nil, board.ErrUnauthorized
	}
	return board.WithToken(r.Context(), token), nil
}

func (a api) loginFor(host board.Host) Login {
	for _, login := range a.logins {
		if login.Host() == host {
			return login
		}
	}
	return nil
}

type boardListing struct {
	Host  board.Host `json:"host"`
	Repo  string     `json:"repo"`
	Path  string     `json:"path"`
	Title string     `json:"title"`
}

type hostStatus struct {
	Host     board.Host `json:"host"`
	LoggedIn bool       `json:"loggedIn"`
	Login    string     `json:"login"`
	Error    string     `json:"error,omitempty"`

	InstallURL   string `json:"installUrl,omitempty"`
	AppInstalled *bool  `json:"appInstalled,omitempty"`
}

type boardListResponse struct {
	Boards []boardListing `json:"boards"`
	Hosts  []hostStatus   `json:"hosts"`
}

func (a api) boardList(w http.ResponseWriter, r *http.Request) {
	response := boardListResponse{Boards: []boardListing{}, Hosts: []hostStatus{}}
	if ids, err := a.boards.List(r.Context(), board.HostLocal); err == nil {
		response.Boards = append(response.Boards, listings(ids)...)
	}
	for _, login := range a.logins {
		status := hostStatus{Host: login.Host(), Login: "/auth/" + string(login.Host()) + "/login", InstallURL: a.boards.InstallURL(login.Host())}
		ctx, err := a.withToken(w, r, login.Host())
		if err == nil {
			var ids []board.ID
			ids, err = a.boards.List(ctx, login.Host())
			response.Boards = append(response.Boards, listings(ids)...)
		}
		switch {
		case err == nil:
			status.LoggedIn = true
			status.AppInstalled = a.boards.AppInstalled(ctx, login.Host())
		case errors.Is(err, board.ErrUnauthorized):
		default:
			a.log.Warn("could not list Boards", "host", login.Host(), "error", err)
			status.LoggedIn = true
			status.Error = "could not list Boards"
		}
		response.Hosts = append(response.Hosts, status)
	}
	a.json(w, http.StatusOK, response)
}

func listings(ids []board.ID) []boardListing {
	listing := make([]boardListing, 0, len(ids))
	for _, id := range ids {
		listing = append(listing, boardListing{Host: id.Host, Repo: id.Repo, Path: id.Path(), Title: path.Base(id.Repo)})
	}
	return listing
}

func (a api) board(w http.ResponseWriter, r *http.Request, service *board.Service) {
	view, ready := service.Board()
	if !ready {
		a.json(w, http.StatusServiceUnavailable, view)
		return
	}
	canWrite, err := service.CanWrite(r.Context())
	if errors.Is(err, board.ErrUnauthorized) {
		a.result(w, nil, err)
		return
	}
	if err != nil {
		a.log.Warn("write access could not be checked; showing a read-only board", "error", err)
	}
	view.ReadOnly = !canWrite
	me, err := service.Me(r.Context())
	if err != nil {
		a.log.Warn("the logged-in user could not be read", "error", err)
	}
	view.Me = me
	a.json(w, http.StatusOK, view)
}

func (a api) task(w http.ResponseWriter, r *http.Request, service *board.Service) {
	view, err := service.Task(r.PathValue("id"))
	a.result(w, view, err)
}

func (a api) move(w http.ResponseWriter, r *http.Request, service *board.Service) {
	var req board.MoveRequest
	if !a.decode(w, r, &req) {
		return
	}
	req.TaskID = r.PathValue("id")
	a.saved(w, service.Move(r.Context(), req))
}

func (a api) assign(w http.ResponseWriter, r *http.Request, service *board.Service) {
	var req board.AssignRequest
	if !a.decode(w, r, &req) {
		return
	}
	req.TaskID = r.PathValue("id")
	a.saved(w, service.Assign(r.Context(), req))
}

func (a api) decode(w http.ResponseWriter, r *http.Request, into any) bool {
	return a.decodeWithin(w, r, into, 4<<10)
}

func (a api) decodeWithin(w http.ResponseWriter, r *http.Request, into any, limit int64) bool {
	if r.Header.Get("Content-Type") != "application/json" {
		a.json(w, http.StatusUnsupportedMediaType, map[string]string{"error": "send application/json"})
		return false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit)).Decode(into); err != nil {
		a.json(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return false
	}
	return true
}

func (a api) saved(w http.ResponseWriter, err error) {
	if err != nil {
		a.result(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a api) search(w http.ResponseWriter, r *http.Request, service *board.Service) {
	a.json(w, http.StatusOK, service.Search(r.URL.Query().Get("q")))
}

func (a api) archive(w http.ResponseWriter, _ *http.Request, service *board.Service) {
	a.json(w, http.StatusOK, service.Archive())
}

func (a api) links(w http.ResponseWriter, _ *http.Request, service *board.Service) {
	data, err := service.Links()
	a.result(w, data, err)
}

func (a api) doc(w http.ResponseWriter, r *http.Request, service *board.Service) {
	view, err := service.Doc(r.URL.Query().Get("path"))
	a.result(w, view, err)
}

func (a api) docList(w http.ResponseWriter, _ *http.Request, service *board.Service) {
	a.json(w, http.StatusOK, service.Docs())
}

func (a api) docSource(w http.ResponseWriter, r *http.Request, service *board.Service) {
	source, err := service.DocSource(r.Context(), r.URL.Query().Get("path"))
	a.result(w, source, err)
}

const textSaveLimit = 4 << 20

func (a api) docSave(w http.ResponseWriter, r *http.Request, service *board.Service) {
	var req board.SaveDocRequest
	if !a.decodeWithin(w, r, &req, textSaveLimit) {
		return
	}
	saved, err := service.SaveDoc(r.Context(), req)
	a.textSaved(w, r, service, saved, err)
}

func (a api) taskSource(w http.ResponseWriter, r *http.Request, service *board.Service) {
	source, err := service.TaskSource(r.Context(), r.PathValue("id"))
	a.result(w, source, err)
}

func (a api) taskSave(w http.ResponseWriter, r *http.Request, service *board.Service) {
	var req board.SaveTaskRequest
	if !a.decodeWithin(w, r, &req, textSaveLimit) {
		return
	}
	req.TaskID = r.PathValue("id")
	saved, err := service.SaveTask(r.Context(), req)
	a.textSaved(w, r, service, saved, err)
}

func (a api) textSaved(w http.ResponseWriter, r *http.Request, service *board.Service, saved board.SavedDoc, err error) {
	a.result(w, saved, err)
	// answer first: the sync after a write is slow and the Save state covers only the write
	_ = http.NewResponseController(w).Flush()
	service.RefreshAfterSave(context.WithoutCancel(r.Context()), err)
}

func (a api) file(w http.ResponseWriter, r *http.Request, service *board.Service) {
	file, err := service.OpenMedia(r.Context(), r.URL.Query().Get("path"))
	if err != nil {
		a.result(w, nil, err)
		return
	}
	defer func() { _ = file.Close() }()
	w.Header().Set("Content-Type", file.ContentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
	w.Header().Set("Cache-Control", "private, max-age=300")
	// answers requests for a part of the file, which a video needs to seek
	http.ServeContent(w, r, "", time.Time{}, file)
}

const mediaUploadTime = 10 * time.Minute

func (a api) addMedia(w http.ResponseWriter, r *http.Request, service *board.Service) {
	// like application/json elsewhere, another site cannot send this type without a preflight
	if r.Header.Get("Content-Type") != "application/octet-stream" {
		a.json(w, http.StatusUnsupportedMediaType, map[string]string{"error": "send application/octet-stream"})
		return
	}
	// a large file on a slow line takes longer than the server allows other requests
	_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(mediaUploadTime))
	body := bytes.NewBuffer(make([]byte, 0, min(max(r.ContentLength, 0), board.MaxMediaSize)+bytes.MinRead))
	if _, err := body.ReadFrom(http.MaxBytesReader(w, r.Body, board.MaxMediaSize)); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			a.result(w, nil, board.ErrMediaTooLarge)
			return
		}
		a.json(w, http.StatusBadRequest, map[string]string{"error": "the file did not arrive"})
		return
	}
	added, err := service.AddMedia(r.Context(), r.URL.Query().Get("name"), body.Bytes())
	a.result(w, added, err)
	if err == nil && service.LocalMedia() {
		_ = http.NewResponseController(w).Flush()
		service.RefreshAfterSave(context.WithoutCancel(r.Context()), nil)
	}
}

func (a api) version(w http.ResponseWriter, _ *http.Request) {
	a.json(w, http.StatusOK, map[string]string{"version": version.Fuda, "boardFormat": version.BoardFormat})
}

func (a api) guideList(w http.ResponseWriter, _ *http.Request) {
	a.json(w, http.StatusOK, guide.List())
}

func (a api) guidePage(w http.ResponseWriter, r *http.Request) {
	page, err := guide.Read(r.PathValue("slug"))
	if errors.Is(err, guide.ErrNotFound) {
		err = board.ErrNotFound
	}
	a.result(w, page, err)
}

func (a api) sync(w http.ResponseWriter, r *http.Request, service *board.Service) {
	if !service.RequestSync(r.Context()) {
		a.json(w, http.StatusTooManyRequests, map[string]string{"error": "a sync ran moments ago; try again shortly"})
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a api) result(w http.ResponseWriter, v any, err error) {
	var conflict *board.ConflictError
	switch {
	case errors.Is(err, board.ErrNotFound):
		a.json(w, http.StatusNotFound, map[string]string{"error": "not found"})
	case errors.Is(err, board.ErrUnauthorized):
		a.json(w, http.StatusUnauthorized, map[string]string{"error": "login required"})
	case errors.Is(err, board.ErrForbidden):
		a.json(w, http.StatusForbidden, map[string]string{"error": "no access"})
	case errors.Is(err, board.ErrBranchMissing):
		a.json(w, http.StatusNotFound, map[string]string{"error": err.Error(), "code": "no-main-branch"})
	case errors.Is(err, board.ErrNotMovable), errors.Is(err, board.ErrNotEditable), errors.Is(err, board.ErrProtectedBranch):
		a.json(w, http.StatusForbidden, map[string]string{"error": err.Error()})
	case errors.Is(err, board.ErrTooLarge), errors.Is(err, board.ErrMediaTooLarge):
		a.json(w, http.StatusRequestEntityTooLarge, map[string]string{"error": sentinel(err, board.ErrTooLarge, board.ErrMediaTooLarge)})
	case errors.Is(err, board.ErrQuota):
		a.log.Warn("Git LFS quota", "error", err)
		a.json(w, http.StatusInsufficientStorage, map[string]string{"error": board.ErrQuota.Error()})
	case errors.Is(err, board.ErrOffline):
		a.log.Warn("no connection", "error", err)
		a.json(w, http.StatusBadGateway, map[string]string{"error": board.ErrOffline.Error()})
	case errors.Is(err, board.ErrUnsupported):
		a.json(w, http.StatusNotImplemented, map[string]string{"error": board.ErrUnsupported.Error()})
	case errors.Is(err, board.ErrNoMedia):
		a.json(w, http.StatusForbidden, map[string]string{"error": err.Error()})
	case errors.Is(err, board.ErrBadMedia):
		a.json(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	case errors.Is(err, board.ErrPointer), errors.Is(err, board.ErrUnknownPerson), errors.Is(err, board.ErrUnreadable):
		a.json(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
	case errors.Is(err, board.ErrInvalidOwner):
		a.json(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	case errors.As(err, &conflict):
		a.json(w, http.StatusConflict, map[string]string{"error": conflict.Message})
	case err != nil:
		a.log.Error("request failed", "error", err)
		a.json(w, http.StatusInternalServerError, map[string]string{"error": "internal error"})
	default:
		a.json(w, http.StatusOK, v)
	}
}

// the message of the sentinel err wraps, without the details behind it
func sentinel(err error, known ...error) string {
	for _, candidate := range known {
		if errors.Is(err, candidate) {
			return candidate.Error()
		}
	}
	return err.Error()
}

func (a api) json(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		a.log.Error("encode response", "error", err)
	}
}
