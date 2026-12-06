# Changelog

`npm run doctor` (or `npm run toolkit -- version`) prints the version you have.

## 0.1.0 (2026-12-06)

- New toolkit layout: shared `core/` (workspace, Canvas API sign-in, browser
  session, SSO, evidence) and one folder per tool under `apps/`.
- `qa-unit` migrated from canvas-course-qa-unit v1.0.1. Same tests and results
  (see docs/parity-report.md). Credentials, course packs and tokens now live in
  the workspace.
- OAuth2 sign-in no longer needs express or open.
- Mock Canvas, core tests and the parity test.
- `init` and `doctor` commands.
