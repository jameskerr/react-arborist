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
 * its outer list droppable, prioritizes tree droppables over overlapping external
 * droppables, and clips rows to each tree's visible list rect. Because every tree
 * droppable outranks every external one, an external droppable drawn inside a row
 * can never be the `over` target; place external droppables outside the trees. */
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

  /* Keep tree droppables ahead of overlapping external droppables (such as a
     parent container panel or an adjacent drop widget), with rows before each
     tree's outer fallback, so outer droppables never steal drops inside a tree. */
  const treeRows: typeof clipped = [];
  const treeOuters: typeof clipped = [];
  const external: typeof clipped = [];
  for (const c of clipped) {
    const data = containerData(containerById.get(c.id));
    if (data?.treeId !== undefined && data.isOuterDrop) {
      if (!treesWithRowCollision.has(data.treeId)) treeOuters.push(c);
    } else if (data?.treeId !== undefined) {
      treeRows.push(c);
    } else {
      external.push(c);
    }
  }

  return [...treeRows, ...treeOuters, ...external];
};
