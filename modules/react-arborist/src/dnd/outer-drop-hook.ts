import { createContext, useCallback, useContext } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useTreeApi } from "../context.js";

export const OUTER_DROP_ID = "__REACT_ARBORIST_OUTER_DROP__";

export const OuterDropRefContext = createContext<((el: HTMLDivElement | null) => void) | null>(
  null,
);

export function useOuterDropRef() {
  return useContext(OuterDropRefContext);
}

export function useOuterDrop() {
  const tree = useTreeApi();
  const { setNodeRef } = useDroppable({
    id: OUTER_DROP_ID,
    data: {
      isOuterDrop: true,
    },
  });

  /* Passed down to the list's outerRef so the droppable registers immediately
     on mount (including late-mounted custom containers and Fixed/Variable swaps)
     and clears when the list unmounts. */
  return useCallback(
    (element: HTMLDivElement | null) => {
      tree.listEl.current = element;
      setNodeRef(element);
    },
    [tree, setNodeRef],
  );
}
