# Self-host

fuda is one container. People log in with a GitHub App, and fuda reads each Board with that
person's own token. fuda keeps no server token and no shared password. Access is decided by GitHub.

## The GitHub App

Create one app for fuda (Settings → Developer settings → GitHub Apps):

- **Enable Device Flow:** on. People log in with a code, so the app needs no callback URL and no
  client secret.
- **Expire user authorization tokens:** off. fuda keeps no refresh token.
- **Webhook:** off.
- **Repository permissions:** Contents read and write, Pull requests read, Metadata read. fuda
  writes with it, and reads and uploads the files in Git LFS.

Install the app on the organisation or user that owns the `fuda-` repositories, for those repositories only. fuda then sees only those. Find the install page at `github.com/apps/<slug>/installations/new`.

To find the slug, open [github.com/settings/apps](https://github.com/settings/apps) as the person who created the App (for an organisation's App, its Settings → Developer settings → GitHub Apps). Click the App and read its public link: `https://github.com/apps/<slug>`. The slug is the last part.

```sh
docker run -p 8080:8080 -v fuda-data:/data \
  -e FUDA_GITHUB_CLIENT_ID=<client id> \
  -e FUDA_GITHUB_APP_SLUG=<app slug> \
  fuda
```

Keep the `/data` volume. fuda makes its login cookie key on first start and saves it there as
`cookie.key`. Without the volume every restart makes a new key and logs everyone out.

Serve fuda over HTTPS. Login cookies are `Secure` except on `localhost`, so a plain-HTTP address
such as `http://192.168.1.5:8080` has no working login.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `FUDA_HOSTS` | `github` | `github`, `azure`, `local`, or `github,azure` for both hosts at once. The old name `FUDA_SOURCE` still works |
| `FUDA_GITHUB_CLIENT_ID` | | The GitHub App's client id |
| `FUDA_GITHUB_APP_SLUG` | | The GitHub App's slug, the last part of `github.com/apps/<slug>`. Required with `github`: fuda does not start without it. It builds the install link |
| `FUDA_BASE_URL`, `FUDA_COOKIE_SECRET` | | Only for `azure`: the public address (login callback) and the key that encrypts its login cookie, at least 32 characters. Not used for GitHub |
| `FUDA_AZURE_CLIENT_ID`, `FUDA_AZURE_CLIENT_SECRET` | | The Microsoft Entra ID app's client id and secret (when `FUDA_HOSTS` includes `azure`) |
| `FUDA_GITHUB_BOARDS` | | Optional. More GitHub repositories to list as Boards, next to the `fuda-` ones: `owner/repo`, separated by commas. Use it for a code repository whose tasks are in `docs/board/`, for example `acme/activity-tracker,acme/notes`. Case is ignored. A repository shows only when the person can read it; the setting never gives access. A name without exactly two parts stops fuda at start |
| `FUDA_AZURE_BOARDS` | | Optional. The same for Azure DevOps: `org/project/repo`, separated by commas. Example: `acme/Team/activity-tracker` |
| `FUDA_AZURE_TENANT` | `organizations` | The Entra tenant that may log in. Use your tenant id for a single-tenant app |
| `FUDA_TITLE` | repository name | Shown in the header of the `local` Board |
| `FUDA_SYNC_COOLDOWN` | `30s` | Minimum time between manual syncs and pull-request re-reads |
| `FUDA_CACHE_DIR` | `/data` in the image | Where the last read copy, the copies of the files from Git LFS and the GitHub login cookie key are kept. Must persist |
| `FUDA_MEDIA_CACHE_MB` | `2048` | How much disk the copies of [images and videos](/guide/setup-a-repo#images-and-videos) from Git LFS may use, for all Boards together. Over it, the files opened longest ago are deleted first. A single larger file is kept until another is fetched |

`/healthz` never asks for a login. The `local` host has no login and a server shows it read-only (only
the desktop app writes to local folders), so keep such a server on a private network or behind your
proxy's authentication.

## How people see Boards

- Not logged in: a Board page sends you to the login page. For GitHub it shows a code to type on github.com. Then you come back.
- After login the Board button in the top bar lists the `fuda-` repositories the app is installed
  on and you can read, and the ones named in `FUDA_GITHUB_BOARDS` or `FUDA_AZURE_BOARDS` that you can read. `/` opens the only Board, or lists them.
- App not installed: login still works, but the list is empty. fuda checks this after login and shows a banner with the install link. People who cannot install the App can send the link to an owner of the organisation.
- A repository is missing: after GitHub login, the page that lists the Boards has a **Configure on
  GitHub** button, and the Board menu in the top bar ends with **Repo not showing? Configure on
  GitHub**. Both open the app's install page, where you pick the account and the repositories. The
  repository appears when you return to fuda, without a reload.
- No access: the page says so. Check that the app is installed on the repository and that your
  account can read it.
- The token lives in an encrypted cookie. fuda stores no user secret.
- Moving from an old GitHub setup: fuda ignores `FUDA_GITHUB_CLIENT_SECRET`, `FUDA_COOKIE_SECRET` and `FUDA_BASE_URL` and logs one warning. Remove them.

## Updates

The browser asks for changes about every 5 seconds. fuda checks the head commit with a conditional
request, which costs no rate limit when nothing changed, and reads files only when the head moved.
There are no webhooks.
