import {
  CollisionDetection,
  DroppableContainer,
  UniqueIdentifier,
  pointerWithin,
} from "@dnd-kit/core";
import type { ClientRect } from "@dnd-kit/core";
import { ARBORIST_DROPPABLE } from "../dnd/dnd-ids.js";
import type { XYCoord } from "../types/renderers.js";

type TreeDroppableData = {
  [ARBORIST_DROPPABLE]?: true;
  treeId?: string;
  isOuterDrop?: boolean;
};

function containerData(container?: DroppableContainer): TreeDroppableData | undefined {
  return container?.data.current as TreeDroppableData | undefined;
}

function isArboristDroppable(
  data: TreeDroppableData | undefined,
): data is TreeDroppableData & { [ARBORIST_DROPPABLE]: true; treeId: string } {
  return Boolean(data?.[ARBORIST_DROPPABLE] && data.treeId !== undefined);
}

function isInside(rect: ClientRect, point: XYCoord) {
  return (
    point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
  );
}

/** Collision detection for react-arborist: prefers each tree's row droppables over
 * its outer list droppable, prioritizes clipped tree droppables over overlapping
 * external droppables, and clips rows to each tree's visible list rect. Rows from
 * a tree without a registered listEl (unclipped) are ranked after external droppables
 * so hidden overscan rows cannot steal drops from external targets. Because clipped
 * tree droppables outrank external ones, an external droppable drawn inside a row
 * can never be the `over` target; place external droppables outside the trees. */
export const treeCollisionDetection: CollisionDetection = (args) => {
  const collisions = pointerWithin(args);
  if (collisions.length === 0) return [];

  const containerById = new Map<UniqueIdentifier, DroppableContainer>();
  const outerRects = new Map<string, ClientRect>();
  for (const container of args.droppableContainers) {
    containerById.set(container.id, container);
    const data = containerData(container);
    if (isArboristDroppable(data) && data.isOuterDrop) {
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
    if (!isArboristDroppable(data) || data.isOuterDrop) return true;
    const listRect = outerRects.get(data.treeId);
    if (!listRect) return true;
    return Boolean(args.pointerCoordinates && isInside(listRect, args.pointerCoordinates));
  });

  const treesWithRowCollision = new Set<string>();
  for (const c of clipped) {
    const data = containerData(containerById.get(c.id));
    if (isArboristDroppable(data) && !data.isOuterDrop) {
      treesWithRowCollision.add(data.treeId);
    }
  }

  /* Keep clipped tree droppables ahead of overlapping external droppables,
     with rows before each tree's outer fallback. Unclipped rows (when a custom
     renderContainer omits tree.listEl) rank after external droppables so hidden
     overscan rows cannot steal drops from adjacent external targets. */
  const treeRows: typeof clipped = [];
  const treeOuters: typeof clipped = [];
  const external: typeof clipped = [];
  const unclippedTreeRows: typeof clipped = [];
  for (const c of clipped) {
    const data = containerData(containerById.get(c.id));
    if (isArboristDroppable(data) && data.isOuterDrop) {
      if (!treesWithRowCollision.has(data.treeId)) treeOuters.push(c);
    } else if (isArboristDroppable(data)) {
      if (outerRects.has(data.treeId)) treeRows.push(c);
      else unclippedTreeRows.push(c);
    } else {
      external.push(c);
    }
  }

  return [...treeRows, ...treeOuters, ...external, ...unclippedTreeRows];
};
