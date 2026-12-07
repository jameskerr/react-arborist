---
type: feature
---
Support coordinating multiple trees and external droppables inside a shared `@dnd-kit` `<DndContext>` via `externalDndContext`, optional `dndId`, `treeCollisionDetection`, and `treeAccessibility` (issue #396). Each external-context tree namespaces its draggable/droppable IDs per instance, filters drag events and `<DragOverlay>` previews to its own nodes, and exposes `{ id, dragIds, node, data, treeId }` on `active.data.current` for parent drop handlers (`dragIds` is the whole selection when the grabbed row is selected, otherwise `[id]`), while standalone trees keep their existing unprefixed IDs. The `TreeApi` constructor gains an optional fifth `dndId` argument, so code that constructs one directly keeps compiling.
