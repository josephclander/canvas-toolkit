# Roadmap and design notes

## Principle: the code is the engine, the workspace is the client

| In the repo (generic) | In the workspace (client-specific, stays at work) |
|---|---|
| How to call the Canvas API, sign in, take screenshots | Canvas URL, credentials, developer key |
| What a course pack *can* check | Which courses and which expectations |
| How to build courses/modules/assignments from a spec | The programme spec: structure, naming formulas, variables |
| How to drive a fragile web app carefully | That app's selectors and field names |

## Order of work

1. **qa-unit**: done (v0.1.0).
2. **Bring the drafts onto the core**: `qa-uat-demo` (from qa-screenshot-app)
   and `atomic-upload` (from canvas-atomic-qti-uploader; ported, awaiting a
   first run against the real tool). Their own sign-in
   code is replaced by `core/browser`.
3. **qa-settings**: UI-side settings checks with screenshots.
4. **build-program**: the Postman replacement (below).
5. **core/careful**: verify-every-step helpers for no-API apps.

## build-program: migrating the Postman collection

Postman today mixes three things: the API calls (generic), the variables and
formulas (client conventions), and the data for one programme. Split them:

- **Engine (repo):** a list of supported steps such as `createCourse`,
  `createSection`, `createModule`, `addModuleItem`, `createAssignment` and
  `enrol`. Each maps to one Canvas API call. A template filler expands
  `{{programme}}-{{cohort}}-{{n}}`-style names from variables, plus a small set
  of formula helpers (pad, upper, date offsets).
- **Spec (workspace):** one YAML file per programme, listing the variables and
  the steps. It can be filled in from the naming prompt's output.
- **Run modes:** `--dry-run` prints every call and resolved name without
  calling Canvas. A real run writes a log of created IDs so a run can be
  resumed or checked.

To migrate, export the Postman collection and environment at work. Turn each
request into a step type and each Postman variable into a spec variable. The
repo gets a made-up example spec of the same shape.
