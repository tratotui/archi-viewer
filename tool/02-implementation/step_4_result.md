# Step 4 — Reliability and verification handoff

**Checkpoints:** 8–10/10  
**Status:** IN PROGRESS — backend and synthetic external-navigation flow are implemented; live GitLab end-to-end validation remains.

## Plan and criteria
- Clear error, loading, and empty-data states.
- External navigation: first click downloads/caches at `./.cache/external-models/<model-name>` and renders the `v_ext_Git_ViewID` target; repeat clicks use cache.
- Cache security, collision handling, and approved refresh/invalidation behavior.
- Automated tests and agreed accessibility/security measures.
- End-to-end scenario passed; documentation and known limitations are ready.

## Actual result
- Added loading, conversion failure, and conversion-note status messaging to the local fixture app.
- Added backend API routes for model metadata, view lists/details, and Exchange XML; GitLab tokens are held only by the server.
- Added validated GitLab file URLs for `v_ext_Git`, server-side file caching under `external-models`, and ephemeral external-model sessions for continued API navigation.
- Added an element outbound-link overlay and a back-to-previous-model/view control.
- Ran the backend-backed app at `http://127.0.0.1:4174`; confirmed model catalog and view detail responses and rendered the viewer.
- The app loads a checked-in workspace fixture read-only; no model writes occur.
- Real GitLab credentials/repository verification and broader repository authorization are still pending.

## Checks / evidence
- Test commands and results: `npm run all` — 491 browser tests and 6 backend tests passed; lint 0 errors / 66 existing upstream warnings.
- Synthetic external scenario: parse the GitLab file URL, use the server-only token, cache the file, resolve `v_ext_Git_ViewID`, and load subsequent view details from the ephemeral model; passed.
- End-to-end scenario against a real GitLab repository and model fixture with external properties: pending.
- Documentation/artifacts: `archimate-js-local/README.md` and `archimate-js-local/`.

## Deviation / human question
- Planned vs actual:
- Impact:
- Question and options:
- Decision / retest:
