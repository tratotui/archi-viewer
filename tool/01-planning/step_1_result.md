# Step 1 — Product context, users, and scope

**Status:** IN PROGRESS

## Confirmed context
- **Product:** lightweight web application / read-only SparxEA alternative.
- **Input:** coArchi plugin Git repositories in two storage generations.
- **v1:** model split across many folders/files.
- **v2:** Git-backed as well; model stored as a single file in its Git repository.
- **v1 layout:** root `model/` directory containing folders and `folder.xml`.
- **v2 layout:** root-level `*.archimate` file, with no other model elements/files in the repository root (per user clarification; validate fixture details).
- **Portfolio:** many model repositories are part of one Archi repositories group. The viewer must expose the group as a catalog and support navigation across models.
- **Users:** leadership and architecture readers who need to browse without installing SparxEA or Archi.
- **Read-only boundary:** no source repository changes.
- **Core MVP deep dive:** every element with `v_ext_Git` gets a visible external-link/arrow affordance. On first click, download the external Git model, cache it at `./.cache/external-models/<model-name>`, and render its main view (target view ID from `v_ext_Git_ViewID`) in the main canvas. Subsequent clicks render from cache. This is a killer feature for traversing product architectures/packages, not a post-MVP item.
- **View/model semantics:** keep views and their displayed element/relationship occurrences distinct from underlying model objects. Make relevant elements and relations inspectable, including relationships between elements in different ArchiMate layers.
- **View content:** render notes, links to local views, groups, group labels, and descriptions. Local-view links must be interactive.
- **Right-side UI:** show only the model's views in a tree/file-browser style, with folder grouping and labels where available. Selecting a view opens it in the main canvas. Do not show individual elements or their properties in this panel.

## Initial user journeys
1. Reader opens the application and browses the configured Archi repositories group.
2. Reader selects a model/repository and opens one of its views.
3. Reader views architecture diagrams and uses the view-only tree to switch between views.
4. Reader follows a local-view link or activates an external-model affordance; first activation downloads/caches the model and renders the `v_ext_Git_ViewID` target, later activations use cache.
5. Reader continues traversing models and can return to the originating model/view/element.

## Proposed scope
- MVP: catalog/group browsing, v1/v2 parsing, view listing/rendering, notes/groups/descriptions/local-view links, model/view element and relationship inspection, repository/ref/commit freshness, and cross-model deep dive.
- Excluded unless separately approved: authoring, repository writes, Git merge/PR workflows, replacing Archi as an editor, and replacing all SparxEA repository/analytics functions.

## Evidence reviewed
- Official docs describe one Git repository per model and Grafico XML files describing individual objects: [Understand the Basics](https://github.com/archimatetool/archi-modelrepository-plugin/wiki/Understand-the-Basics).
- Plugin docs warn against normal server-side merges/PR merges due to model-corruption risk.
- User clarification is the source for v1/v2 storage distinction, portfolio organization, and deep-dive requirement.

## Open questions
- Which exact plugin releases correspond to the v1/v2 storage generations?
- How is the Archi repositories group represented/discovered (Git group, configured list, or another convention)?
- Which Git hosting products must be supported first?
- What exact locator/ref syntax is stored in `v_ext_Git`? How is the target model ref selected?
- Are all repositories readable by all intended users, or must app authorization mirror repository ACLs?
- Can the team provide sanitized v1/v2 repositories with representative views and external-link properties?
- Can fixtures include notes, local-view links, nested groups, descriptions, and cross-layer relationships?
- What is the expected cache refresh/invalidation behavior when a cached external repository has a newer commit?

## Next action
Obtain fixtures and resolve repository-group, ref, hosting, and authorization questions before declaring planning complete.
