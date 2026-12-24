# Task format

One file per task in `docs/board/tasks/`. The filename starts with the id: `<ID>-<slug>.md` or
`<ID>.md`. A file named `overview.md` in `tasks/`, `archive/` or an epic folder is not a task; any other file
without an `id` is listed under Problems.

An epic folder's `overview.md` describes the epic. Select that epic in the Filter menu and the **Overview**
button after the active filters (right of Clear) opens it, rendered as markdown and read-only, with the epic's
task count per column and its archived tasks. Links in the text open on a click. The **Open in Docs** icon next
to the close button opens the file in the docs view. Frontmatter is optional and fuda ignores what is in it; an
`overview.md` with broken frontmatter is listed under Problems.

`map.md` is the earlier name of this file. In an epic folder it is listed under Problems until it is renamed to
`overview.md`; directly in `tasks/` or in `archive/` it is skipped.

```markdown
---
id: "SS-12"
title: "Invitation email failure rolls back the insert"
status: "backlog"
blocked_by: ""
owner: ""
tester: ""
labels: ["type:bug", "area:api"]
added: "2026-10-01"
claimed: ""
pr: []
done: ""
---
# SS-12: Invitation email failure rolls back the insert

What, why, where (files and symbols).

## Done when
The check that proves it is finished.

## Evidence
What was checked or changed, with dates and commit shas.
```

## Fields

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | Unique, never reused |
| `title` | yes | One line |
| `status` | yes | Decides the column. Default set: `backlog`, `in progress`, `merged`, `testing`, `validated`, `done`. A status is valid in `tasks/` and in `archive/` alike |
| `blocked_by` | no | Task ids (`"SS-3, SS-9"`) or text. Non-empty means blocked, at any status |
| `owner`, `tester` | no | One or more names (`"Ron, Chinmay"` or a list) |
| `labels` | no | A list of `group:value` strings, e.g. `type:bug`, `area:api`. The epic comes from the task's folder (`tasks/<epic>/`); `epic:` and `theme:` labels are deprecated: the task still loads, but each one is listed under Problems, and inside an epic folder they are ignored |
| `added`, `claimed`, `done` | no | `YYYY-MM-DD`; `added` is what Insights and the Added filter use |
| `pr` | no | Pull request numbers, or a branch name |
| anything else | no | Custom fields, shown in the task panel, not used for columns or filters |

Values are any valid YAML. Quoted JSON style, as above, is the safest for simple checkers.

## Body

The body is GitHub-flavoured markdown, including tables and mermaid diagrams. These sections
are recommended:

- `## Done when`: shown first in the task panel where the text cannot be edited (a read-only board
  or an archived task). Where it can, the section stays where it is in the file.
- `## Evidence`: what was checked, with dates and commit shas.
- `## Group context`: once per label group, for background that many tasks share.
- `## Answer`: on a question once it is answered.
- `## Activity`: one line per event, added at the end. The task panel shows it as a timeline,
  newest on top, instead of a list in the body.

## Activity

Each line of `## Activity` is one entry:

```markdown
## Activity

- 2026-10-27 09:12 · factory · spec · READY · 12k tokens
- 2026-10-27 10:40 · builder · build · PASS
- 2026-10-27 11:05 · reviewer · code review · VERDICT: CHANGES
  - The Move handler does not check the token.
  - next: build fixes the finding
  - ~/runs/A1/review.md
```

The parts are `<YYYY-MM-DD HH:MM> · <actor> · <event> · <result> · <usage>`; the usage may be
missing. The panel shows each entry as a row: the actor with an avatar, the event, the result as a
pill, the time relative to now ("just now", "12 min ago", "3 h ago", "yesterday", then the date)
with the full time on hover, and the usage at the end. The pill shows only the result word: for
`WORD: VALUE` it shows the value (`VERDICT: PASS` shows `PASS`), otherwise the whole result. A long
result is cut off with "…" and shown in full on hover. The pill is green for `PASS`, `READY`,
`COMPLETE` and `auto_merge`, amber for `CHANGES`, `GAPS` and `needs_human`, red for `BLOCKED`,
`FAILED` and `HIT`, and grey for any other result. A line in another form shows as an entry with its
text only; it is never a Problem.

Lines indented under an entry (two spaces, then `- `) are its detail lines: findings, what happens
next, evidence or a failure reason. They are never entries of their own. The panel shows them under
the row, the first 3 and a "show N more" control for the rest. A detail line that starts with `~/`
or `/` shows with a copy button; a URL shows as a link.

A column with `activity: true` in `stages.md` shows the last entry on its cards as
`<actor> · <event>` with the result pill, without detail lines.

Task ids written anywhere in a body become links, and the panel lists which tasks block or
mention each other.

## When a file is wrong

fuda skips the file and lists it under **Problems** with the reason: broken YAML, a missing
`id`, `title` or `status`, a filename that does not start with the id, or a duplicate id. Everything else on the board keeps working.
