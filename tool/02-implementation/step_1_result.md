# Step 1 — Project foundation and reproducible environment

**Checkpoint:** 1/10  
**Status:** PASS (baseline)

## Plan and criteria
- Implement the agreed project structure and technology stack.
- Installation, startup, build, and baseline checks are reproducible from documentation.

## Actual result
Local `archimate-js` working clone and `local-archimate-viewer` branch are in place. Node 24 was run ephemerally via `npx`; dependencies installed with `npm ci`. Chromium was installed for browser tests.

## Checks / evidence
- `npx --yes --package=node@24 --package=npm@11 npm ci` — passed.
- Baseline before custom changes: `npm run all` — lint 0 errors / 66 existing warnings; 480 tests passed.
- Artifacts: `archimate-js-local/LOCAL_FORK_CONTEXT.md`.

## Deviation / human question
- Planned vs actual:
- Impact:
- Question and options:
- Decision / retest:
