# Install the desktop app

The desktop app is a download from the latest GitHub Release. It is not signed with a developer
certificate, so your system warns the first time you open it.

## macOS

1. Download the DMG for your Mac: `arm64` for Apple Silicon, `amd64` for Intel.
2. Open it and drag fuda to Applications.
3. Open fuda from Applications. macOS says it cannot verify the app. Choose Done.
4. Open System Settings → Privacy & Security, scroll to the message about fuda and choose Open Anyway.

You only do this once. If Open Anyway does not show, run this in Terminal and open fuda again:

```sh
xattr -dr com.apple.quarantine /Applications/fuda.app
```

## The fuda command

On macOS the app contains a `fuda` command for the terminal. In the app's menu, choose Help →
Install the fuda command. It links the command to `/usr/local/bin/fuda`, and asks for an
administrator's password only when it cannot create the link without one. The command is always the
version of the app, also after you update the app.

Move fuda to Applications first: run from the DMG, or from the place where macOS starts a freshly
downloaded app, it creates no link. A `/usr/local/bin/fuda` that belongs to something else is not
replaced.

```sh
fuda                      # help and the version
fuda check [folder]       # the Problems of the Board in the folder
fuda init [folder]        # the files a Board is missing
```

`fuda check` reads the files on disk, committed or not, and lists the same Problems as the app, each
with its file and the reason. It exits with 0 when there is none, 1 when there are Problems and 2
when the folder has no Board. [Set up a repo](/guide/setup-a-repo#start-with-fuda-init) describes
`fuda init`.

## fuda links

A fuda link opens a Task or a Doc in the desktop app on macOS, for example
`fuda://github/<owner>/<repo>/task/FU-47`. You can paste it into Slack or a message.

To copy one, choose the "Copy link" icon next to the id in the Task panel, or next to the path on a
Doc's page. In the web app the same icon copies the `https` address on that server. Local Boards have
no links, because only your own machine has the folder.

The person you send it to needs the desktop app installed and opened once, and access to the Board.
If they are not logged in, fuda asks them to log in and then shows the Task or the Doc.

## Windows

Unzip the download and open `fuda-desktop.exe`. SmartScreen says "Windows protected your PC". Choose
More info, then Run anyway.

## Images and videos

The desktop app shows and adds [images and videos](/guide/setup-a-repo#images-and-videos) like the web
app. It keeps its copies of the files from Git LFS in your user cache folder, up to 2 GB.

## Updates

The app checks for new releases and opens the download page when there is one. You can also choose
Check for updates in the menu.
