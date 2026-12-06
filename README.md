# canvas-toolkit

Client-agnostic tools for Canvas LMS that share one sign-in layer.

The code knows how Canvas works in general. Everything about **where** it runs
(URLs, credentials, course packs, specs, saved sessions) lives in a separate
**workspace** folder on your machine that is never part of the code or this repo.

| Tool | What it does | Status |
|---|---|---|
| `qa-unit` | Checks a course's details and settings against a course pack (Canvas API) | ready, migrated from canvas-course-qa-unit |
| `qa-settings` | UI checks of course settings with screenshots | planned |
| `qa-uat-demo` | Signs in as test users through SSO, checks course, role and view, saves screenshot evidence and a report | ready, from the qa-screenshot-app draft |
| `atomic-upload` | Uploads QTI packages into Atomic Assessments | planned |
| `build-program` | Builds a programme from a spec file (replaces Postman) | planned |

## Layout

```
bin/toolkit.js          one entry point: npm run <command>
core/                   shared "course access" used by every tool
  workspace.js          finds the workspace, loads its .env and settings
  canvas-api/           API sign-in (token or OAuth2), REST client, endpoints
  browser/              browser launch, saved Canvas session, SSO sign-in, TOTP
  evidence.js           numbered screenshots, optional evidence banner
  careful/              (planned) verify-every-step automation for fragile apps
apps/<tool>/            one folder per tool; imports only from core/
mock/                   fake Canvas (API, OAuth2, sign-in page) for offline work
workspace.example/      template copied into your workspace by `npm run init`
test/                   core tests + parity test against the original qa-unit app
```

## Quick start

Needs Node.js 20.12 or newer.

```bash
npm ci                  # or use a release zip that already includes node_modules
npm run init            # creates ~/canvas-toolkit-local (your workspace)
# edit ~/canvas-toolkit-local/.env and add course packs
npm run doctor          # checks everything is in place
npm run qa-unit 12345
npm run qa-uat-demo     # test users listed in toolkit.config.json
```

Set `CANVAS_TOOLKIT_HOME` to keep the workspace somewhere else.

### Sign-in ("course access")

- **API tools** use `CANVAS_AUTH_MODE` in `.env`: `pat` (personal access token)
  or `oauth2` (developer key; run `npm run auth:api` once).
- **UI tools** use a saved browser session: `npm run auth:browser` opens a
  window, you sign in through SSO/MFA yourself, and the session is saved to
  `<workspace>/.auth/`. Passwords are never stored. Test users can instead sign
  in automatically (`core/browser/sso.js`: Microsoft, Okta, Google, Canvas or
  custom steps).
- If the work laptop blocks Playwright's browser download, set
  `"browser": { "channel": "msedge" }` (or `"chrome"`) in
  `toolkit.config.json` to use the installed browser.

## Updating (zip workflow)

Code and workspace are separate, so an update is a straight swap:

1. Download the new zip and unzip it.
2. Delete the old code folder (your workspace is elsewhere and untouched).
3. `npm ci` (not needed for release zips that include `node_modules`).
4. `npm run doctor` shows the version you are on.

See [docs/WORK-SETUP.md](docs/WORK-SETUP.md) for running on a locked-down work
machine, and [docs/ROADMAP.md](docs/ROADMAP.md) for how the next tools fit.

## Developing without touching a real Canvas

```bash
npm run mock            # fake Canvas on http://127.0.0.1:4010
npm test                # core tests (browser test skips if no browser)
npm run test:parity     # original canvas-course-qa-unit vs migrated qa-unit
```

The mock accepts token `mock-pat-token`, OAuth2 client `mock-client` /
`mock-secret`, and UI users `student` and `teacher` with password `password`,
either on `/login/canvas` or through a mock SSO page at `/login`. Course fixtures are in
`mock/fixtures.json`.

### Parity with canvas-course-qa-unit

`npm run test:parity` clones the original app at v1.0.1, then runs both apps
against the same mock, course packs and credentials in 10 scenarios: passing
course, failing course, pack with omitted fields, unknown course id, Canvas 404,
bad token, OAuth2 refresh, rejected refresh, never signed in, and no course
packs. It compares every test's name, result and failure message, the suite
errors, totals and exit code. Latest result: [docs/parity-report.md](docs/parity-report.md).

## Rules for this repo

- No employer names, URLs, course names, people or screenshots from a real
  Canvas. Examples use made-up data.
- Tools import from `core/`, never from each other.
- Anything that differs between clients goes in the workspace.

## License

MIT
