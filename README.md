# fuda

A kanban board and doc reader for teams that keep their tasks as markdown files in git.

A board is the `docs/board/` folder on `main` of a repository, and you choose which: a tickets repository of its own, named `fuda-<project>`, or a code repository that you list in `FUDA_GITHUB_BOARDS`. Each task is one file in `docs/board/tasks/` with YAML frontmatter (`status`, `owner`, `labels`, …).
fuda reads them from GitHub, Azure DevOps (log in with your Microsoft account) or a local checkout, and shows them as a board with filters,
a task reader and the repo's docs. People (and their AI agents) move tasks with ordinary commits.
On GitHub a person can also drag a card to another Stage: fuda commits that one `status` change as
the logged-in user, and pick a Task's Owners from the people in `people.md`, stored by id. Anyone who
can write to the repository can also edit a Doc or a Task's text in place, and add images and videos,
which are kept in Git LFS ([how](api/internal/guide/pages/02-setup-a-repo.md#images-and-videos)).

> Status: early development, in use on two repositories.

## Documentation

- **Using fuda on your repository:** the Guide inside the app, or
  [`api/internal/guide/pages`](api/internal/guide/pages): set up a repo, task format, board
  config, workflow, the agent guide, self-hosting.
- **How it works, why it works that way, the glossary and fuda's own tickets:** the fuda board repository
  `nimbus-tech-io/fuda-tickets` (private; ask a maintainer for access): `docs/architecture.md`,
  `docs/decisions.md`, `docs/adr/`, `docs/glossary.md`, and the tickets in `docs/board/tasks/`.
- **Changing fuda:** [CONTRIBUTING.md](CONTRIBUTING.md).
- **Moving `docs/board` into its own `fuda-` repository:** [CONTRIBUTING.md](CONTRIBUTING.md#move-docsboard-into-its-own-fuda--repository).

## Quick start

```sh
cp .env.example .env      # point FUDA_LOCAL_PATH at any checkout that has docs/board/tasks
make dev                  # API on :8080 and the app on http://localhost:5173
```

## Run the image

```sh
docker run -p 8080:8080 -v fuda-data:/data \
  -e FUDA_GITHUB_CLIENT_ID=<GitHub App client id> \
  -e FUDA_GITHUB_APP_SLUG=<GitHub App slug> fuda
```

Keep the volume: fuda saves its login cookie key there, and a new key logs everyone out. Serve fuda
over HTTPS; login cookies are `Secure` except on localhost.

People log in with the fuda GitHub App. fuda lists every `fuda-` repository they can read and the
App is installed on, plus the repositories named in `FUDA_GITHUB_BOARDS`, and reads each Board with that person's own token. There is no server token and
no shared password. Boards open at `/github/<owner>/<repo>/`; `/` lists them, or opens the only one.
The App must be installed on the organisation or user that owns the `fuda-` repositories. If it is not,
fuda shows a banner with an install link (built from `FUDA_GITHUB_APP_SLUG`). If a repository is missing, use
**Configure on GitHub** under the list of Boards, or **Repo not showing? Configure on GitHub** in the Board menu, to
give the App access; it appears when you return to fuda. Set up the App in the [Self-host guide](api/internal/guide/pages/08-self-host.md).

## Desktop app

Download the DMG from the latest GitHub Release: `arm64` for Apple Silicon, `amd64` for Intel. Log in with GitHub: fuda shows a code and opens GitHub, where
you type it. Azure DevOps works the same way, and you can be logged in to both. Each login token stays in your
OS keychain, and you can log out of one host or of all from the account menu in the top bar. The app checks for new releases and opens the download page when there is one.

On macOS the app also opens fuda links, such as `fuda://github/<owner>/<repo>/task/FU-47` or
`fuda://github/<owner>/<repo>/docs/architecture.md`. The "Copy link" button on a Task or a Doc copies one in
the desktop app, and the `https` address on that server in the web app. Whoever opens a fuda link needs
the desktop app installed and opened once. Local Boards have no links.

On macOS the app contains a `fuda` command: Help → Install the fuda command links it to
`/usr/local/bin/fuda`. `fuda init` writes the files a new Board starts with, or the ones a Board is
missing, and states the Board format and the id prefix in `stages.md` (`format: 0.3`, `prefix: FU`).
`fuda check` lists the Problems of the Board in a folder. See [Set up a repo](api/internal/guide/pages/02-setup-a-repo.md) and
[Desktop app](api/internal/guide/pages/09-desktop-app.md).

The DMG is ad-hoc signed, not notarized, so macOS blocks it the first time. See [Install on macOS](INSTALL.md) for the steps, with screenshots.

What changed in each version is in the [changelog](CHANGELOG.md). To publish a new version, see [How to release](HOW-TO-RELEASE.md).

## License

MIT
