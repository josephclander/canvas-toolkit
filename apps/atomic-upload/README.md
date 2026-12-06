# atomic-upload (planned)

Uploads QTI packages into Atomic Assessments by driving the Canvas UI (no API access). Draft exists in the project files as canvas-atomic-qti-uploader; its login.js becomes core/browser/session.js.

Not built yet. When it is, it goes here as `apps/atomic-upload/run.js` and is registered in `bin/toolkit.js`. It must only import from `core/` and read client settings from the workspace.
