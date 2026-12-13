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
/** Internal marker distinguishing react-arborist's own droppables from user
 * droppables that happen to carry fields like `treeId` in `data.current`. */
export const ARBORIST_DROPPABLE = Symbol("react-arborist-droppable");
const DND_PREFIX = "__react_arborist__:";
const NODE_MARKER = ":node:";
const OUTER_SUFFIX = ":outer";

export type DndScope = Pick<TreeApi<unknown>, "dndId" | "usesExternalDndContext">;

export type TreeNodeDraggableData<T = unknown> = {
  treeId: string;
  id: string;
  /** Every id being dragged: the whole selection when the grabbed row is
   * selected, otherwise just `id`. */
  dragIds: string[];
  node: NodeApi<T>;
  data: T;
};

export type TreeNodeDroppableData<T = unknown> = {
  [ARBORIST_DROPPABLE]: true;
  treeId: string;
  id: string;
  node: NodeApi<T>;
  data: T;
  elementRef: RefObject<HTMLElement | null>;
};

export type TreeOuterDroppableData = {
  [ARBORIST_DROPPABLE]: true;
  treeId: string;
  isOuterDrop: true;
};

export type TreeDroppableData = Partial<TreeNodeDroppableData & TreeOuterDroppableData>;

export function isArboristDroppable(
  data: TreeDroppableData | undefined,
): data is TreeDroppableData & { [ARBORIST_DROPPABLE]: true; treeId: string } {
  return Boolean(data?.[ARBORIST_DROPPABLE] && data.treeId !== undefined);
}

/* A namespaced key is `<prefix><treeId.length>:<treeId><rest>`. Writing the
   length of the tree id first makes the id unambiguous to parse: dndId values
   such as "a" and "a:node:b", or the ":r0:" React 18.2 returns from useId(),
   can never be mistaken for one another, because the tree id is cut out by
   length rather than by searching for a marker. */
function namespace(treeId: string): string {
  return `${DND_PREFIX}${treeId.length}:${treeId}`;
}

function splitNamespaced(key: string): { treeId: string; rest: string } | null {
  if (!key.startsWith(DND_PREFIX)) return null;
  const lengthEnd = key.indexOf(":", DND_PREFIX.length);
  if (lengthEnd === -1) return null;
  const lengthText = key.slice(DND_PREFIX.length, lengthEnd);
  if (!/^\d+$/.test(lengthText)) return null;
  const treeIdEnd = lengthEnd + 1 + Number(lengthText);
  if (treeIdEnd > key.length) return null;
  return { treeId: key.slice(lengthEnd + 1, treeIdEnd), rest: key.slice(treeIdEnd) };
}

export function nodeDndId(scope: DndScope, nodeId: string): string {
  return scope.usesExternalDndContext ? `${namespace(scope.dndId)}${NODE_MARKER}${nodeId}` : nodeId;
}

export function outerDropId(scope: DndScope): string {
  return scope.usesExternalDndContext ? `${namespace(scope.dndId)}${OUTER_SUFFIX}` : OUTER_DROP_ID;
}

export function parseNodeDndId(scope: DndScope, id: UniqueIdentifier): string | null {
  const key = String(id);
  if (!scope.usesExternalDndContext) return key === OUTER_DROP_ID ? null : key;
  const parts = splitNamespaced(key);
  if (!parts || parts.treeId !== scope.dndId || !parts.rest.startsWith(NODE_MARKER)) return null;
  return parts.rest.slice(NODE_MARKER.length);
}

export function isOuterDropId(scope: DndScope, id: UniqueIdentifier): boolean {
  return String(id) === outerDropId(scope);
}

function parseAnyNodeDndId(id: UniqueIdentifier): string | null {
  const parts = splitNamespaced(String(id));
  if (!parts || !parts.rest.startsWith(NODE_MARKER)) return null;
  return parts.rest.slice(NODE_MARKER.length);
}

function isAnyOuterDropId(id: UniqueIdentifier): boolean {
  const key = String(id);
  if (key === OUTER_DROP_ID) return true;
  return splitNamespaced(key)?.rest === OUTER_SUFFIX;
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
      dragIds: node.tree.dragIdsFor(node.id),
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
      [ARBORIST_DROPPABLE]: true,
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
      [ARBORIST_DROPPABLE]: true,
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
