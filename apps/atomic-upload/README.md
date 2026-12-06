# atomic-upload

Uploads QTI packages into **Atomic Assessments** (the Atomic Jolt tool in
Canvas) by driving the Canvas UI, because there is no API access. For each row
of a jobs CSV it:

1. checks the zip (imsmanifest.xml at the root, one quiz per file, a readable
   quiz title) before opening a browser;
2. opens the course's Atomic Assessments page, then Content Manager > More
   Options > Add Content, chooses QTI, attaches the zip and clicks Upload File;
3. builds an assessment from the imported activity (New Assignment dropdown >
   **New from existing activity**), names it, applies a **settings profile**
   and saves it;
4. takes a screenshot after every step and writes `results.csv`.

One QTI file = one quiz = one activity (item bank) = one assessment.

## Status

Tested only against the mock in `mock/` (`npm test`). The button names are
**guessed** from Atomic Jolt's help pages and university guides. They live in
`selectors.js` as `DEFAULT_LABELS` and can be overridden from the workspace
without changing code. Expect to adjust a few on the first real run.

## Setup

Uses the shared browser session: run `npm run auth:browser` once and sign in
through SSO yourself. Then, in the workspace (`npm run init` creates these):

- `toolkit.config.json` > `atomicUpload`:
  - `toolExternalToolId`: the number in the tool's URL
    (`/courses/123/external_tools/<id>`). Optional; without it the tool is
    opened from the course menu link (label `toolNav`).
  - `importTimeoutSeconds`, `saveTimeoutSeconds`.
  - `profilesFile`: defaults to `atomic-upload/assessment-profiles.json`.
  - `labels`: overrides for any `DEFAULT_LABELS` entry (case-insensitive regex),
    e.g. `{ "addContent": "add items" }`.
- `atomic-upload/assessment-profiles.json`: named settings profiles. Each has an
  optional `preset` (a saved Atomic Assessments preset to load first) and a
  list of `settings`: `label` (text on screen), `type` (checkbox, number, text,
  select, date), `value`, and `section` for settings under More Options (such
  as "General Settings"). If any setting cannot be found or set, the assessment
  is **not saved**.
- `atomic-upload/jobs.csv` (see `jobs.example.csv`):

| column | required | meaning |
|---|---|---|
| course_id | yes | Canvas course id |
| qti_zip | yes | path to the zip, relative to the CSV |
| assessment_title | no | defaults to the quiz title in the zip |
| settings_profile | no | defaults to `default` |
| activity_name | no | only if the imported activity's name differs from the quiz title |

## Use

```bash
npm run atomic-upload -- jobs.csv --dry-run      # check every row, no browser
npm run atomic-upload -- jobs.csv --headed       # run it in a visible window
npm run atomic-upload -- jobs.csv --pause        # stop on a failure with the Playwright Inspector
npm run atomic-upload -- jobs.csv --import-only  # upload only, no assessments
npm run atomic-upload -- --record 12345          # open the recorder to read the real button names
```

A relative CSV path is looked up in the current folder, then in
`<workspace>/atomic-upload/`. Output goes to
`<workspace>/runs/atomic-upload/<timestamp>/`.

Statuses in `results.csv`: `assessment created`, `imported` (with
`--import-only`), `skipped` (failed the checks), `failed` (import did not
finish), and `imported, assessment failed`. In the last case the upload
worked: do not re-run that row or the quiz is imported twice.

## Not done yet

- Due and availability dates per row, overrides, the Feedback Timing grid.
- Publishing the Canvas assignment after saving.
