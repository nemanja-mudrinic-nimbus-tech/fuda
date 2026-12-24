# Changelog

What is new in each fuda release, newest first. For versions before 0.5.0, see the
[releases page](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/releases).

## fuda 0.5.0

Release date: December 24, 2026

### Release highlights

You can now edit a Task right where you read it. We also cleaned up the header and the task panel, and switching between
Boards no longer reloads the page.

- [Edit a Task's text](#edit-a-tasks-text-in-the-task-panel): Click into the text and type, like you already do in Docs.
- [Switch Boards without a reload](#switch-boards-without-a-reload): The header stays put, and Boards you opened recently show up at once.
- [Links that open the desktop app](#open-a-task-or-a-doc-from-a-link): Send a teammate straight to a Task or a Doc.
- [Theme and zoom](#choose-the-theme-and-the-zoom): Make everything in fuda bigger or smaller.
- [Epic overviews](#read-an-epics-overview): Describe an epic in `overview.md` and read it from the Board.

> **Do your epic folders have a `map.md`?** It has to be renamed to `overview.md`, because fuda 0.5.0 no longer shows it.
> See [Changes to Board files](#changes-to-board-files) for when to do that.

---

### Tasks

#### Edit a Task's text in the task panel

Fixing a typo in a Task used to mean opening the file in the repository. Now you can open the Task, click into the text
and type. **Save** commits the change under your name. On a local Board there is nothing to save, because fuda writes
the file while you type. ([#42](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/42))

If you leave before saving, your text is kept as a draft in that browser. You cannot edit archived Tasks or Tasks on a
read-only Board.

![The task panel with the text of a Task on the left and its details on the right](changelog-images/0.5.0/task-panel.png)

#### See a Task's details next to its text

Stage, Owner, labels and the rest now sit in their own column to the right of the text. If the window is narrow, they
move above it. ([#43](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/43))

Click on the **Stage** to move the Task, or on the **Owner** to pick people. You can pick several people in one go: the
list stays open until you close it, and fuda makes a single commit for all of them.

![The Owner list open in the task panel, with a search field and three people](changelog-images/0.5.0/owner-list.png)

#### Follow linked Tasks and pull requests

The ids under **Blocked by**, **Blocks** and **Referenced by** used to read as one line of text. Each one is now its own
pill, and hovering over it shows the Task's title. Pull requests are pills too. ([#54](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/54))

While we were there, we made all pills in fuda the same size. ([#53](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/53))

#### Unsaved changes

When you discard text or leave without saving, fuda now asks in its own dialog instead of the browser's. Some browsers
never showed theirs, so clicking on **Discard** did nothing. ([#45](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/45))

---

### Boards

#### Switch Boards without a reload

Only the area below the header changes when you switch Boards, and you stay on the tab you were on, such as Insights or
Docs. If a Move or an Assign is still being saved, fuda asks before it switches. ([#50](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/50))

The Board picker now has a fixed width, so a long Board name does not push the rest of the header around. ([#37](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/37))

#### Read an epic's overview

Any epic can have an `overview.md` that describes it. Filter by the epic and select **Overview** to read it, along with
how many Tasks the epic has in each column. ([#39](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/39))

Headings, lists and links in it are now displayed properly. Before, you saw the raw markdown. ([#38](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/38))

![The overview of an epic named checkout, with the number of tasks per column above the text](changelog-images/0.5.0/epic-overview.png)

---

### Look and feel

#### A tidier header

- The version moved under the fuda logo, so the line at the bottom of the window is gone.
- Clicking on the logo takes you to the list of your Boards.
- The **Sync** button shows when the Board was last synced, and its icon spins until a sync is done.
- The Cmd+K menu opens higher on the screen.

These came in one pull request. ([#46](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/46)) Buttons and corners also have the same size and shape across the app now. ([#48](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/48))

![The Board view with the new header, the version under the logo and the sync status inside the Sync button](changelog-images/0.5.0/board.png)

#### Choose the theme and the zoom

The theme button is now a settings button. Besides **Light**, **Dark** and **System**, you can set the zoom there, from
80% to 150%. In the desktop app, Cmd or Ctrl with `+`, `-` and `0` works as well. ([#40](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/40))

![The settings menu open, with the theme buttons and the zoom at 100%](changelog-images/0.5.0/settings.png)

---

### Docs

#### Read wide tables

Narrow columns used to break words like "Severity" letter by letter. Short words now stay in one piece. If a table is too
wide for the page, it scrolls sideways and the first column stays in view. ([#41](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/41))

![A Doc with a table of seven columns where every short word is on one line](changelog-images/0.5.0/docs-table.png)

---

### Desktop app

#### Open a Task or a Doc from a link

Select **Copy link** on a Task or a Doc and send it to someone. In the macOS app you get a `fuda://` link, which opens
the Task or the Doc in their desktop app. In the web app you get the normal web address. ([#47](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/47))

For a `fuda://` link to work, the other person needs the desktop app installed and opened at least once. Local Boards
have no links, because they are only on your computer.

#### Use the whole window on macOS

There was an empty bar above the header on macOS. The header now uses that space, and you can drag the window by its
empty parts. ([#46](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/46))

---

### Bug fixes

- The desktop app no longer bounces when you scroll past the edge of the window. ([#44](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/44))
- You can click on web addresses and markdown links in the details of an Activity entry. ([#36](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/36))
- If a Board does not exist or you have no access to it, fuda stops asking for it over and over. ([#47](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/47))

---

### Changes to Board files

An epic's `map.md` is now called `overview.md`. fuda 0.5.0 lists a `map.md` under **Problems** until you rename it, and
fuda 0.4.0 cannot read an `overview.md`. Rename the files once everyone who uses the Board has updated. ([#39](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/39))

This brings the Board format to 0.3.

---

### For contributors

- CI keeps its Go cache between runs. ([#49](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/49))
- We updated pnpm to 10.34.10, because older versions have a security issue in `pnpm install`. ([#51](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/51))
- We fixed a test that sometimes failed on busy machines. ([#52](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/52))
- `make check` fails if you use a corner size that is not in the table in [CONTRIBUTING.md](CONTRIBUTING.md). ([#48](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/48))
