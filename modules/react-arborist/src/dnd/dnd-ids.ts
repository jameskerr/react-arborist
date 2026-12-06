import type { UniqueIdentifier } from "@dnd-kit/core";

export const OUTER_DROP_ID = "__REACT_ARBORIST_OUTER_DROP__";
const DND_PREFIX = "__react_arborist__:";
const NODE_MARKER = ":node:";
const OUTER_SUFFIX = ":outer";

function nodePrefix(treeId: string): string {
  return `${DND_PREFIX}${treeId}${NODE_MARKER}`;
}

export function nodeDndId(treeId: string, nodeId: string, external: boolean): string {
  return external ? `${nodePrefix(treeId)}${nodeId}` : nodeId;
}

export function outerDropId(treeId: string, external: boolean): string {
  return external ? `${DND_PREFIX}${treeId}${OUTER_SUFFIX}` : OUTER_DROP_ID;
}

export function parseNodeDndId(
  treeId: string,
  id: UniqueIdentifier,
  external: boolean,
): string | null {
  const key = String(id);
  if (!external) return key === OUTER_DROP_ID ? null : key;
  const prefix = nodePrefix(treeId);
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

export function isOuterDropId(treeId: string, id: UniqueIdentifier, external: boolean): boolean {
  return String(id) === outerDropId(treeId, external);
}

export function parseAnyNodeDndId(id: UniqueIdentifier): string | null {
  const key = String(id);
  if (!key.startsWith(DND_PREFIX)) return null;
  const markerIndex = key.indexOf(NODE_MARKER, DND_PREFIX.length);
  return markerIndex === -1 ? null : key.slice(markerIndex + NODE_MARKER.length);
}

export function isAnyOuterDropId(id: UniqueIdentifier): boolean {
  const key = String(id);
  return key === OUTER_DROP_ID || (key.startsWith(DND_PREFIX) && key.endsWith(OUTER_SUFFIX));
}
