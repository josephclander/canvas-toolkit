# qa-unit parity report

Original: canvas-course-qa-unit @ ff7d950. Migrated: canvas-toolkit 0.1.0. Node 22.23.5. Run 2026-12-06T10:51Z against mock/canvas-mock.js.

Compared per test: name, pass/fail, failure message (paths and stack lines removed), suite errors, totals and exit code.

| Scenario | Original result | Migrated |
|---|---|---|
| PAT, course matches its pack | 12/12 passed, 0/2 suites failed, exit 0 | identical |
| PAT, course differs from its pack | 5/12 passed, 2/2 suites failed, exit 1 | identical |
| PAT, pack leaves out date fields | 10/12 passed, 1/2 suites failed, exit 1 | identical |
| PAT, course id not in index.json | 0/0 passed, 2/2 suites failed, exit 1 | identical |
| PAT, course not found in Canvas (404) | 0/12 passed, 2/2 suites failed, exit 1 | identical |
| PAT, wrong token (401) | 0/12 passed, 2/2 suites failed, exit 1 | identical |
| OAuth2, expired token is refreshed | 12/12 passed, 0/2 suites failed, exit 0 | identical |
| OAuth2, refresh token rejected | 0/12 passed, 2/2 suites failed, exit 1 | identical |
| OAuth2, never signed in | 0/12 passed, 2/2 suites failed, exit 1 | identical |
| No course packs at all | 0/0 passed, 2/2 suites failed, exit 1 | identical |
