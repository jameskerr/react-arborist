import { RefObject } from "react";
import { useDroppable } from "@dnd-kit/core";
import type { NodeApi } from "../interfaces/node-api.js";
import { ARBORIST_DROPPABLE, nodeDndId } from "./dnd-ids.js";

export type DropResult = {
  parentId: string | null;
  index: number | null;
};

export type DropTargetRef = (element: HTMLElement | null) => void;

export function useDropHook<T>(el: RefObject<HTMLElement | null>, node: NodeApi<T>): DropTargetRef {
  const { setNodeRef } = useDroppable({
    id: nodeDndId(node.tree.dndId, node.id, node.tree.usesExternalDndContext),
    data: {
      [ARBORIST_DROPPABLE]: true,
      treeId: node.tree.dndId,
      id: node.id,
      node,
      data: node.data,
      elementRef: el,
    },
  });

  return setNodeRef;
}
