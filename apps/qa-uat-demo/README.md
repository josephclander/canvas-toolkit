# qa-uat-demo (planned)

Signs in as each test user (core/browser/sso.js automated login, or the saved session), checks the course and role they land in, and captures a numbered screenshot walkthrough plus an HTML/PDF report. Draft exists in the project files as qa-screenshot-app.

Not built yet. When it is, it goes here as `apps/qa-uat-demo/run.js` and is registered in `bin/toolkit.js`. It must only import from `core/` and read client settings from the workspace.
