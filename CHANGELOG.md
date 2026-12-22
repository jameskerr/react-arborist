# Version 5.3.1

**Fixes**

- `useSimpleTree` now keeps dragged rows in order when several are moved at once. Before, dragging a multi-row selection to a spot above it, or into a folder, dropped the rows in reverse order. (#420)

# Version 5.3.0

**Features**

- Support coordinating multiple trees and external droppables inside a shared `@dnd-kit` `<DndContext>` via `externalDndContext`, optional `dndId`, `treeCollisionDetection`, and `treeAccessibility` (issue #396). Each external-context tree namespaces its draggable/droppable IDs per instance, filters drag events and `<DragOverlay>` previews to its own nodes, and exposes `{ id, dragIds, node, data, treeId }` on `active.data.current` for parent drop handlers (`dragIds` is the whole selection when the grabbed row is selected, otherwise `[id]`), while standalone trees keep their existing unprefixed IDs. The `TreeApi` constructor gains an optional fifth `dndId` argument, so code that constructs one directly keeps compiling. (#410)

# Version 5.2.0

**Features**

- A custom `renderContainer` can now be built from the public API (issue #52). It receives the tree as a `tree` prop and re-renders when the visible nodes change, and `DefaultContainer`, `RowContainer`, `handleTreeKeyDown` and `useTreeApi` are exported to build one with. The README documents what a custom container is responsible for. A container that spreads its props onto a DOM element should now drop `tree` before spreading, or React will render it as an attribute. (#411)

# Version 5.1.0

**Features**

- The `height` prop now accepts a CSS value or `"auto"` as well as pixels. A CSS
value (`"100%"`, `"50vh"`, `"calc(100% - 2rem)"`) is applied to the tree element
and measured, so a tree can fill its parent without a resize observer of your
own. `"auto"` grows the tree to fit its rows. A new `maxHeight` prop caps that
growth and keeps the list virtualized: `height="auto" maxHeight="100%"` is as
tall as the rows or the parent, whichever is shorter. Trees with a numeric
`height` measure nothing and behave as before (issue #86). (#386)

# Version 5.0.0

**Breaking Changes**

- Replace `react-dnd` and `react-dnd-html5-backend` with `@dnd-kit/core` (`^6.3.1`) as a peer dependency, removing the global HTML5 backend singleton conflict (#319) so each `<Tree>` owns its `<DndContext>`. Node renderers using `ref={dragHandle}` keep working unchanged while custom `renderRow` components receive drag listeners on `attrs` (and must spread `{...attrs}` while composing pointer/mouse/touch handlers); `<DragOverlay>` now renders drag previews so `DragPreviewProps` drops `offset` and `mouse` and the preview mounts only during an active drag with `isDragging` always `true` (so previews that animated out on `isDragging === false` will not get that render); `XYCoord` is defined locally; pointer-only `sensors` (no `KeyboardSensor`) and `accessibility` props are added; `dndBackend`, `dndManager`, `dndRootElement`, and `dragType` are removed rather than deprecated; and capabilities tied to `react-dnd` or native HTML5 drag and drop (external `react-dnd` targets, OS/cross-app drops, iframe `dndRootElement`, and shared multi-tree `<DndContext>` tracked in #396) are dropped (see "Migrating from v4" in the README). (#391)

# Version 4.1.2

**Fixes**

- Selection add and remove copy the selection `Set` instead of mutating the previous one, so an earlier `selectedIds` snapshot stays unchanged after the next select or deselect. `TreeProvider` also uses each store's own state as its SSR snapshot instead of sharing one module-level state object across tree instances. (#400)

# Version 4.1.1

**Fixes**

- Keyboard shortcuts no longer corrupt type-to-find: PageDown used to fall through and append the literal string "PageDown" to the search term, and other non-character keys and modifier shortcuts are now ignored as well. AltGr and macOS Option-composed letters still reach the search. Each tree also keeps its own search term instead of sharing one term across every tree on the page.

`A` without an `onCreate` handler now runs type-to-find instead of doing nothing, matching what a plain character does.

Backspace now deletes the visible selected rows rather than the focused row when the two differ (arrowing moves focus without selecting, and selected rows hidden by a search filter or collapsed folder are skipped), falling back to the focused row when no visible row is selected. Deleted ids are also cleared from the selection so pressing Backspace again deletes the newly focused row, and focus moves to the nearest visible row that survives the deletion (skipping descendants inside a selected folder, or moving to the previous visible row at the end of root).

Internally, the keyboard commands moved into one table of small handlers, so the tree's keydown branch is no longer 200 lines long, and the duplicated `computeDrop` branches are merged. (#399)

# Version 4.1.0

**Features**

- `tree.scrollTo()` no longer swallows errors thrown while scrolling to a node. It still ignores the case where the id never appears, but any other error now rejects the returned promise instead of failing silently. Scrolls that focusing, selecting or editing a node start on their own still never reject. It also always returns a promise now, including when the id is empty. (#407)

**Fixes**

- A newer `tree.scrollTo()` call now replaces an older one that is still waiting for its row, so the list no longer jumps back to the older target when that row appears later. Scrolls that focusing or selecting a node start never replace a pending call. (#407)

# Version 4.0.2

**Fixes**

- `tree.scrollTo()` no longer keeps polling every 10 ms for the life of the page when the id never appears in the tree; it stops once it gives up (issue #403). (#404)

# Version 4.0.1

**Fixes**

- Dragging no longer makes the drag preview lag behind the pointer: hovers reach the store at most once per animation frame, and only rows whose drop highlight changes re-render. (The internal `tree.state.nodes.drag.destinationParentId` / `destinationIndex` fields moved to `tree.state.dnd`; use `tree.dragDestinationParent` / `tree.dragDestinationIndex` instead.) (#385)

# Version 4.0.0

**Breaking Changes**

- `react-dnd` and `react-dnd-html5-backend` are now **peer dependencies** instead of
bundled dependencies — install them alongside react-arborist (`npm install
react-arborist react-dnd react-dnd-html5-backend`). This fixes a global singleton
conflict (#319) where apps that also used react-dnd ended up with two independent
copies of the library, causing drag-and-drop to silently break or throw "Cannot have
two HTML5 backends at the same time." Both peers must be v16 (`^16`), and both are
required even when you pass your own `dndBackend` / `dndManager`, because the drag
preview calls into `react-dnd-html5-backend` on every drag. react-dnd v16 is ESM-only,
and react-arborist now ships a single ESM build too (the CommonJS `dist/main` build is
gone), so `import` and `require` load the same copy instead of two copies with
separate React contexts. `require("react-arborist")` from CommonJS relies on
`require(esm)`, unflagged from Node **22.12** — now the `engines.node` floor, which
package managers check at install time, so installing v4 requires Node ≥ 22.12 even
for bundler and browser consumers. CommonJS TypeScript projects on Node module
resolution need `module: "nodenext"` (TypeScript ≥ 5.8) or `"node20"` (TypeScript
≥ 5.9); `"node16"` and `"node18"` report TS1479. Jest users must add
`react-arborist` to the `transformIgnorePatterns` exception list alongside react-dnd
(see the README). The package also declares an `exports` map: `react-arborist` and
`react-arborist/package.json` resolve as before, but deep imports such as
`react-arborist/dist/module/...` are no longer resolvable. The `react` and `react-dom`
peer floor rises from 16.14 to **18**: the build now imports `react/jsx-runtime`
and `useSyncExternalStore` directly from React, which older versions can't provide
to ESM consumers. (#371)

**Fixes**

- `@types/react-window` is now a regular dependency instead of a dev dependency.
react-arborist's public type declarations reference react-window types (`onScroll`,
`outerElementType`, `innerElementType`, `tree.list`, scroll alignment), so without it
TypeScript reported TS7016 under `skipLibCheck: false` and silently typed those as
`any` otherwise. (#371)

# Version 3.16.0

**Features**

- Added a `filteredCount` getter to the tree API, reporting how many nodes match
the current `searchTerm` across the whole tree (regardless of which folders are
open), or 0 when there is no active search. Consumers can now render a match
count or a "no results" message via `isFiltered && filteredCount === 0` instead
of inspecting `visibleNodes` (issues #112 and #256). (#383)

**Fixes**

- The default `searchMatch` no longer searches a node's children. It previously
stringified every value of the node's data, the `children` array included, so
each ancestor of a match counted as a match itself, and terms like `id` or
`name` matched every folder by hitting keys nested in the children data. The filtered list is unchanged — parents of a match
are still shown to keep the tree's structure — but `tree.filteredCount` now
reports real matches. (#383)

# Version 3.15.1

**Fixes**

- Fixed the drag destination (`willReceiveDrop`, `dragDestinationParent`) reporting
a parent the cursor forbids. The hover handlers recorded a destination on every
hover — even where `canDrop()` was false — so dragging a folder toward its own
subtree left the reported parent pointing at that folder while the cursor said
"no drop." The consumer-facing destination and the cursor are now both gated on
`canDrop()` and stay consistent; releasing over an invalid spot is still rejected
rather than falling back to a root drop (the parentId half of issue #247). (#382)

# Version 3.15.0

**Features**

- Added an `adjustMoveIndex` helper for custom `onMove` handlers. `onMove`'s
`index` is a pre-removal slot (it counts the destination rows as displayed,
with the dragged rows still in place), which trips up handlers that splice the
dragged rows out before inserting them — dragging a row just below itself would
jump it past its neighbor. `adjustMoveIndex({ index, dragIds, siblingIds })`
returns the index to insert at after removal. `SimpleTree`/`useSimpleTree` are
unaffected; they already insert before removing (issue #247). (#381)

# Version 3.14.0

**Features**

- Dragging into the gap between an open folder and its first child now supports a
horizontal slide, matching how items and closed folders already behave. Sliding
right still drops the node as the folder's first child (the previous behavior);
sliding left drops it as a sibling — or grandsibling — of the folder, bounded by
the folder's ancestor chain. `computeDrop` previously hard-coded this gap to
"first child," so the level was pinned and the slide never engaged (issue #330). (#378)

# Version 3.13.2

**Fixes**

- Inputs rendered inside the tree (e.g. an `<input>` in a modal) can now receive
Space characters again. The tree's keyboard handler no longer intercepts
keystrokes that originate from a nested form field or contenteditable element. (#377)

# Version 3.13.1

**Fixes**

- `NodeApi` action methods (`toggle`, `select`, `activate`, `focus`, `edit`, etc.)
are now bound to the node, so passing them as callbacks — e.g.
`<Toggle onClick={node.toggle} />` — no longer throws "Cannot read properties of
undefined (reading 'tree')" when invoked detached. (#374)

# Version 3.13.0

**Features**

- `useSimpleTree` now accepts an `onChange` option, called with the full data
array after any internal move/create/rename/delete — a single place to persist
the whole tree without wiring up each handler yourself. (#373)

# Version 3.12.0

**Features**

- Added a `disableDeselectOnClick` prop. By default, clicking the empty area
below the rows clears the selection; setting this prop keeps the current
selection intact instead (#245, #308). (#369)

# Version 3.11.0

**Features**

- `TreeApi` now exposes `scrollToOffset(offset)` to scroll the list to an exact
pixel offset from the top, and a `scrollOffset` getter to read the current
position — the offset-based counterpart to `scrollTo(id)`, useful for saving
and restoring scroll position (#194). (#368)

# Version 3.10.6

**Fixes**

- `scrollTo` (and the `selection` prop / `tree.scrollTo()` paths that use it) now
scrolls horizontally as well as vertically, bringing a deeply nested node's
indented content into view when rows overflow the tree's width. Previously only
the vertical position was adjusted, leaving deep nodes off-screen to the right. (#367)

# Version 3.10.5

**Fixes**

- `TreeApi` methods (`select`, `focus`, `delete`, `edit`, node creation, etc.) now
honor a custom `idAccessor` when given raw row data, instead of always reading
`.id`. The identifier parameters and the `onCreate` return type accept your data
type, so a custom accessor works end-to-end. (#366)

# Version 3.10.4

**Fixes**

- `initialData` now honors `idAccessor` and `childrenAccessor` (issue #73, also
#170). The built-in data controller behind `initialData` hardcoded `id` and
`children`, so trees keyed differently couldn't be reordered (drag ids never
matched) and moving a node with children dropped them. The controller now reads
ids and children through the same accessors as the rest of the tree. A string
`childrenAccessor` is fully supported for reorder/create/delete; a function
`childrenAccessor` is read-only, so write-back falls back to the `children` key. (#365)

# Version 3.10.3

**Fixes**

- A node can no longer be dragged while it's being renamed (issue #195).
Previously, dragging inside the rename input picked the row up and moved it —
visible even in the official Gmail demo. The drag source now refuses to start a
drag while the node is in editing state, matching the VS Code explorer. (#364)

# Version 3.10.2

**Fixes**

- Dropping a dragged node in the empty area below the last row fires `onMove`
again (issue #313). The drop logic had been moved into the per-row drop hook but
never added to the outer (bottom-of-list) drop target, so drops to the very
bottom of the tree were silently ignored. The shared handler now lives on
`tree.drop()` and is used by both drop targets. (#361)

# Version 3.10.1

**Fixes**

- `selectAll()` and `deselectAll()` no longer fire `onSelect` twice. They go through `setSelection()`, which already invokes the callback, so consumers now see a single `onSelect` per Cmd+A or clear-selection action. (#357)
- A row's background and selection highlight now span the full scrollable width instead of stopping at the viewport edge. Previously a deeply nested or long node that overflowed horizontally would clip the highlight (issue #10); `min-width: max-content` is now applied to each row. (#358)

# Version 3.10.0

**Features**

- `aria-label` and `aria-labelledby` props on `Tree` are now forwarded onto the internal `role="tree"` element, giving the tree an accessible name per the W3C Treeview pattern. The element also gains `aria-multiselectable` unless `disableMultiSelection` is set (#325)

**Fixes**

- Mouse multi-selection now responds to Ctrl+Click and Ctrl+A on Windows/Linux, in addition to the existing Cmd (Meta) shortcuts on macOS (#303)

# Version 3.9.0

**Features**

- Tree nodes can now be dragged onto react-dnd drop targets outside the tree. The drag item carries the dragged node's `data`, so an external target accepting the default `"NODE"` type can read it (the tree and the target must share one backend via the `dndManager` prop). A new `dragType` prop on `Tree` (a string or `(node) => string`) lets rows advertise a custom react-dnd item type (#282, also addresses #209/#210)

# Version 3.8.0

**Features**

- `rowHeight` prop on `Tree` now accepts a function `(node) => number` in addition to a fixed number, so each row can be sized from its node. Fixed-height trees keep using react-window's `FixedSizeList`; the function form uses `VariableSizeList`. Adds a `tree.redrawList()` API method to recompute row offsets when a `rowHeight` function's output changes for reasons the tree can't observe (#341, originally #238)

# Version 3.7.0

**Features**

- `outerElementType` and `innerElementType` props on `Tree` for supplying custom react-window wrappers; `DropContainer`, `ListOuterElement`, and `ListInnerElement` are now exported so custom outers can compose the existing drop-target behavior (#339, originally #318)

# Version 3.6.1

**Fixes**

- Imperative `tree.update()` props no longer get reverted when a node is toggled (#337, originally #229)

# Version 3.6.0

**Features**

- `disableSelect` prop on `Tree` for marking nodes as unselectable, mirroring `disableEdit` and `disableDrop` (#331)

# Version 3.5.0

**Features**

- `getTreeLinePrefix` utility for rendering tree connector lines (#324)
- `dndBackend` prop on `Tree` for supplying a custom react-dnd backend (#326, originally #316)
- `selectMulti` now accepts an options argument (`{ align, focus }`) for consistency with `select` (#266)

**Fixes**

- `dndManager` prop no longer triggers unnecessary re-renders; `backend`/`options` are only passed to `DndProvider` when no custom manager is supplied (#237)

# Version 3.0.0

**Breaking Changes**

- Tree Component `disableDrop` Prop
- NodeApi `isDroppable` property

**Features**

- Disable Edit
- Disable Drop Dynamically

**Extras**

- Indent Lines in Cities Demo
- Cypress Integration Tests
- Removed ForwardRef Redeclare

## Features

**Disable Edit**

The `disableEdit` prop was added to the tree to specify nodes that cannot be edited. This also fixed a bug when pressing the keyboard shortcut "Enter" on a node that did not render a form. The tree would get stuck in the "editing" mode and could not return to the normal mode.

**Disable Drop Dynamically**

The `disableDrop` prop now accepts a function with the arguments described below. Previously you could only provide a static list of nodes that were not droppable, but now you can determine it dynamically.

## Breaking Changes

**Tree Component `disableDrop` Prop**

If you were passing a function to the `disableDrop` prop, you'll need to update it to use the following signature:

```ts
declare function disableDrop(args: {
  dragNodes: NodeApi[]; // The nodes being dragged
  parentNode: NodeApi; // The new parent of the dragNodes if dropped
  index: number; // The new child index of the dragNodes if dropped
}): boolean;
```

This lets you disallow a drop based on the items being dragged and which node you are hovering over. You might notice it matches the function signature of the onMove handler. It is still possible to pass a string or a boolean to the `disableDrop` prop to prevent drops statically.

**NodeApi `isDroppable` property**

The `.isDroppable` property has been removed from the NodeApi class. This is now determined dynamically from the tree's state. It doesn't make sense to ask an single node if it is droppable anymore.
