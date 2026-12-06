# Changelog

`npm run doctor` (or `npm run toolkit -- version`) prints the version you have.

## Unreleased

- `atomic-upload`: uploads QTI zips into Atomic Assessments through the Canvas
  UI, then builds each assessment ("New from existing activity") and applies a
  settings profile from the workspace. Checks every zip first, takes a
  screenshot per step and writes results.csv. Button labels can be overridden
  in `toolkit.config.json`. Tested against the mock only.
- Mock Canvas: course pages, the tool iframe and a made-up Atomic Assessments
  stand-in.
- `npm run init` now also creates `atomic-upload/` (example profiles and jobs CSV).

## 0.1.0 (2026-12-06)

- New toolkit layout: shared `core/` (workspace, Canvas API sign-in, browser
  session, SSO, evidence) and one folder per tool under `apps/`.
- `qa-unit` migrated from canvas-course-qa-unit v1.0.1. Same tests and results
  (see docs/parity-report.md). Credentials, course packs and tokens now live in
  the workspace.
- OAuth2 sign-in no longer needs express or open.
- Mock Canvas, core tests and the parity test.
- `init` and `doctor` commands.
