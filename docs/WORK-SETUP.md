# Running the toolkit on a work machine

The toolkit is built and tested on a personal machine against the mock Canvas.
It only meets a real Canvas on the work machine. That machine usually cannot
use git, may block downloads, and sits behind a proxy and SSO. This page covers
each of those.

## 1. Getting the code there

Pick one:

- **Source zip (normal).** From the repo's Releases page, or the green
  "Code" button, then "Download ZIP". Run `npm ci` at work to install the
  libraries (about a minute).
- **Release zip with dependencies (fallback).** Each release also has a
  `canvas-toolkit-<version>-with-deps.zip` with `node_modules` included, for
  when the npm registry is blocked.

Downloading a zip without signing in only works if the repo is **public**.

## 2. Node.js

Needs Node 20.12 or newer (Playwright needs 20 or newer). Check it with `node -v`.
If IT only offers an older version, ask for the current LTS. If installing is
blocked, the portable Node zip from nodejs.org runs without admin rights.

## 3. One-time setup

```bash
cd canvas-toolkit-<version>
npm ci                    # skip with the -with-deps zip
npm run init              # creates your workspace, e.g. C:\Users\<you>\canvas-toolkit-local
```

Then fill in `<workspace>/.env` and `<workspace>/toolkit.config.json`, copy in
your course packs, and run `npm run doctor` until it reports no problems.

Coming from the old canvas-course-qa-unit folder: copy its `.env` and
`course-packs/` into the workspace and run `npm run auth:api` once if you use
OAuth2. The token file moved, so the old one is not reused.

## 4. Updating

Unzip the new version next to the old one, run `npm run doctor` in it, then
delete the old folder. Your workspace is outside the code folder, so nothing in
it is overwritten. `npm run doctor` and `CHANGELOG.md` tell you which version you
have.

## 5. Browser for UI tools

The tools drive the **Google Chrome that is already installed**. Playwright
never downloads a browser: `npm ci` installs only the Playwright library, so a
blocked browser download does not matter. `npm run doctor` says which browser
it will use and tells you if Chrome is missing.

To use something else, set it in `toolkit.config.json`:

```json
{ "browser": { "channel": "msedge" } }
```

`"msedge"` is the installed Edge, and `"chromium"` is Playwright's own download
(`npx playwright install chromium`, usually blocked at work). Setting the
`CHROME_PATH` environment variable to an executable overrides both. The API
tool `qa-unit` does not need a browser at all.

## 6. Sign-in, SSO and MFA

- `npm run auth:browser` opens a visible window. You complete SSO and MFA
  yourself and the session cookies are saved to `<workspace>/.auth/`. They
  expire like any browser session, so re-run it when a tool says the session
  has expired.
- Conditional-access policies sometimes treat an automated browser as an
  unmanaged device. Using `"channel": "msedge"` usually helps, because it is the
  managed browser.
- Automated sign-in for test users (`sso.js`) needs the test accounts to have
  no MFA, or an authenticator-app secret in `.env`.
- OAuth2 API access needs a Canvas developer key from a Canvas admin, with the
  redirect URI `http://localhost:3000/callback` and the scopes listed in `.env`.

## 7. Proxy

Node's `fetch` ignores the system proxy by default. If API calls fail with
`fetch failed` or time out while the browser works, set
`NODE_USE_ENV_PROXY=1` and `HTTPS_PROXY=http://proxy:port` (supported by
current Node 22 and 24 releases; `node --help` lists `--use-env-proxy` if yours
has it). Ask IT for the proxy address. `npm ci` uses `npm config set proxy`.

## 8. Testing a pull request at work

Each change arrives as a pull request (PR) on GitHub. You can try it at work
before it is merged, without git or a GitHub sign-in (the repo is public):

1. On the PR page, click the branch name under the title (the
   "from …" link). Then use **Code › Download ZIP**.
2. Unzip it into **its own folder**, e.g. `C:\Users\<you>\toolkit-pr-12`.
   Don't unzip over your normal copy.
3. Install and check it. Your existing workspace is used, because it lives
   outside the code folder.

   PowerShell:

   ```powershell
   cd C:\Users\<you>\toolkit-pr-12\canvas-toolkit-<branch>
   $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"   # optional safety; npm ci does not download a browser anyway
   npm.cmd ci
   npm.cmd run doctor
   npm.cmd run qa-unit 12345
   ```

   Command Prompt:

   ```bat
   cd C:\Users\<you>\toolkit-pr-12\canvas-toolkit-<branch>
   set PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
   npm ci
   npm run doctor
   npm run qa-unit 12345
   ```

4. Report back what worked or failed, with the error text but no client data.
   Delete the folder when you're done.

If the PR adds new settings, `npm run doctor` or the tool tells you what to add
to your workspace. `npm run init` adds missing example files without touching
the ones you have.

Releases also offer a `-with-deps` zip that already contains `node_modules`.
It's around 16 MB per version. You only need it if `npm ci` stops working at
work.

## 9. Windows specifics

- If PowerShell blocks `npm` ("running scripts is disabled"), use Command
  Prompt, or call `npm.cmd`.
- Keep the workspace outside OneDrive-synced folders if policy forbids syncing
  credentials. The default (`C:\Users\<you>\canvas-toolkit-local`) is outside
  them.

## 10. Fixes made at work

Code changes made at work cannot flow back through git, and the next zip will
replace them. To keep that manageable:

- Put anything client-specific in the workspace (config, course packs,
  specs, selectors), never in the code. Then most "fixes" are config changes
  that survive updates.
- If the code itself has a bug, note what failed and the error message (no
  client data), and make the fix on the personal machine against the mock.
  Bring it over in the next release.
- If you must patch code at work to unblock yourself, record it in
  `<workspace>/LOCAL-PATCHES.md` so you remember to redo it properly.
