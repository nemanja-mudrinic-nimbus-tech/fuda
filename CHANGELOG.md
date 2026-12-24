# Changelog

What is new in each fuda release, newest first. Versions before 0.5.0 are described on the
[releases page](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/releases).

## fuda 0.5.0

Release date: December 24, 2026

### Release highlights

This release lets you edit a Task's text inside of fuda, and makes the header and the task panel calmer to look at.

- [Edit a Task's text](#edit-a-tasks-text-in-the-task-panel): Click into the text and type, the same way as in a Doc.
- [Switch Boards without a reload](#switch-boards-without-a-reload): The header stays in place, and a Board you visited lately shows at once.
- [Links that open the desktop app](#open-a-task-or-a-doc-from-a-link): Send someone a link to a Task or a Doc.
- [Theme and zoom in one place](#choose-the-theme-and-the-zoom): Make everything in fuda larger or smaller.
- [An overview for every epic](#read-an-epics-overview): Describe an epic in `overview.md` and read it from the Board.

> **Before you update:** if your Board has `map.md` files in its epic folders, rename them to `overview.md`.
> See [Changes to Board files](#changes-to-board-files).

---

### Tasks

#### Edit a Task's text in the task panel

You can now change a Task's text without leaving fuda. Open the Task, click into the text and type. Select **Save** to
commit the change to the Board as you. On a local Board, fuda writes the file while you type. ([#42](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/42))

Text that you have not saved is kept as a draft in your browser. Read-only Boards and archived Tasks cannot be edited.

![The task panel with the text of a Task on the left and its details on the right](changelog-images/0.5.0/task-panel.png)

#### See a Task's details next to its text

The details of a Task are now in a column to the right of the text, with a label above each value. In a narrow window
they are above the text. ([#43](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/43))

Click on the **Stage** to move the Task, or on the **Owner** to pick people. The list of people stays open while you
pick, and fuda makes one commit when you close it.

![The Owner list open in the task panel, with a search field and three people](changelog-images/0.5.0/owner-list.png)

#### Follow linked Tasks and pull requests

The Tasks under **Blocked by**, **Blocks** and **Referenced by** are now separate pills, and so are pull requests. Hover
over a Task to see its title. ([#54](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/54)) All pills in fuda now have the same size. ([#53](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/53))

#### Answer questions about unsaved changes in fuda

fuda now asks about unsaved changes in its own dialog. In some browsers the old question never showed, so **Discard** did
nothing. ([#45](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/45))

---

### Boards

#### Switch Boards without a reload

When you switch to another Board, the header stays on screen and only the area below it changes. You stay on the same
tab, for example Insights or Docs. If a Move or an Assign is still being saved, fuda asks before it switches. ([#50](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/50))

The Board picker also has a fixed width, so a long name no longer moves the rest of the header. ([#37](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/37))

#### Read an epic's overview

Every epic can now have an `overview.md`. Filter by the epic and select **Overview** to read it, together with the
number of Tasks in each column. ([#39](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/39)) The text is shown with headings, lists and links, where it was plain text
before. ([#38](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/38))

![The overview of an epic named checkout, with the number of tasks per column above the text](changelog-images/0.5.0/epic-overview.png)

---

### Look and feel

#### A tidier header

All of these changes are in one pull request. ([#46](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/46))

- The version is under the fuda logo, and the line at the bottom of the window is gone.
- The logo opens the list of your Boards.
- The sync status is inside of the **Sync** button, and its icon spins until the sync has ended.
- The Cmd+K menu opens higher on the screen.

The buttons and corners now have the same size and shape across the app. ([#48](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/48))

![The Board view with the new header, the version under the logo and the sync status inside the Sync button](changelog-images/0.5.0/board.png)

#### Choose the theme and the zoom

The theme button is now a settings button. It has the theme (**Light**, **Dark** or **System**) and a zoom from 80% to
150%. In the desktop app you can also press Cmd or Ctrl with `+`, `-` and `0`. ([#40](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/40))

![The settings menu open, with the theme buttons and the zoom at 100%](changelog-images/0.5.0/settings.png)

---

### Docs

#### Read wide tables

Tables no longer break short words letter by letter. A table that is too wide scrolls sideways, and its first column
stays in place. ([#41](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/41))

![A Doc with a table of seven columns where every short word is on one line](changelog-images/0.5.0/docs-table.png)

---

### Desktop app

#### Open a Task or a Doc from a link

On macOS, `fuda://` links open a Task or a Doc in the desktop app. Select **Copy link** on a Task or a Doc to get one.
In the web app, the same button copies the web address. ([#47](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/47))

Whoever opens a `fuda://` link needs the desktop app installed and opened once. Local Boards have no links, because they
are only on your computer.

#### Use the whole window on macOS

The header is now in the macOS window bar, where there was an empty bar before. Drag the window by the empty parts of
the header. ([#46](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/46))

---

### Bug fixes

- The desktop app no longer scrolls past the edges of its window. ([#44](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/44))
- Web addresses and markdown links in the details of an Activity entry are now links. ([#36](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/36))
- fuda no longer asks for a Board again and again when it does not exist or you have no access to it. ([#47](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/47))

---

### Changes to Board files

- **`map.md` is now `overview.md`.** fuda no longer shows `map.md` and lists it under **Problems** until you rename it.
  fuda 0.4.0 cannot read `overview.md`, so rename the files when everyone who uses the Board has updated. ([#39](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/39))
- The Board format is now 0.3.

---

### For contributors

- CI now keeps its Go cache between runs. ([#49](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/49))
- pnpm is updated to 10.34.10, which fixes a security issue in `pnpm install`. ([#51](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/51))
- A test that sometimes failed on busy machines is fixed. ([#52](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/52))
- `make check` fails on corner sizes that are not in the table in [CONTRIBUTING.md](CONTRIBUTING.md). ([#48](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/48))
