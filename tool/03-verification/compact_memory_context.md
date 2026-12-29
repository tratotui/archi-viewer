# Compact memory context — verification

## Goal
Independently verify that the implemented viewer meets the agreed MVP and serves its target readers. Record only checks actually performed and their results.

## Sources of truth
- Agreed criteria in `01-planning`.
- Actual checkpoint results in `02-implementation`.
- Runnable tests and the validated publication model.

## Rules
- Do not say “all tests passed” unless commands and results are listed.
- Do not treat code presence as proof of a criterion; verify behavior.
- For each defect, record severity, reproduction steps, impact, and disposition.
- For blockers, ask the human a specific question and do not report an overall PASS.

## Output
Decision `ACCEPT`, `ACCEPT WITH LIMITATIONS`, or `REJECT`, with actual coverage, defects, and next-step recommendations.
