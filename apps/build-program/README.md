# build-program (planned)

Builds a programme (courses, sections, modules, assignments, enrolments) from a spec file. The code is the engine, the spec is the client: name templates and structure live in a spec in the workspace, never in the repo. Replaces the Postman collection. See docs/ROADMAP.md.

Not built yet. When it is, it goes here as `apps/build-program/run.js` and is registered in `bin/toolkit.js`. It must only import from `core/` and read client settings from the workspace.
