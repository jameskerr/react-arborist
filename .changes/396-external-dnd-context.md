---
type: feature
---
Support coordinating multiple trees and external droppables inside a shared `@dnd-kit` `<DndContext>` via the `externalDndContext` prop and exported `treeCollisionDetection` helper (issue #396). Each tree namespaces its draggable/droppable IDs per instance, filters drag events and `<DragOverlay>` previews to its own nodes, and exposes `{ id, node, data, treeId }` on `active.data.current` for parent drop handlers.
