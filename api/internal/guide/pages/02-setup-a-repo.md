# Set up a repo

A board is the `docs/board/` folder on `main` of a repository, and you choose where that repository
is. It can be a tickets repository of its own, named `fuda-<project>` (for example `fuda-eliot`;
fuda lists every `fuda-` repository the person can read), or a code repository that you list in
`FUDA_GITHUB_BOARDS` or `FUDA_AZURE_BOARDS`, with the tasks in its own `docs/board/`. fuda reads
and writes `main`, the only branch it uses, in both. Code repositories listed in `repos.md` put
their pull requests' tasks In review.

## Start with `fuda init`

With the macOS app installed, the `fuda` command writes the files of a Board. Install it once from
the app's menu, Help → Install the fuda command ([Desktop app](/guide/desktop-app#the-fuda-command)),
then run it in the repository that holds the Board:

```sh
fuda init                 # asks for the id prefix, for example FU
fuda init path/to/repo --prefix FU --person "ana, Ana Ilic, anailic" --repos acme/app,acme/web
fuda check                # lists the Problems of the Board
```

It works for a new Board in a repository of its own, a new Board inside a code repository, and a
Board that is missing some of these files. It never changes the text of a file that exists, so
running it again changes nothing:

| File | When |
|---|---|
| `docs/board/stages.md` | always: the default Stages and the id prefix ([Board config files](/guide/board-config#stagesmd-the-columns)) |
| `docs/board/TASKS.md` | always: the [workflow](/guide/workflow) |
| `.claude/skills/fuda-tasks/SKILL.md` | always: the [agent guide](/guide/agent-guide) |
| `docs/board/tasks/<PREFIX>-1-first-tasks.md` | when the Board has no Task, in `tasks/` or `archive/` |
| `docs/board/people.md` | only with `--person "<id>, <name>[, <GitHub login>]"`, which can be repeated |
| `docs/board/repos.md` | only with `--repos` |

`people.md` is left out unless you name people, because with it every owner who is not listed is
listed under Problems. `labels.md`, `WORKFLOW.md` and the files for
[Matt Pocock's skills](/guide/agent-guide#matt-pococks-skills) are yours to write. `fuda init` runs
no git command and creates nothing on GitHub or Azure DevOps: it prints what is left to do.

`--prefix` answers the question in advance. Without a terminal to ask in, a Board without Tasks and
without `--prefix` gets no files and the command fails. A Board with archived Tasks and no
`docs/board/tasks/` also gets an empty `docs/board/tasks/.gitkeep`, so that Git keeps the folder.
When `docs/board/` has Task files and fuda can read none of them, `fuda init` writes nothing: run
`fuda check` and fix the listed files first.

Without the macOS app, create the files yourself. Copy the text from
[Board config files](/guide/board-config), [Workflow](/guide/workflow), the
[agent guide](/guide/agent-guide) and [the first Task](#the-first-task) below.

### A Board with `tasks/` at the top

The desktop app also opens a folder that keeps `tasks/` at its top, but GitHub and Azure DevOps
Boards are read from `docs/board/` only. When there is no `docs/board/tasks/` and `tasks/` holds at
least one Task, `fuda init` moves the Board there: `tasks/`, `archive/`, `media/`, `stages.md`,
`labels.md`, `people.md`, `repos.md`, `TASKS.md` and `WORKFLOW.md`, those that exist. It lists them and asks
first; `--move` answers yes in advance. The text of the files does not change. When one of them
already exists in `docs/board/`, nothing is moved or written. Other files stay where they are, so a
`README.md` at the top no longer shows in the Docs view. Check links between a moved file and one
that stayed.

## What lives where

| Where | What | Read by |
|---|---|---|
| Board repo: task files (required) | `docs/board/tasks/*.md`, `docs/board/archive/*.md` | fuda and people |
| Board repo: board config (optional) | `docs/board/stages.md`, `labels.md`, `people.md`, `repos.md` | fuda and people |
| Board repo: instructions | `TASKS.md`, `WORKFLOW.md`, the agent guide | people and agents, never fuda |
| Code repos with their own tickets repository: pointer | The agent guide's pointer in `CLAUDE.md` / `AGENTS.md` | agents, never fuda |
| fuda's environment | GitHub App client id | fuda only |
| GitHub | who may read the repository: each person logs in with their own account | GitHub |

What the board looks like belongs to your repository. How fuda reaches it belongs to fuda's
environment.

## Folder layout

```
<board-repo>/                  a `fuda-<project>` repository, or a code repository you list; branch main
  docs/                        every markdown file here opens in the Docs reader and shows in its file tree
                               (except tasks, the archive and the board config files below)
    board/
      tasks/                   required: one file per task, flat
      archive/                 tasks off the board, any status (the Archive view)
      stages.md                optional: the columns
      labels.md                optional: label groups, values and colours
      people.md                optional: people, ids and agents
      repos.md                 optional: code repositories whose PRs put tasks In review
      TASKS.md                 recommended: the workflow, copied from this guide
      WORKFLOW.md              optional: your own rules; fuda ignores it
      media/                   images and videos added from fuda, kept in Git LFS
  .claude/skills/fuda-tasks/   the agent guide
```

Tasks sit directly in `tasks/`, or one level down in an epic folder: `tasks/<epic>/T-1.md`. The
folder name is the task's epic (it gets the label `epic:<folder>`), so moving a task to another epic
is a `git mv`. Deeper folders are listed under Problems. `archive/` follows the same layout.
Ids are unique across all folders. fuda reads and writes `main` of the board repository. It must be
able to push there directly: if `main` is protected, a move or a Save of a task's text fails with a
message saying so. In a tickets repository, allow fuda's users to push to `main` (a bypass rule or a
ruleset exception). In a code repository, the message tells them to change the task in a pull request
instead.

The In review column still comes from open pull requests in the code repositories listed in
`repos.md`.

## Editing Docs

Anyone who can write to the repository can click a Doc in the Docs view and edit it where it stands
(on a read-only Board a click does nothing). The Markdown syntax (`#`, `**`, `[]()`, bullets) is
hidden on every line the cursor is not on, and fuda writes your text back exactly as you typed it,
so only the lines you changed differ in the commit. Command-click or Ctrl-click a link to follow it.

On a GitHub or Azure Board, the first change shows Save and Discard at the top right. Save commits
the whole file to `main` as one commit (`docs: edit <path>`). Until then your text is a draft kept
in your browser, so a failed Save, a reload or a closed window loses nothing. Discard (or Escape)
drops it, asking first. fuda warns before you leave a page with an unsaved draft. A dot beside the
buttons shows the state: hollow for unsaved, yellow while saving, green once saved, red when the
Save failed.

If someone else changed the Doc after you started, fuda merges their changes with yours when they
touch different lines, and you Save again. When they touch the same lines, the page shows their
version, keeps your draft, and offers to copy your changes.

On a Board in a local folder (the desktop app), fuda writes the file about half a second after you
stop typing and when you leave the Doc, with no Save button and no draft. A file changed on disk
meanwhile is merged the same way.

Task files, the archive and the board config files are not editable in the Docs view, and fuda
cannot create, rename or delete Docs.

## Editing a task's text

In the task panel, anyone who can write to the repository clicks in a task's text and types; there
is no Edit button. It works like a Doc: the same editor, Save and Discard, drafts, conflicts, and on
a Board in a local folder writing as you type. These things differ:

- Only the text below the front matter is edited. Change the status and the owners with the panel's
  fields; change the title, labels or tester in the file. The `#` heading in the text is not the
  task's title, which comes from the front matter.
- The `## Activity` section stays a timeline under the text and cannot be edited here.
- Save and Discard sit under the text, not at the top right, and stay at the bottom of the panel
  while you scroll.
- `## Done when` stays where it is in the file, and a task id written without a link is plain text.
- Save commits one change to the task file, `Edit <id>`. Moving or assigning the task while you
  have unsaved text does not conflict with it.
- Closing the panel or following a link with unsaved text asks first and keeps the draft. Escape
  asks to discard it and leaves the panel open.
- A task held in review by an open pull request can be edited. Archived tasks cannot, and a file
  fuda cannot read is listed under Problems and fixed in the repository.

## Images and videos

Tasks and Docs can show images (PNG, JPEG, GIF, SVG, WebP) and videos (MP4, MOV, WebM) from the
`docs/` folder. `![name](file.png)` shows an image. A video shows as a player for `![name](file.mp4)`
and for a link to it that is alone on its line, also in a list or a quote; a video link in the middle
of a sentence stays a link. A link works on github.com too, where `![name](file.mp4)` looks broken.

A video is downloaded when you press Play. A file that cannot be shown leaves a box with the reason:
not found, too large, the LFS quota is used up, not supported on this Board, or no connection. If your
browser cannot play a video, the box links to the file in the repository.

### Adding them

On a GitHub Board and on a Board in a local folder, click in a task's text or in a Doc and:

- paste an image (a paste that also has text pastes the text),
- drag a file onto the text,
- type `/` at the start of a line or after a space and choose **Image or video**, or
- right-click and choose **Add image or video**. Hold Shift while you right-click to get your
  browser's own menu, with its spelling suggestions.

A file can be 50 MB at most. fuda turns PNG and JPEG images into WebP, which is much smaller, with
the same pixel size, and keeps GIF, SVG and WebP as they are. It does not keep the original.

On a GitHub Board the file is in your draft until you Save: Save uploads it to Git LFS and commits it
together with the text. If the upload fails, nothing is saved and your draft stays. Discard uploads
nothing. In a local folder fuda writes the file at once; you commit it.

Files go to `docs/board/media/` (`media/` in a tickets repository that keeps `tasks/` at its root),
named after the original with a short hash in front. With the first file fuda writes a
`.gitattributes` there that keeps everything in that folder in Git LFS. Removing a file from a text
does not delete the file.

Azure DevOps Boards cannot add files, and show a message for a file that is in Git LFS. Images
committed as normal files show there as everywhere.

### Git LFS on your machine

Anyone who clones the repository, or opens a local folder as a Board, needs
[Git LFS](https://git-lfs.com) to get the files. Run `git lfs install` once, then `git lfs pull` in a
clone made before that. Without it the folder holds only small pointer files, and fuda says to run
`git lfs pull`.

To add a file yourself or with an agent, put it in `docs/board/media/` with Git LFS installed and link
it from the text. If the folder does not exist yet, create it with this `.gitattributes`:

```
* filter=lfs diff=lfs merge=lfs -text
.gitattributes !filter !diff !merge text
```

Files committed as normal files anywhere under `docs/` still show, up to 5 MB each. Every sync
downloads them again, so prefer Git LFS. Files in LFS, and files in a local folder, have no such limit.

### Quotas

GitHub counts Git LFS for the whole organization or account, over all its repositories
([billing](https://docs.github.com/en/billing/concepts/product-billing/git-lfs)):

| Plan | Storage | Downloads per month | Largest file |
|---|---|---|---|
| Free | 10 GiB | 10 GiB | 2 GB |
| Team | 250 GiB | 250 GiB | 4 GB |

Every version of a file counts towards storage in full, and GitHub cannot delete a single file from
LFS. Without a payment method, LFS stops until the next month when the download quota is used up:
files that fuda has no copy of show a message, adding files fails, and the rest of the Board works.
fuda keeps a copy of every file it fetches and uses it for everyone who may read the Board, up to 2 GB
for all Boards together ([`FUDA_MEDIA_CACHE_MB`](/guide/self-host#settings)).

### Moving committed images to Git LFS

Optional. This commits pointers in place of the files of one folder and keeps the history as it is.
Start in a fresh clone: the third step throws away uncommitted changes.

1. Run `git lfs install`.
2. Add a `.gitattributes` with the two lines above to the folder with the images, for example
   `docs/board/assets/`, and commit it. Git now reports the images as changed; that is expected.
3. Move them, naming every file type in the folder:
   ```sh
   git lfs migrate import --no-rewrite --yes -m "Move images to Git LFS" docs/board/assets/*.png docs/board/assets/*.jpg
   ```
4. Run `git lfs checkout` to get the real files back into your folder, then `git push`.

The old files stay in the history of the repository.

## The first Task

The Task `fuda init` adds to a new Board, as `docs/board/tasks/<PREFIX>-1-first-tasks.md`, with your
prefix and today's date:

```markdown
---
id: "<PREFIX>-1"
title: "Add the first real Tasks"
status: "backlog"
blocked_by: ""
owner: ""
labels: []
added: "YYYY-MM-DD"
claimed: ""
---
# <PREFIX>-1: Add the first real Tasks

Each Task is one file like this one in `docs/board/tasks/`. The rules are in `docs/board/TASKS.md`.

## Done when
The work you know about is on the Board as Tasks.
```

## Checklist

1. Run `fuda init`, or create the files yourself: `stages.md` ([Board config files](/guide/board-config)),
   `TASKS.md` ([Workflow](/guide/workflow)), the [agent guide](/guide/agent-guide) and a first Task.
2. Add or migrate tasks in `docs/board/tasks/` ([Task format](/guide/task-format)). An agent with
   the agent guide can migrate an old backlog.
3. Optionally add `labels.md`, `people.md` and `repos.md` ([Board config files](/guide/board-config)).
4. When the board is a tickets repository, add the `CLAUDE.md` pointer to each code repository.
5. Optionally make the code repositories' CI skip pull requests that only touch `docs/board/` ([Workflow](/guide/workflow#ci-cd)).
6. Run `fuda check`, or try it locally ([Run locally](/guide/run-locally)), and fix anything listed
   under Problems.
7. Push to `main`. For a tickets repository, the name starts with `fuda-`; for a code repository, list
   it in `FUDA_GITHUB_BOARDS` or `FUDA_AZURE_BOARDS`. Install the fuda GitHub App on the organisation
   or user that owns it, and deploy fuda ([Self-host](/guide/self-host)). Everyone who can read the
   repository sees it as a Board. A repository that is missing: use **Configure on GitHub** under
   the list of Boards, or **Repo not showing? Configure on GitHub** at the bottom of the Board menu
   in the top bar, and give the app access. The repository appears when you return to fuda.

A board with no task files is not an error. It shows an empty board with the default stages
and the hint "No Tasks yet: add files in `tasks/`". One with no `main` branch shows an error page that
says how to create it.

## Move an old `develop` board

Boards that kept tasks on the code repository's `develop` branch are no longer read: fuda reads
`main` only. Either merge `docs/board` into `main` of the code repository and list that repository
in `FUDA_GITHUB_BOARDS` (or `FUDA_AZURE_BOARDS`), or move the tasks into their own repository and
keep their history:

1. Create an empty repository named `fuda-<project>` and install the fuda GitHub App on it.
2. In the code repository, on the branch that holds the tasks, split `docs/board` out:
   `git subtree split --prefix=docs/board -b board-split`.
3. Push it as `main`: `git push git@github.com:<owner>/fuda-<project>.git board-split:main`.
4. In the code repository, remove the folder: `git rm -r docs/board`, and commit. The code
   repository keeps no copy of the tasks.
5. List the code repository in the new board's `repos.md`, and delete the `board-split` branch.

The steps with explanations are in CONTRIBUTING.md of the fuda repository.
