# Changelog

What is new in each fuda release, newest first. For versions before 0.5.0, see the
[releases page](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/releases).

## fuda 0.6.0

Release date: December 25, 2026

### Release highlights

You can now add images and videos to your Tasks and Docs. The text is larger and easier to read, the dark theme is
softer, and a new Board can be set up with one command.

- [Images and videos](#add-images-and-videos): Paste a screenshot into a Task, or play a video right in it.
- [A new font and a softer dark theme](#larger-text-in-a-new-font): Everything is easier on the eyes.
- [The `fuda` command](#set-up-a-board-from-the-terminal): Set up a Board and check it from the terminal.
- [Tasks in the Archive](#open-a-task-without-leaving-the-archive): Open one and keep your place in the list.

> **Do you host fuda yourself?** Your GitHub App needs the **Contents** permission set to read and write. See
> [Self-hosting](#self-hosting).

---

### Tasks and Docs

#### Add images and videos

Click into the text of a Task or a Doc, then paste an image or drag a file onto it. You can also type `/` and choose
**Image or video**, or right-click and choose **Add image or video**. ([#60](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/60))

On a GitHub Board, the file is uploaded when you select **Save**, in the same commit as your text. On a local Board, fuda
writes it to the folder at once. A file can be up to 50 MB, and PNG and JPEG images are converted to WebP because it is
much smaller.

Videos play inside of the text, and they are downloaded only when you press **Play**.

![A Task with a picture of a shopping cart between two paragraphs of its text](changelog-images/0.6.0/image-in-task.png)

Do note that:

- The files are kept in Git LFS, and they count towards the storage of your GitHub organization or account. GitHub cannot
  delete a single file from LFS, so removing an image from the text does not free up the space.
- Anyone who clones the repository needs [Git LFS](https://git-lfs.com) to get the files.
- You cannot add files on Azure DevOps Boards yet, and files that are in Git LFS are not shown there.

The [Guide](api/internal/guide/pages/02-setup-a-repo.md#images-and-videos) covers the setup and the quotas.

#### Open a Task without leaving the Archive

Opening a Task from the Archive used to take you to the Board, so you lost your place. The Task now opens over the
Archive, and your search and scroll position are still there when you close it. ([#61](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/61))

If you follow a link to another Task, **Back** returns you to the previous one. This also works on the Board, where your
filters stay as they were.

![A Task open over the list of archived Tasks](changelog-images/0.6.0/archive-task.png)

---

### Boards

#### Use the header while a Task is open

The Task panel used to block the header. It now starts below it, so you can switch to another Board, open the settings or
search without closing the Task first. ([#63](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/63))

Clicking on the **Board** tab closes the Task and keeps your filters. A second click clears them.

#### Find a missing repository

If your repository is not in the list of Boards, fuda might not have access to it. Select **Configure on GitHub** under
the list, or **Repo not showing? Configure on GitHub** at the bottom of the Board menu, and give it access. The
repository appears when you return to fuda, without a reload. ([#56](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/56))

---

### Look and feel

#### Larger text in a new font

fuda now uses the Figtree font. The text of Tasks and Docs went from 14px to 16px, and the small text on cards, dates and
hints is larger as well. Code keeps its font. ([#58](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/58))

If it is too large for you, change the zoom in the settings.

#### A softer dark theme

The dark theme is now dim grey instead of almost black, and the text and the green are softer. The highlighted row in menus
and empty checkboxes are easier to see. ([#57](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/57))

![The Board view in the dark theme, with a dim grey background](changelog-images/0.6.0/board-dark.png)

---

### Desktop app

#### Set up a Board from the terminal

The macOS app now comes with a `fuda` command. To install it, choose **Help → Install the fuda command** in the menu of
the app. ([#62](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/62))

- `fuda init` writes the files that a new Board needs, or the ones that your Board is missing. It never changes the text
  of a file that already exists.
- `fuda check` lists the same Problems that you see in the app.

See [Set up a repo](api/internal/guide/pages/02-setup-a-repo.md#start-with-fuda-init) for all the options.

---

### Bug fixes

- Long names in state diagrams are no longer cut off while you edit. ([#58](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/58))
- List items have the same space between them when you read and when you edit. ([#59](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/59))
- If fuda cannot read the list of Boards from GitHub or Azure DevOps, it now says so. Boards that were already listed stay
  in the list. ([#56](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/56))

---

### Self-hosting

- Set the **Contents** permission of your GitHub App to read and write. fuda needs it to upload images and videos. ([#60](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/60))
- fuda keeps copies of images and videos from Git LFS in `FUDA_CACHE_DIR`, up to 2 GB for all Boards together. You can
  change the limit with `FUDA_MEDIA_CACHE_MB`. ([#60](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/60))

---

### For contributors

- `make check` fails if a text size is typed in place instead of taken from the list in [CONTRIBUTING.md](CONTRIBUTING.md). ([#58](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/58))
- `make check` fails if a color in the dark theme does not have enough contrast. ([#57](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/57))
- `make check` fails if the files that `fuda init` writes differ from the ones in the Guide. ([#62](https://github.com/nemanja-mudrinic-nimbus-tech/fuda/pull/62))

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
