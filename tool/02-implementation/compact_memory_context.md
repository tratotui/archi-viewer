# Compact memory context — implementation

## Stage goal
Build the MVP strictly according to decisions and criteria agreed in `01-planning`. Primary renderer base is the local `archimate-js` clone at `tool/02-implementation/archimate-js-local`; raw `diagram-js` clone is reference-only. Before code changes, confirm the Node 24 runtime required by upstream is available.

## Deviation handling
Execute checkpoints in order. On `BLOCKED` or `NEEDS DECISION`, pause dependent work, record planned/actual/evidence/impact, and ask the human a specific question with options and a recommendation. After the answer, record the decision and rerun the check. Never mark a checkpoint PASS without evidence.

## Ten checkpoints
1. Establish the project structure and reproducible environment.
2. Implement loading and validation of the agreed model artifact.
3. Read/transform elements, relationships, and views without silent data loss.
4. Implement model catalog/selection and publication-version metadata.
5. Implement the main diagram viewer.
6. Implement navigation/zoom/pan and large-diagram behavior per planning criteria.
7. Implement the left-side views-only tree, local-view links, notes/groups/descriptions, and diagram-level element/relationship rendering (including native bendpoints). Do not show individual elements/properties in the sidebar. Use the sparse Seata Saga designer clone as a UI/reference example.
8. Implement the `v_ext_Git` affordance and first-click external model download/cache at `./.cache/external-models/<model-name>`; render the `v_ext_Git_ViewID` view and use cache on repeat clicks.
9. Add loading, empty, and clear error states; test cache safety, view resolution, navigation history, and access controls.
10. Run end-to-end scenarios, complete documentation, and hand off to stage 03.

Record each checkpoint in the corresponding `step_N_result.md`.
