# Plan: Online Architecture Viewer

## Goal

Design, implement, and verify a browser-based tool for reading published ArchiMate models. The tool should give leadership access to architecture without requiring SparxEA/Archi installation, while keeping the versioned Git workflow as the basis for publication.

## Stages

1. [`01-planning/`](01-planning/) — capture context, users, data format, technology options, and selection criteria.
2. [`02-implementation/`](02-implementation/) — implement the agreed MVP through ten checkpoints.
3. [`03-verification/`](03-verification/) — verify functionality, quality, security, and alignment with the goal; record the actual outcome.

Each stage has a compact handoff context, up to four step result files, and a test checklist. Until work is actually performed, result files are templates, not evidence of completion.

## Deviation and checkpoint handling

At each implementation checkpoint, record the result, evidence (commands, tests, screenshots/artifacts, or links), and status: `PASS`, `BLOCKED`, or `NEEDS DECISION`.

If a check fails, an incompatibility or material risk is discovered, or a decision is needed that is not covered by the agreed context:

1. stop work on dependent checkpoints;
2. record what was planned, what was actually done, evidence, and impact;
3. ask the human a concise, specific question with options and a recommendation;
4. record the decision and continuation criteria after receiving the answer;
5. rerun the affected check before continuing.

Do not silently bypass a blocker or replace the agreed criteria with a more convenient implementation.

## Candidate stack (to be validated during planning)

- Model/export: ArchiMate Exchange exported from Archi; validate the exact format and data preservation against real examples.
- Diagram rendering: provisional base is a local-only `archimate-js` fork (`tool/02-implementation/archimate-js-local`), built on diagram-js. Raw diagram-js clone is reference-only. Native v1/v2 → Open Exchange transformation remains a separate required adapter.
- Client/server: decide based on existing infrastructure/repository and planning results; avoid introducing unnecessary technology.
- Validation: automated parsing/rendering tests, fixture models, static checks, and browser scenarios where appropriate.

## MVP Definition of Done

- A model is loaded from the agreed publication artifact, and its version is visible to the reader.
- A user can open a catalog of published models, select a diagram, and view it in a browser.
- Selecting an element shows agreed basic information and relationships, if included in the approved MVP scope.
- Format and publication errors are explained and do not silently produce an incorrect rendering.
- Planned tests have been run; actual commands and results are recorded in `03-verification`.
- Required decisions, limitations, and known defects are listed; unverified items are not reported as complete.
