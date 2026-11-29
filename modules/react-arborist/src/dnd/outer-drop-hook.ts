import { createContext, useCallback, useContext, useEffect, useRef } from "react";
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

  const callbackUsedRef = useRef(false);
  const registeredRef = useRef<HTMLElement | null>(null);

  const register = useCallback(
    (element: HTMLDivElement | null) => {
      if (element === registeredRef.current) return;
      registeredRef.current = element;
      setNodeRef(element);
    },
    [setNodeRef],
  );

  /* Passed down to DefaultContainer's List via OuterDropRefContext so the
     droppable registers immediately on mount (including late-mounted
     containers and Fixed/Variable list swaps) and clears on unmount. */
  const callbackRef = useCallback(
    (element: HTMLDivElement | null) => {
      callbackUsedRef.current = true;
      tree.listEl.current = element;
      register(element);
    },
    [tree, register],
  );

  /* Fallback for custom renderContainer implementations that attach
     tree.listEl directly instead of rendering DefaultContainer. */
  useEffect(() => {
    if (callbackUsedRef.current) return;
    register(tree.listEl.current);
  });

  return callbackRef;
}
