import { MutableRefObject, useEffect } from "react";
import { useDroppable } from "@dnd-kit/core";
import { useTreeApi } from "../context.js";
import { ARBORIST_DROPPABLE, outerDropId } from "./dnd-ids.js";

type Listener<T> = (value: T | null) => void;
const refListeners = new WeakMap<MutableRefObject<unknown>, Set<Listener<unknown>>>();

/** Creates a MutableRefObject whose `.current` writes notify subscribers synchronously. */
export function createObservableRef<T>(initialValue: T | null = null): MutableRefObject<T | null> {
  let current = initialValue;
  const listeners = new Set<Listener<T>>();
  const ref = {} as MutableRefObject<T | null>;

  Object.defineProperty(ref, "current", {
    enumerable: true,
    configurable: true,
    get: () => current,
    set: (next: T | null) => {
      if (next === current) return;
      current = next;
      for (const listener of listeners) {
        listener(next);
      }
    },
  });

  refListeners.set(ref, listeners as Set<Listener<unknown>>);
  return ref;
}

function subscribeRef<T>(ref: MutableRefObject<T | null>, listener: Listener<T>): () => void {
  const listeners = refListeners.get(ref) as Set<Listener<T>> | undefined;
  if (!listeners) return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOuterDrop() {
  const tree = useTreeApi();
  const { setNodeRef } = useDroppable({
    id: outerDropId(tree.dndId, tree.usesExternalDndContext),
    data: {
      [ARBORIST_DROPPABLE]: true,
      treeId: tree.dndId,
      isOuterDrop: true,
    },
  });

  /* Subscribe to tree.listEl writes so default Fixed/Variable lists, late-mounted
     containers, and custom renderContainers that swap tree.listEl internally all
     keep the outer droppable registered on the live DOM node. */
  useEffect(() => {
    const ref = tree.listEl;
    setNodeRef(ref.current);
    const unsubscribe = subscribeRef(ref, setNodeRef);
    return () => {
      unsubscribe();
      setNodeRef(null);
    };
  }, [tree, setNodeRef]);
}
