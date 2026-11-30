import {
  CollisionDetection,
  DroppableContainer,
  UniqueIdentifier,
  pointerWithin,
} from "@dnd-kit/core";
import type { ClientRect } from "@dnd-kit/core";
import type { XYCoord } from "../types/renderers.js";

type TreeDroppableData = {
  treeId?: string;
  isOuterDrop?: boolean;
};

function containerData(container?: DroppableContainer): TreeDroppableData | undefined {
  return container?.data.current as TreeDroppableData | undefined;
}

function isInside(rect: ClientRect, point: XYCoord) {
  return (
    point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
  );
}

/** Collision detection for react-arborist: prefers each tree's row droppables over
 * its outer list droppable, clips rows to that tree's visible list rect, and
 * leaves non-tree droppables in a shared DndContext untouched. */
export const treeCollisionDetection: CollisionDetection = (args) => {
  const collisions = pointerWithin(args);
  if (collisions.length === 0) return [];

  const containerById = new Map<UniqueIdentifier, DroppableContainer>();
  const outerRects = new Map<string, ClientRect>();
  for (const container of args.droppableContainers) {
    containerById.set(container.id, container);
    const data = containerData(container);
    if (data?.isOuterDrop && data.treeId !== undefined) {
      const rect = args.droppableRects.get(container.id);
      if (rect) outerRects.set(data.treeId, rect);
    }
  }

  /* dnd-kit's droppable rects are not clipped to the scroll container, so an
     overscan row or a partly visible row can stick out past the list. A
     pointer over an adjacent tree or external droppable could then pick a
     hidden row from this tree. Require the pointer to be inside that tree's
     own list container too, while leaving external droppables untouched. */
  const clipped = collisions.filter((c) => {
    const data = containerData(containerById.get(c.id));
    if (data?.treeId === undefined || data.isOuterDrop) return true;
    const listRect = outerRects.get(data.treeId);
    if (!listRect) return true;
    return Boolean(args.pointerCoordinates && isInside(listRect, args.pointerCoordinates));
  });

  const treesWithRowCollision = new Set<string>();
  for (const c of clipped) {
    const data = containerData(containerById.get(c.id));
    if (data?.treeId !== undefined && !data.isOuterDrop) {
      treesWithRowCollision.add(data.treeId);
    }
  }

  return clipped.filter((c) => {
    const data = containerData(containerById.get(c.id));
    return !(
      data?.isOuterDrop &&
      data.treeId !== undefined &&
      treesWithRowCollision.has(data.treeId)
    );
  });
};
