import type { UniqueIdentifier } from "@dnd-kit/core";

export const OUTER_DROP_ID = "__REACT_ARBORIST_OUTER_DROP__";
/** Internal marker distinguishing react-arborist's own droppables from user
 * droppables that happen to carry fields like `treeId` in `data.current`. */
export const ARBORIST_DROPPABLE = Symbol("react-arborist-droppable");
const DND_PREFIX = "__react_arborist__:";
const NODE_MARKER = ":node:";
const OUTER_SUFFIX = ":outer";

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

export function nodeDndId(treeId: string, nodeId: string, external: boolean): string {
  return external ? `${namespace(treeId)}${NODE_MARKER}${nodeId}` : nodeId;
}

export function outerDropId(treeId: string, external: boolean): string {
  return external ? `${namespace(treeId)}${OUTER_SUFFIX}` : OUTER_DROP_ID;
}

export function parseNodeDndId(
  treeId: string,
  id: UniqueIdentifier,
  external: boolean,
): string | null {
  const key = String(id);
  if (!external) return key === OUTER_DROP_ID ? null : key;
  const parts = splitNamespaced(key);
  if (!parts || parts.treeId !== treeId || !parts.rest.startsWith(NODE_MARKER)) return null;
  return parts.rest.slice(NODE_MARKER.length);
}

export function isOuterDropId(treeId: string, id: UniqueIdentifier, external: boolean): boolean {
  return String(id) === outerDropId(treeId, external);
}

export function parseAnyNodeDndId(id: UniqueIdentifier): string | null {
  const parts = splitNamespaced(String(id));
  if (!parts || !parts.rest.startsWith(NODE_MARKER)) return null;
  return parts.rest.slice(NODE_MARKER.length);
}

export function isAnyOuterDropId(id: UniqueIdentifier): boolean {
  const key = String(id);
  if (key === OUTER_DROP_ID) return true;
  return splitNamespaced(key)?.rest === OUTER_SUFFIX;
}
