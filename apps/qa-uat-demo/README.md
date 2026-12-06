# qa-uat-demo

Signs in as each test user, checks they land in the right course with the right
role and view, and saves stamped screenshots plus a report to attach to a ticket.

```bash
npm run qa-uat-demo                         # every test user
npm run qa-uat-demo -- --user "Student"     # one user
npm run qa-uat-demo -- --headed             # watch it (needed for manual MFA)
npm run qa-uat-demo -- --full-page
```

Exit code is 0 only when every user passes.

## Output

`<workspace>/runs/qa-uat-demo/<timestamp>/`

| File | Use |
|---|---|
| `01-student-after-sign-in-dashboard.png`, … | Screenshots with a footer bar: ticket, user, step, UTC time, URL. Password fields are blacked out. |
| `summary.md` | Pass/fail table per user, to paste into a ticket |
| `report.pdf` / `report.html` | One file with every check and screenshot, to attach |
| `results.json` | Machine-readable results |

## What it checks

1. **SSO sign-in**: the browser leaves Canvas for the identity provider and comes back signed in (`core/browser/sso.js`). The provider's host is recorded as evidence.
2. **Identity**: `/api/v1/users/self/profile` login matches `expect.loginId`.
3. **Course**: the user can open `expect.courseId`; `courseName`, `courseCode` and `sisCourseId` must match when given.
4. **Role**: the user's enrolment in that course is `role` (`student`, `teacher`, `ta`, `designer`, `observer`, or a custom role name) and active.
5. **View**: on the course home (or `expect.landingPath`): `view.visibleText` is shown, `view.hiddenText` is not, `view.navItems` are in the course menu (`navItemsExact: true` also fails on extra items), `view.visibleSelectors` exist.
6. Extra screenshots of each entry in `pages`.

Checks 2 to 4 call the Canvas API with the test user's own browser session, so
no API token is involved and the user sees only what they could see in the UI.

## Settings (workspace, never the repo)

Sign-in settings are shared with other UI tools: `sso` and `browser` in
`toolkit.config.json`. This tool reads its own `qaUatDemo` section:

```json
"qaUatDemo": {
  "loginPath": "/login",
  "timeoutSeconds": 30,
  "users": [
    {
      "name": "Student",
      "ticket": "TICKET-123",
      "usernameEnv": "QA_STUDENT1_USERNAME",
      "passwordEnv": "QA_STUDENT1_PASSWORD",
      "totpSecretEnv": "QA_STUDENT1_TOTP_SECRET",
      "expect": {
        "loginId": "qa.student1@example.com",
        "courseId": 12345,
        "courseName": "Example Course",
        "role": "student",
        "view": {
          "visibleText": ["Welcome"],
          "hiddenText": ["Student View", "Settings"],
          "navItems": ["Home", "Modules", "Grades"]
        }
      },
      "pages": [{ "label": "Modules", "path": "/courses/12345/modules" }]
    }
  ]
}
```

The config holds only the **names** of environment variables. The username,
password and optional TOTP secret go in the workspace `.env`.

### MFA

- `"sso": { "mfa": "none" }`: test users are exempt from MFA (best for automation).
- `"mfa": "manual"`: a visible browser opens and waits `manualMfaSeconds` (default 120) for you to approve.
- Authenticator-app MFA: set `totpSecretEnv` on the user and use a custom `sso.steps` list with a `{ "totp": "<selector>" }` step.
- `"useSavedSession": true` on a user skips automated sign-in and uses the session from `npm run auth:browser` instead.

## Credential safety

- Values are never logged: only which sign-in step ran. URLs are logged without query strings.
- Each user gets a fresh browser context. Nothing from automated sign-in is saved to disk, and no Playwright traces are recorded.
- Password fields are masked in every screenshot.

## Try it on the mock

```bash
npm run mock                                     # http://127.0.0.1:4010
```

In a test workspace, set `CANVAS_BASE_URL=http://127.0.0.1:4010` and users
`student` / `teacher` (password `password`), with `courseId` 101. The mock's
sign-in page runs on `localhost`, so it counts as a separate identity
provider. `test/qa-uat-demo.test.js` runs the same flow automatically.
