<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Documentation

- [IMPLEMENTATION.md](IMPLEMENTATION.md) is the current-architecture reference. Read it
  before making non-trivial changes; keep it in sync when a change alters how a system
  works (not just what it does).
- [PLAN.md](PLAN.md) is the running change log. For every prompt that changes the app,
  add an entry — what changed and why, one entry per unit of work, newest first. Skip it
  only for purely mechanical changes (typos, formatting). This is the log, not
  `IMPLEMENTATION.md` — update the architecture doc too when a change actually changes
  the architecture, but always log the change here regardless.
