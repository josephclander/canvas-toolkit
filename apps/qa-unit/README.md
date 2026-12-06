# qa-unit: course configuration unit tests

Migrated from [canvas-course-qa-unit](https://github.com/josephclander/canvas-course-qa-unit) v1.0.1.
Expectations for a course are written in a **course pack**; Jest checks the live
course against them through the Canvas API.

```bash
npm run qa-unit 12345
npm run qa-unit 12345 -- --testNamePattern="Course settings"
npm run course 12345          # old command name still works
```

## Course packs

Course packs live in your **workspace**, not in the code:

```
<workspace>/course-packs/
├── index.json                 { "12345": "my-course" }
└── my-course/
    ├── config.json            executable expectations
    └── requirements.yml       human-readable intent (not executed)
```

Only fields you set are checked. `startDateRequired`/`endDateRequired` default
to "required" when left out, same as before. The schema is
[schema/canvas-course.schema.json](schema/canvas-course.schema.json).

## What changed in the migration

| | canvas-course-qa-unit | canvas-toolkit qa-unit |
|---|---|---|
| Credentials | `.env` in the code folder | `<workspace>/.env` (same variable names) |
| Course packs | `course-packs/` in the code folder | `<workspace>/course-packs/` |
| OAuth2 token | `canvas-course-qa-unit.token.json` in the current folder | `<workspace>/.auth/canvas-api-token.json` |
| OAuth2 sign-in | `npm run oauth2:login` (express + open) | `npm run auth:api` (or `oauth2:login`), no extra packages |
| Canvas API code | `utils/canvas*.js` | shared `core/canvas-api/` |
| Tests, assertions, messages | | unchanged |

`npm run test:parity` runs the original and this version side by side against the
mock Canvas and compares every test result. See the main README.

## Moving your existing setup

1. `npm run init` to create the workspace.
2. Copy your old `.env` over `<workspace>/.env`.
3. Copy your old `course-packs/` folder into the workspace.
4. If you use oauth2, run `npm run auth:api` once (the token file moved).
