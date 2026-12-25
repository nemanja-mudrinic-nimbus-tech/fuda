---
name: fuda-tasks
description: Create, claim and move task files in docs/board/tasks so the fuda board stays right. Use before starting any task, when the PR that delivers it merges, and when retesting, blocking, abandoning or archiving one.
---

# Task files for the fuda board

Tasks live in docs/board/tasks/ of the board repository, one file per task, named <ID>-<slug>.md. The
frontmatter is the task's state. Read docs/board/TASKS.md for the rules and docs/board/stages.md for
the statuses. When there is a docs/board/labels.md, use only its label groups and values. When there
is a docs/board/people.md, `owner` holds a person's `id` from it (your own id when you are listed
there with `kind: agent`), never a display name; without it, `owner` holds the person's name. Never
invent a status or a label group that is not listed; if one is really new, add it to the config file
in the same commit.

Before writing code for a task:
1. Pull `main` of the board repository and open the task file.
2. If it has an owner, stop and ask the human.
3. Otherwise set owner, status "in progress" and claimed (today), commit only that file as
   "chore(tasks): claim <ID>", show the commit to the human and push to `main` only after they
   approve.

New work found while working:
- Create a task with the frontmatter fields of an existing task file, the next unused id, status
  "backlog", added today and, when labels.md lists a type group, a type label. Show it before
  pushing.
- A new id uses the `prefix` in docs/board/stages.md; without that line, the prefix of the existing
  tasks.

After the pull request that delivers the task merges:
- In the board repository, set status "merged", add the PR number to pr, and write what was checked under "## Evidence".

Retest, blocked, abandon, done, archive:
- testing (with tester), then validated; on failure back to "in progress" with what failed.
- Done: status "done" and done (today) once the task is validated. The file stays where it is.
- Set or clear blocked_by.
- Abandon: status "backlog", clear owner and claimed, explain why under "## Evidence".
- Archive is later cleanup: `git mv` a done or won't-do file to docs/board/archive/ (keeping its
  folder) and change nothing in the file, then fix every link to it in the same commit.

Activity:
- When you finish a step on a task (claim, spec, build, review, test, merge, block), add one line
  at the end of its "## Activity" section; create the section at the end of the body if it is
  missing. One line per step, in this form (the usage part is optional):
  - 2026-10-27 10:40 · <your name> · <step> · <result> · <usage>
  The time is YYYY-MM-DD HH:MM. The result is one word, for example PASS, READY, CHANGES,
  BLOCKED or FAILED, or WORD: VALUE such as VERDICT: CHANGES (the board shows the value).
- Under the line, add detail lines indented by two spaces when the result alone does not say
  enough: findings, what happens next, a failure reason, or the path or URL of the evidence.
  For example:
  - 2026-10-27 11:05 · reviewer · code review · VERDICT: CHANGES · 40k tokens
    - The Move handler does not check the token.
    - The new parser has no test for an empty section.
    - next: build fixes both findings
    - ~/runs/A1/review.md
- Only add lines. Never change, reorder or delete an existing Activity line.

Commits that change task files touch only docs/board/ and use
"chore(tasks): <add|claim|testing|validated|done|blocked|abandon|archive> <ID>".

Keep files valid: an invalid task file disappears from the board into Problems.
