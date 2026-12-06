import type {
  Active,
  DndContextProps,
  DroppableContainer,
  Over,
  UniqueIdentifier,
} from "@dnd-kit/core";
import type { RefObject } from "react";
import type { NodeApi } from "../interfaces/node-api.js";
import type { TreeApi } from "../interfaces/tree-api.js";

export const OUTER_DROP_ID = "__REACT_ARBORIST_OUTER_DROP__";
const DND_PREFIX = "__react_arborist__:";
const NODE_MARKER = ":node:";
const OUTER_SUFFIX = ":outer";

export type DndScope = Pick<TreeApi<unknown>, "dndId" | "usesExternalDndContext">;

export type TreeNodeDraggableData<T = unknown> = {
  treeId: string;
  id: string;
  node: NodeApi<T>;
  data: T;
};

export type TreeNodeDroppableData<T = unknown> = {
  treeId: string;
  id: string;
  node: NodeApi<T>;
  data: T;
  elementRef: RefObject<HTMLElement | null>;
};

export type TreeOuterDroppableData = {
  treeId: string;
  isOuterDrop: true;
};

export type TreeDroppableData = Partial<TreeNodeDroppableData & TreeOuterDroppableData>;

function nodePrefix(treeId: string): string {
  return `${DND_PREFIX}${treeId}${NODE_MARKER}`;
}

export function nodeDndId(scope: DndScope, nodeId: string): string {
  return scope.usesExternalDndContext ? `${nodePrefix(scope.dndId)}${nodeId}` : nodeId;
}

export function outerDropId(scope: DndScope): string {
  return scope.usesExternalDndContext
    ? `${DND_PREFIX}${scope.dndId}${OUTER_SUFFIX}`
    : OUTER_DROP_ID;
}

export function parseNodeDndId(scope: DndScope, id: UniqueIdentifier): string | null {
  const key = String(id);
  if (!scope.usesExternalDndContext) return key === OUTER_DROP_ID ? null : key;
  const prefix = nodePrefix(scope.dndId);
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

export function isOuterDropId(scope: DndScope, id: UniqueIdentifier): boolean {
  return String(id) === outerDropId(scope);
}

function parseAnyNodeDndId(id: UniqueIdentifier): string | null {
  const key = String(id);
  if (!key.startsWith(DND_PREFIX)) return null;
  const markerIndex = key.indexOf(NODE_MARKER, DND_PREFIX.length);
  return markerIndex === -1 ? null : key.slice(markerIndex + NODE_MARKER.length);
}

function isAnyOuterDropId(id: UniqueIdentifier): boolean {
  const key = String(id);
  return key === OUTER_DROP_ID || (key.startsWith(DND_PREFIX) && key.endsWith(OUTER_SUFFIX));
}

/** Build the id and data payload for a draggable row. */
export function createNodeDraggable<T>(node: NodeApi<T>): {
  id: string;
  data: TreeNodeDraggableData<T>;
} {
  return {
    id: nodeDndId(node.tree, node.id),
    data: {
      treeId: node.tree.dndId,
      id: node.id,
      node,
      data: node.data,
    },
  };
}

/** Build the id and data payload for a droppable row. */
export function createNodeDroppable<T>(
  node: NodeApi<T>,
  elementRef: RefObject<HTMLElement | null>,
): {
  id: string;
  data: TreeNodeDroppableData<T>;
} {
  return {
    id: nodeDndId(node.tree, node.id),
    data: {
      treeId: node.tree.dndId,
      id: node.id,
      node,
      data: node.data,
      elementRef,
    },
  };
}

/** Build the id and data payload for a tree's outer list droppable. */
export function createOuterDroppable(scope: DndScope): {
  id: string;
  data: TreeOuterDroppableData;
} {
  return {
    id: outerDropId(scope),
    data: {
      treeId: scope.dndId,
      isOuterDrop: true,
    },
  };
}

/** Read typed tree payload metadata from a @dnd-kit droppable container or over target. */
export function readDroppableData(
  container?: DroppableContainer | Over | null,
): TreeDroppableData | undefined {
  return container?.data.current as TreeDroppableData | undefined;
}

function nameFromData(payload: unknown): string | null {
  if (payload && typeof payload === "object" && "name" in payload) {
    const name = (payload as { name?: unknown }).name;
    if (typeof name === "string" || typeof name === "number") {
      return String(name);
    }
  }
  return null;
}

function itemLabel<T>(item: Active | Over, tree?: TreeApi<T>): string {
  const current = item.data.current as TreeDroppableData | undefined;
  if (current?.isOuterDrop || isAnyOuterDropId(item.id)) return "the end of the list";

  const dataName = nameFromData(current?.data);
  if (dataName !== null) return dataName;

  if (tree) {
    const nodeId = parseNodeDndId(tree, item.id);
    const liveName = nodeId !== null ? nameFromData(tree.get(nodeId)?.data) : null;
    if (liveName !== null) return liveName;
  }

  if (typeof current?.id === "string" || typeof current?.id === "number") {
    return String(current.id);
  }

  return parseAnyNodeDndId(item.id) ?? String(item.id);
}

/** Pointer-only instructions and node-name announcements for @dnd-kit DndContext.
 * Pass a TreeApi when hosting a single tree so unmounted virtualized rows can still
 * resolve live data.name; omit it for the shared treeAccessibility preset. */
export function createTreeAccessibility<T>(
  tree?: TreeApi<T>,
): NonNullable<DndContextProps["accessibility"]> {
  const label = (item: Active | Over) => itemLabel(item, tree);
  return {
    screenReaderInstructions: {
      draggable: "To pick up a node, press the mouse button and drag it. Press Escape to cancel.",
    },
    announcements: {
      onDragStart: ({ active }) => `Picked up ${label(active)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${label(active)} moved over ${label(over)}.`
          : `${label(active)} is no longer over a row.`,
      onDragEnd: ({ active, over }) =>
        over ? `Dropped ${label(active)} at ${label(over)}.` : `Dropped ${label(active)}.`,
      onDragCancel: ({ active }) => `Cancelled dragging ${label(active)}.`,
    },
  };
}

/** Accessible pointer instructions and live announcements for a shared <DndContext>.
 * Resolves each node's data.name (falling back to node.id when unmounted) so screen
 * readers never hear internal prefixed drag IDs. */
export const treeAccessibility = createTreeAccessibility();
