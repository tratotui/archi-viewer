# Step 2 — Repository formats, parser, and renderer

**Status:** IN PROGRESS — fixture/source reconnaissance completed; renderer runtime spike not run.

## Test fixtures and observations

### v1: ArchiSurance coArchi repository
- Source: [archimate-models/archisurance](https://github.com/archimate-models/archisurance), shallow-cloned for inspection.
- Inspected commit: `66a3e5a45e76ae04f85fb84db4e16546b914b005`.
- Layout observed: root `model/`; 27 `folder.xml` files; 340 files under `model/`; view model files under `model/diagrams/`.
- Useful v1 split-file fixture with real model objects and diagram views.
- Inspection clone (outside project): `/private/var/folders/d0/j4rvh4cj53v8g1d76_dd1srr0000gn/T/opencode/archisurance`.

### v2/native single-file fixture
- Source: `examples-archi-files/singlefile-repo.archimate` (110,085 bytes).
- Root is `<archimate:model>` in namespace `http://www.archimatetool.com/archimate`, model `Archisurance`, native model version `5.0.0`.
- Observed 26 folders, 313 `<element>` objects, 249 view `<child>` nodes, and 199 `<sourceConnection>` entries.
- This is Archi-native XML, not evidence of Open Group ArchiMate Exchange serialization.

## Library facts reviewed
- `diagram-js` is a generic diagram display/editing engine (MIT); it does not provide ArchiMate parsing or semantics by itself.
- `archimate-js` is an ArchiMate modeler built on diagram-js. Its README states import/export support for ArchiMate 3.2 in The Open Group ArchiMate Model Exchange File Format, validated against XSD 3.1.
- Inspected package version: `archimate-js 0.6.2`, MIT, depends on `diagram-js ^15.30.1`. Its `.nvmrc` specifies Node 24; this environment has Node `v14.18.2`, so its tests/runtime were not run.
- `archimate-js` offers a read-only `Viewer` (selection, no canvas navigation) and `NavigatedViewer` (read-only, pan/zoom/keyboard navigation). Use one of these, not `Modeler`.
- `importXML(xml, viewId)` / `openView(viewId)` support opening a requested view. The right sidebar is a custom views-only tree; it must not render selected-element properties.
- The project provides ArchiMate notation/rendering, properties, documentation, groups, labels, and view nodes/connections. Handling of Archi-native notes and local-view links needs fixture-level validation.
- Direct support for coArchi v1 split XML or Archi-native `.archimate` files is not documented. Both supplied inputs are Archi-native formats. An adapter/conversion layer is required unless a direct import spike proves otherwise.
- Sources: [diagram-js](https://github.com/bpmn-io/diagram-js), [archimate-js](https://github.com/archimodel/archimate-js), [package metadata](https://raw.githubusercontent.com/archimodel/archimate-js/main/package.json), [changelog](https://github.com/archimodel/archimate-js/blob/main/CHANGELOG.md).

## Assessment matrix (source review; not a completed visual spike)

| Criterion | diagram-js alone | archimate-js |
|---|---|---|
| ArchiMate shape/relationship renderer | Must be built | Provided for supported Exchange-format input |
| Native Archi/coArchi v1/v2 parsing | Must be built | Not documented; adapter/conversion still needed |
| Read-only mode | Compose viewer-only modules | `Viewer` / `NavigatedViewer` available; avoid `Modeler` |
| Pan/zoom | Add navigation modules | `NavigatedViewer` provides navigation |
| Element selection | Add selection behavior | Viewer selection included |
| Right-side view tree | Custom UI/module | Custom UI/module using model views and organization folders |
| Cross-model/local-view links | Custom interaction and resolver | Custom interaction and resolver |
| Archi layout fidelity | Unknown until implemented | Must validate conversion fidelity |

## Clarified target pipeline and local fork direction
The intended pipeline is:

```text
coArchi v1 repository ─┐
Archi v2 .archimate ───┼─► native-to-Exchange transformation
                       └─► ArchiMate Model Exchange XML
                                   │
                                   ▼
                      local archimate-js fork
                          (diagram-js based)
```

Per user direction, the local implementation baseline is now a **local-only clone/fork of `archimate-js`**, not a hosted GitHub fork. This is the better fit because it already supplies ArchiMate Exchange import, rendering, selection, and a read-only navigated viewer on top of diagram-js. The raw `diagram-js` clone is retained as a reference only.

Important boundary: native v1/v2 models must first be transformed to Open Group ArchiMate Model Exchange XML. `archimate-js` is the renderer/importer after that transformation. Verify all required Archi-native details survive; if Open Exchange cannot represent a required feature, use a documented extension/sidecar or revisit the boundary.

Primary local clone: `tool/02-implementation/archimate-js-local`, branch `local-archimate-viewer`, upstream base `52a3fb2e17177061467e41ef00226351fd011610`. Its remote is named `upstream`; push URL is deliberately disabled. Raw diagram-js reference clone: `tool/02-implementation/diagram-js-local`, base `bec8dc49cff85197914df023949ad439a2cad425`, also with push disabled. No upstream changes have been pushed.

## Next spike
- Build a minimal local proof in the archimate-js fork: parse one Open Exchange fixture, render one view, select an element, and display its properties in a right-side panel.
- Convert the supplied v2 fixture and a representative v1 view to Open Exchange; compare render fidelity against Archi.
- Check notes, groups, labels, descriptions, local-view links, cross-layer relations, and custom `v_ext_Git` properties end-to-end.
- Verify runtime and test setup with a supported Node version; current environment Node 14 cannot run the current archimate-js project workflow which specifies Node 24.
- Record whether custom behavior belongs in the archimate-js fork or in application-level modules once the proof clarifies the extension points.

## Not yet verified
- No `npm ci`, browser test, or visual rendering comparison was run: current Node is 14.18.2, while `archimate-js` documents Node 24.
- No Open Exchange conversion or import attempt was made with either supplied fixture.
- Notes/local-view links and external properties were not confirmed in the fixtures.
- Local diagram-js and archimate-js clones exist; no custom renderer code has been implemented yet.
