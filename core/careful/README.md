# core/careful (planned)

A small library for driving fragile web apps that have no API and weak error
handling (for example an in-house ERP). Generic by design: page selectors and
field names for a real system are written in the workspace, not here.

Planned building blocks:

- `act(step)`: perform one UI action, then **verify** its effect by reading the
  page back (value saved, row present, banner shown), with retries and a
  screenshot on failure. No action is assumed to have worked.
- `retire(item)`: the "never delete" pattern. Rename an item to
  `—delete<YYYY-MM-DD>` (unique-suffixed) so its name is free to reuse.
- Dry-run mode that logs what it would do.
- A run log (JSON + screenshots) under `<workspace>/runs/`.

Develop it against a mock page with the same shape as the real one: a made-up
or redacted example, never real screenshots or HTML from work.
