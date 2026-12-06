# Changelog

`npm run doctor` (or `npm run toolkit -- version`) prints the version you have.

## Unreleased

- New tool `qa-uat-demo` (from the qa-screenshot-app draft): signs in as test
  users through SSO, checks identity, course, role and view, and saves stamped
  screenshots, `summary.md`, `report.html`/`report.pdf` and `results.json`.
  Test users go in `qaUatDemo` in `toolkit.config.json`; credentials stay in `.env`.
- `core/evidence.js`: optional footer banner, and password fields are masked.
- Mock Canvas: SSO hand-off to a mock identity provider, a `teacher` user,
  course pages and session-cookie API calls.

## 0.1.0 (2026-12-06)

- New toolkit layout: shared `core/` (workspace, Canvas API sign-in, browser
  session, SSO, evidence) and one folder per tool under `apps/`.
- `qa-unit` migrated from canvas-course-qa-unit v1.0.1. Same tests and results
  (see docs/parity-report.md). Credentials, course packs and tokens now live in
  the workspace.
- OAuth2 sign-in no longer needs express or open.
- Mock Canvas, core tests and the parity test.
- `init` and `doctor` commands.
