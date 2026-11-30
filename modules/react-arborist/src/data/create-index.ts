import type { NodeApi } from "../interfaces/node-api.js";
import { setOwn } from "../utils.js";

export const createIndex = <T>(nodes: NodeApi<T>[]) => {
  return nodes.reduce<{ [id: string]: number }>((map, node, index) => {
    setOwn(map, node.id, index);
    return map;
  }, {});
};
