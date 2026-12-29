# Step 3 — Target architecture and acceptance criteria

**Status:** DRAFT — user scope clarified; awaiting fixtures and repository-group/ref/access decisions.

## Proposed logical architecture

```text
Archi repositories group / configured catalog
                    │
                    ▼
Read-only Git access / snapshot resolver ──► pinned repository snapshot
                    │                               │
                    │                               ▼
                    │                  v1/v2 native model parser
                    │                               │
                    │                               ▼
                    │             ArchiMate Model Exchange XML
                    │                               │
                    └───────────────────────────────┤
                                                    ▼
                                     local archimate-js fork
                                 catalog → model → view renderer
                                 view tree → selected view on canvas
                                 local-view link → target view
                                 external link → first-load downloader/cache
                                               → cached-model renderer
```

## Design constraints
- Read-only access. Use least-privilege credentials; never expose Git credentials to the browser.
- Resolve each opened model against an explicit ref/commit snapshot; show repository, ref, commit, and retrieval time.
- Parse untrusted XML defensively; constrain size/depth/time and provide actionable errors.
- Keep v1/v2 parsing separate from normalized model semantics and rendering.
- Preserve both the ArchiMate model graph and view-specific presentation graph: model elements/relationships, view nodes/connections, view membership, and references between them.
- Preserve/render notes, local-view links, groups, group labels, and descriptions; local-view links navigate to their target views.
- Preserve relationships across ArchiMate layers and make endpoints/relationship details inspectable.
- Right-side panel is exclusively a view tree/file-browser, with organization folders and labels where available. Clicking a view opens it in the main canvas; do not render individual elements or their properties in the sidebar.
- Per user direction, the implementation baseline is a local-only clone/fork of `archimate-js`, which is already based on diagram-js and provides ArchiMate rendering and Exchange import.
- Target pipeline is Archi-native v1/v2 → native-to-Exchange transformation → Open Group ArchiMate Model Exchange XML → local archimate-js fork.
- Keep the raw diagram-js clone as a reference only. It is generic and does not parse Exchange XML or provide ArchiMate semantics.
- Prove that Open Exchange conversion preserves required native information. Model notes, local-view links, and `v_ext_Git` data may require exchange properties, extensions, or a sidecar if the standard format cannot represent them.
- Primary local clone: `tool/02-implementation/archimate-js-local`, branch `local-archimate-viewer`, upstream base `52a3fb2e17177061467e41ef00226351fd011610`; upstream fetch remote and disabled push URL. Raw diagram-js reference clone is at `tool/02-implementation/diagram-js-local`.
- Treat `v_ext_Git` as an external repository locator and `v_ext_Git_ViewID` as the target view identifier. Exact locator syntax, ref policy, and authorization behavior remain open.
- Every element with `v_ext_Git` has a visible external-link/arrow affordance.
- First external click downloads the target model, stores it at `./.cache/external-models/<model-name>`, then renders the view identified by `v_ext_Git_ViewID` in the main canvas.
- Later clicks to the same cached external model render from cache rather than downloading on every click.
- Cache implementation must prevent path traversal and collisions between distinct repositories with the same model name. Keep metadata sufficient to identify repository/ref/commit; confirm exact directory naming and invalidation policy during planning.
- Deep dive is a core MVP flow. Preserve source/target navigation context, support repeated traversal, detect cycles, and clearly handle inaccessible repositories or missing views.
- Resolve targets through the configured Archi repositories group/catalog or a validated host policy; never fetch arbitrary URLs (SSRF protection).
- Do not perform server-side merge or mutation of coArchi repositories.

## Proposed MVP acceptance criteria
1. An authorized reader can browse the configured Archi repositories group/catalog and select a model/repository and supported ref.
2. The app displays the resolved ref/commit and retrieval status for each opened model.
3. Both v1 split-file and v2 single-file storage are detected and parsed, or unsupported inputs fail explicitly with a useful message.
4. The app lists views and renders representative views with readable layout, labels, relationships, notes, groups, descriptions, and supported styles.
5. The right-side tree contains only views and folder-like view groupings; selecting a view opens it in the main canvas.
6. View occurrences are linked to their underlying model elements/relationships; model-level and view-level information are not conflated or lost.
7. Cross-layer relationships are preserved and inspectable in the diagram.
8. Local-view links navigate to the intended view; group labels/descriptions and notes render correctly.
9. Every `v_ext_Git` element shows an external-link/arrow affordance.
10. First click downloads the model, caches it at `./.cache/external-models/<model-name>`, and renders the `v_ext_Git_ViewID` view in the main canvas.
11. Later clicks render the external model from cache; cache-hit behavior is tested.
12. The reader can continue traversing and return to the originating model/view.
13. Missing/malformed external locator, unsupported host/ref, denied access, missing view, and cycles are handled without a crash or silent fallback.
14. Warnings/unsupported features are distinguishable from complete rendering.
15. Source repositories remain unchanged; no write credential or Git mutation path exists.
16. Automated tests cover both storage generations, view tree navigation, view semantics, cache behavior, cross-model navigation, and malformed/unsafe inputs.

## Decisions still needed
- Git host integrations and authentication/access-control model.
- Exact plugin releases, v1/v2 fixtures, and v2 file format.
- How the Archi repositories group is represented and discovered.
- Default ref and whether historical/pinned commits are required.
- Exact `v_ext_Git` locator syntax and target ref convention.
- Cache refresh/invalidation policy and collision-resistant mapping from model identity to `<model-name>` cache directory.
- Whether local-view links encode a view ID directly or use another reference form.
- Hosting/runtime, expected model/diagram scale, accessibility/browser support, and performance targets.

## Evidence
Draft based on user requirements and plugin docs cited in `step_2_result.md`; not validated against repositories or a running prototype.
