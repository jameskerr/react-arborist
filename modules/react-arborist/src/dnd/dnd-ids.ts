import type { UniqueIdentifier } from "@dnd-kit/core";

function nodePrefix(treeId: string): string {
  return `__react_arborist__:${treeId}:node:`;
}

export function nodeDndId(treeId: string, nodeId: string): string {
  return `${nodePrefix(treeId)}${nodeId}`;
}

export function outerDropId(treeId: string): string {
  return `__react_arborist__:${treeId}:outer`;
}

export function parseNodeDndId(treeId: string, id: UniqueIdentifier): string | null {
  const key = String(id);
  const prefix = nodePrefix(treeId);
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

export function isOuterDropId(treeId: string, id: UniqueIdentifier): boolean {
  return String(id) === outerDropId(treeId);
}
