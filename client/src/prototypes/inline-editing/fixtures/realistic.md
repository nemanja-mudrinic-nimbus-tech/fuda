# Explicit save on git backends

Status: accepted

On git backends every save is a commit, so the editor needs an explicit Save. Autosave would
create a commit per keystroke burst and the history would be unreadable.

## Considered options

- Autosave to a Draft, then Save to commit.
- Explicit Save only.
- Save on blur.

## Decision

Explicit Save only. The Draft is kept in the browser so a reload loses nothing.

1. Open the Doc.
2. Edit.
3. Press Save.

See `docs/board/TASKS.md` for the board rules.
