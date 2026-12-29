# Step 3 — Core reader experience

**Checkpoints:** 4–7/10  
**Status:** IN PROGRESS — backend model catalog and view APIs are implemented; real GitLab-linked fixture validation remains.

## Plan and criteria
- Model catalog/selection and visible publication version.
- View agreed diagrams and navigate them.
- Use a left-side views-only tree to switch diagrams; do not show individual elements or properties in the sidebar.
- Preserve/render notes, groups, labels, descriptions, local-view links, and cross-layer relationships.
- Validate behavior using a representative model and target diagram sizes.

## Actual result
- Added `ArchitectureViewer`, a read-only `NavigatedViewer` composition with a right-side views-only tree.
- Tree shows view names, groups them using Open Exchange organization folders where available, and opens the chosen view on the canvas.
- View names are sorted alphabetically within their folders, and an accessible text field filters the tree by view/folder name.
- At each level, folders are listed first and sorted alphabetically, followed by single views sorted alphabetically.
- The synthetic `Views` heading/root is omitted; only views and real model folders remain, and zoom controls are pinned to the canvas bottom-left.
- Container element labels, labeled groups, and note labels are aligned top-center in the renderer.
- Native diagram references render as visibly clickable links and open their target local view.
- Native relationship bendpoints are resolved from Archi's relative start/end offsets and render at their intended diagram coordinates.
- Multi-bendpoint manual routes dock to endpoint edges along the route direction, avoiding unnecessary diagonal stubs.
- View-level `connectionRouterType="1"` creates orthogonal routes for relationships without explicit bendpoints; omitted/`0` remains manual.
- Access relationships now get a target arrow by default when no access type is set; explicit native `accessType` attributes are preserved for Read/Write marker rendering.
- Group labels and available group documentation are retained in the rendered group label.
- Sidebar does not render individual elements or element properties.
- View labels are assigned as text content, not interpreted as HTML.
- Upstream `Viewer` / `NavigatedViewer` defaults remain unchanged.
- Added a Node/Vite backend app with a first-pass server-side converter for the supplied Archi 5.x single-file fixture; it imports 125 elements, 181 relationships, and 18 views.
- The browser fetches configured model metadata and Exchange XML from the backend, opens the alphabetically first view, and navigates between views from the tree.
- The backend exposes model/view detail APIs with semantic properties and extensions, and handles GitLab source files with configurable server-side token and TTL cache.
- Elements with GitLab file-URL extension properties receive an outbound-link control; external navigation preserves a back-to-origin model/view entry.
- Added a Seata-inspired right-side inspector. Diagram shapes use a pointer cursor; selecting one shows its name, type, documentation, custom properties, and extension values as safe text.
- View conversion preserves nested occurrence containment and native diagram bounds instead of flattening nested children into the view root.

## Checks / evidence
- `test/spec/ArchitectureViewer.spec.js`: 4 browser tests cover alphabetical ordering, filtering, view opening, nested organization folders, and safe text rendering.
- `test/spec/NativeModelViewer.spec.js`: supplied v2 fixture conversion and render test passed.
- The native fixture test checks the nested group/child relationship and exact stored x/y/width/height values.
- Tests verify center-top Exchange alignment for labeled groups/notes and renderer style alignment for nested elements.
- Tests verify group labels and diagram-reference target resolution/navigation.
- Full suite: 23 browser test files / 491 browser tests and 6 backend tests passed.
- Lint: 0 errors; 66 existing upstream warnings.
- Manual browser check: `http://127.0.0.1:4174`; the server returned the model catalog and view detail APIs and rendered the viewer.
- Manual inspector check: selected the “Intermediary” occurrence; the right panel showed `Name = Intermediary` and `Type = BusinessRole`; the rendered element cursor computed to `pointer`.
- Screenshots/artifacts: local app at `tool/02-implementation/archimate-js-local/`.
- Known UX/performance limitations:
  - Converter is fixture-focused, not a general Archi v1/v2 converter; style fidelity and full note/custom metadata fidelity remain incomplete.
  - External navigation has synthetic backend integration coverage but has not been exercised against a real GitLab repository/token or a supplied model containing `v_ext_Git`.
  - Source ref/commit metadata is not yet displayed in the UI.

## Deviation / human question
- Planned vs actual:
- Impact:
- Question and options:
- Decision / retest:
