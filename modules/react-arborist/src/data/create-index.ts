import type { NodeApi } from "../interfaces/node-api.js";

// No prototype, so ids like "toString" and "__proto__" are ordinary keys.
export const createIndex = <T>(nodes: NodeApi<T>[]) => {
  return nodes.reduce<{ [id: string]: number }>((map, node, index) => {
    map[node.id] = index;
    return map;
  }, Object.create(null));
};
