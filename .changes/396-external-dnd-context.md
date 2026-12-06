---
type: feature
---
Support coordinating multiple trees and external droppables inside a shared `@dnd-kit` `<DndContext>` via `externalDndContext`, optional `dndId`, `treeCollisionDetection`, and `treeAccessibility` (issue #396). Each external-context tree namespaces its draggable/droppable IDs per instance, filters drag events and `<DragOverlay>` previews to its own nodes, and exposes `{ id, node, data, treeId }` on `active.data.current` for parent drop handlers, while standalone trees keep their existing unprefixed IDs.
