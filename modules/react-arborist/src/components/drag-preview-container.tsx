import { useMemo } from "react";
import { DragOverlay, useDndContext } from "@dnd-kit/core";
import { useNodesContext, useTreeApi } from "../context.js";
import { parseNodeDndId } from "../dnd/dnd-ids.js";
import { DefaultDragPreview } from "./default-drag-preview.js";

export function DragPreviewContainer() {
  const tree = useTreeApi();
  const nodes = useNodesContext();
  const { active } = useDndContext();
  const id = active ? parseNodeDndId(tree.dndId, active.id, tree.usesExternalDndContext) : null;
  const selected = nodes.drag.selectedIds;
  const dragIds = useMemo(() => (selected.length > 0 ? selected : id ? [id] : []), [selected, id]);

  const DragPreview = tree.props.renderDragPreview || DefaultDragPreview;
  /* useDndContext() returns a new collisions array on every pointer move, so
     this component re-renders continuously during a drag. Memoising the
     element keeps the preview (and a consumer's renderDragPreview) from doing
     the same. */
  const preview = useMemo(
    () => (id ? <DragPreview id={id} dragIds={dragIds} isDragging={true} /> : null),
    [DragPreview, id, dragIds],
  );

  /* Mount DragOverlay only when this tree owns the active drag so sibling
     trees or external draggables in a shared DndContext never mirror it. */
  if (!id) return null;
  return <DragOverlay dropAnimation={null}>{preview}</DragOverlay>;
}
