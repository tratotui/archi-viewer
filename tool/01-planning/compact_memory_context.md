# Compact memory context — planning

## Mission
Design a lightweight, web-based, read-only SparxEA alternative for browsing ArchiMate models stored in Git repositories managed by the Archi Model Repository / coArchi plugin.

## Confirmed user direction
- Read coArchi repositories through a read-only access layer; never modify source repositories.
- Support two Git-backed plugin storage generations:
  - **v1:** one model split across many folders/files.
  - **v2:** Git-backed as well; one model stored as a single file in a Git repository.
- **v1 layout:** root `model/` directory containing folders and `folder.xml`.
- **v2 layout:** one root-level `*.archimate` file and no model object files/directories alongside it.
- Many model repositories are organized as part of one **Archi repositories group**. Present and navigate this portfolio.
- Preserve views and their displayed element/relationship occurrences, as well as underlying model elements/relationships, including cross-layer relationships.
- Render view notes, local-view links, groups, group labels, and descriptions. Local-view links must be interactive.
- **Cross-model deep dive is a core MVP / killer feature.** Any element with `v_ext_Git` displays an external-link/arrow affordance. First click downloads the external Git model, stores it under `./.cache/external-models/<model-name>`, then renders the external model's main view identified by `v_ext_Git_ViewID` in the main canvas. Later clicks render from cache.
- The right-side panel is exclusively a view navigator: render views in a tree/file-browser style, with folder grouping and labels where available. It must not display individual model elements or element properties.

## Evidence and discrepancy
- Public plugin docs describe one Git repository per model and Grafico-style XML files, each describing one object (element, relationship, or view). This matches the user-described v1.
- Plugin docs warn against ordinary hosting-side merges/PR merges because they may corrupt models.
- Public docs reviewed do not explain the user-described v2 single-file storage behavior. Treat the user statement as a requirement; validate exact serialization and plugin release mapping against fixtures and plugin source.
- Sources: [plugin wiki](https://github.com/archimatetool/archi-modelrepository-plugin/wiki), [Understand the Basics](https://github.com/archimatetool/archi-modelrepository-plugin/wiki/Understand-the-Basics), [Change Log](https://github.com/archimatetool/archi-modelrepository-plugin/wiki/Change-Log), [source](https://github.com/archimatetool/archi-modelrepository-plugin).

## Planning priorities
1. Define Archi repositories group/catalog, Git host/access, repository/ref selection, and v1/v2 fixtures.
2. Learn from plugin source and inspect v1 root `model/` + `folder.xml` and v2 root `*.archimate` layouts, including view semantics and assets.
3. Use the local `archimate-js` fork as the provisional renderer base; validate native-to-Exchange conversion with real models. Raw `diagram-js` is reference-only.
4. Specify local/external view navigation, navigation history, ref/auth policy, trust boundaries, cycles, missing targets, and unavailable repositories.
5. Define architecture, operational/security constraints, acceptance criteria, and implementation checkpoints.

## Guardrails
- Read-only: no commit, push, merge, branch mutation, or write credentials.
- Treat repository content and external links as untrusted input.
- Do not silently render partial/incorrect data.
- Do not claim format support until verified against fixtures and plugin output.
- Cache identities must avoid collisions across repositories/refs and unsafe path names while preserving the requested cache location convention.
- Result files are evidence records; statuses must reflect actual work.

## Stage output
Approved design and implementation plan, with unresolved decisions explicitly escalated. See `step_1_result.md`–`step_3_result.md` and `test_todos.md`.
