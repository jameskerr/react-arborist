import React, { MutableRefObject, useCallback, useMemo, useRef } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useTreeApi } from "../context.js";
import type { NodeApi } from "../interfaces/node-api.js";
import { createNodeDraggable, createNodeDroppable } from "./dnd-protocol.js";

/* A node can start a drag only when it's draggable and not currently being
   renamed. Without the editing guard, dragging inside the rename input would
   pick the row up and move it (issue #195). */
function canDragNode<T>(node: NodeApi<T>): boolean {
  return node.isDraggable && !node.isEditing;
}

export type DragHandleRef = (element: HTMLElement | null) => void;
export type DragListeners = Record<string, (event: React.SyntheticEvent) => void>;

export type RowDndBinding = {
  rowRef: (element: HTMLElement | null) => void;
  rowElRef: MutableRefObject<HTMLElement | null>;
  dragHandle: DragHandleRef;
  dragListeners: DragListeners | undefined;
  /* Exposed only when the row can start a drag so non-draggable/editing rows
     keep plain treeitem semantics. */
  describedBy: string | undefined;
};

/** Bind a tree row's drag activation, drag preview node rect, and drop target
 * into one @dnd-kit binding. */
export function useRowDnd<T>(node: NodeApi<T>): RowDndBinding {
  const tree = useTreeApi<T>();
  const rowElRef = useRef<HTMLElement | null>(null);
  const isEnabled = canDragNode(node);
  const usesDefaultSensors = !tree.props.sensors && !tree.usesExternalDndContext;

  const {
    attributes,
    listeners,
    setNodeRef: setDragNodeRef,
    setActivatorNodeRef,
  } = useDraggable({
    ...createNodeDraggable(node),
    disabled: !isEnabled,
  });

  const { setNodeRef: setDropNodeRef } = useDroppable(createNodeDroppable(node, rowElRef));

  const rowRef = useCallback(
    (element: HTMLElement | null) => {
      rowElRef.current = element;
      setDragNodeRef(element);
      setDropNodeRef(element);
    },
    [setDragNodeRef, setDropNodeRef],
  );

  const handleElRef = useRef<HTMLElement | null>(null);
  const detachRef = useRef<(() => void) | null>(null);

  /* Attached in the ref callback rather than an effect: holding the element in
     state made every row render twice on mount. */
  const dragHandle: DragHandleRef = useCallback(
    (element: HTMLElement | null) => {
      handleElRef.current = element;
      setActivatorNodeRef(element);
      detachRef.current?.();
      detachRef.current = null;
      if (!element) return;

      /* TouchSensor turns a press and hold into a drag, so the list can still be
         scrolled by swiping across a row. Only set manipulation for the default
         sensors (e.g. PointerSensor or externalDndContext consumers manage their
         own touch-action), leave inline or stylesheet touch-action alone, and
         skip non-draggable rows. */
      const computedTouchAction =
        typeof window !== "undefined" && typeof window.getComputedStyle === "function"
          ? window.getComputedStyle(element).touchAction
          : "";
      const hasCustomTouchAction =
        Boolean(element.style.touchAction) ||
        (Boolean(computedTouchAction) && computedTouchAction !== "auto");

      if (isEnabled && usesDefaultSensors && !hasCustomTouchAction) {
        element.style.touchAction = "manipulation";
        detachRef.current = () => {
          element.style.touchAction = "";
        };
      }
    },
    [isEnabled, usesDefaultSensors, setActivatorNodeRef],
  );

  /* Route activators through React event props on the row so a child's
     synthetic event.stopPropagation() stops the drag before it reaches dnd-kit,
     while checking handleElRef so only events from inside dragHandle activate. */
  const dragListeners = useMemo<DragListeners | undefined>(() => {
    if (!listeners) return undefined;
    const wrapped: DragListeners = {};
    for (const [propName, handler] of Object.entries(listeners)) {
      wrapped[propName] = (event: React.SyntheticEvent) => {
        const handle = handleElRef.current;
        if (!handle || !handle.contains(event.target as globalThis.Node)) return;
        handler(event);
      };
    }
    return wrapped;
  }, [listeners]);

  return {
    rowRef,
    rowElRef,
    dragHandle,
    dragListeners,
    describedBy: isEnabled ? attributes["aria-describedby"] : undefined,
  };
}
