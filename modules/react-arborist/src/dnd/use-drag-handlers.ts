import { useCallback, useEffect, useRef } from "react";
import type {
  DragCancelEvent,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";
import { getEventCoordinates } from "@dnd-kit/utilities";
import type { TreeApi } from "../interfaces/tree-api.js";
import type { NodeApi } from "../interfaces/node-api.js";
import { computeDrop } from "./compute-drop.js";
import type { Measurable } from "./compute-drop.js";
import type { XYCoord } from "../types/renderers.js";
import { isOuterDropId, parseNodeDndId, readDroppableData } from "./dnd-protocol.js";

type HoverTarget = {
  element: Measurable;
  node: NodeApi | null;
  prevNode: NodeApi | null;
  nextNode: NodeApi | null;
};

/* What the pointer is over, resolved to the element to measure against and the
   row whose edges decide the drop. Null when the target can't be measured or
   belongs to another tree / external droppable. */
function hoverTarget<T>(api: TreeApi<T>, over: DragMoveEvent["over"]): HoverTarget | null {
  if (!over) return null;

  if (isOuterDropId(api, over.id)) {
    const element = api.listEl.current;
    if (!element) return null;
    return {
      element,
      node: null,
      prevNode: api.visibleNodes[api.visibleNodes.length - 1] ?? null,
      nextNode: null,
    };
  }

  const overId = parseNodeDndId(api, over.id);
  if (overId === null) return null;
  const node = api.get(overId);
  const element = readDroppableData(over)?.elementRef?.current ?? null;
  if (!node || !element) return null;
  return { element, node, prevNode: node.prev, nextNode: node.next };
}

/* All of the dnd-kit drag lifecycle callbacks for one tree: sensor callbacks
   in, tree api state out. */
export function useDragHandlers<T>(api: TreeApi<T>) {
  /* dnd-kit's delta includes scroll adjustments, so `activator + delta` is not
     the pointer position once the list auto-scrolls mid-drag. Track the real
     pointer natively instead. */
  const pointerRef = useRef<XYCoord | null>(null);
  const detachRef = useRef<(() => void) | null>(null);

  const stopTracking = useCallback(() => {
    detachRef.current?.();
    detachRef.current = null;
    pointerRef.current = null;
  }, []);

  /* Attached in onDragStart, not an effect keyed on dragId: an effect only runs
     after the next commit, so a drag that starts and releases before then would
     still be measured against the activator's coordinates. */
  const startTracking = useCallback(() => {
    stopTracking();
    const track = (event: Event) => {
      const coords = getEventCoordinates(event);
      if (coords) pointerRef.current = coords;
    };
    document.addEventListener("pointermove", track, true);
    document.addEventListener("mousemove", track, true);
    document.addEventListener("touchmove", track, true);
    detachRef.current = () => {
      document.removeEventListener("pointermove", track, true);
      document.removeEventListener("mousemove", track, true);
      document.removeEventListener("touchmove", track, true);
    };
  }, [stopTracking]);

  useEffect(() => stopTracking, [stopTracking]);

  /* Returns false when there is no target to hover, having cleared any earlier
     one. onDragEnd drops only on a target found in the same event, so a row
     react-window unmounted under the pointer can't collect the drop. */
  const updateHover = useCallback(
    (over: DragMoveEvent["over"], mouse: XYCoord | null): boolean => {
      const target = over && mouse ? hoverTarget(api, over) : null;
      if (!target || !mouse) {
        api.clearHover();
        return false;
      }

      const { cursor, drop } = computeDrop({ ...target, offset: mouse, indent: api.indent });
      api.hover(drop, cursor);
      return true;
    },
    [api],
  );

  /* Falls back to activator + delta only until a real pointer event arrives. */
  const mouseFrom = useCallback((event: DragMoveEvent | DragOverEvent | DragEndEvent) => {
    if (pointerRef.current) return pointerRef.current;
    if (!event.activatorEvent) return null;
    const start = getEventCoordinates(event.activatorEvent);
    if (!start) return null;
    return { x: start.x + event.delta.x, y: start.y + event.delta.y };
  }, []);

  const onDragStart = useCallback(
    (event: DragStartEvent) => {
      const id = parseNodeDndId(api, event.active.id);
      if (id === null) return;
      api.startDrag(id);
      /* pointerRef stays null until a real pointer event arrives, so a flick
         with no move still measures against activator + delta. */
      startTracking();
    },
    [api, startTracking],
  );

  const onDragMove = useCallback(
    (event: DragMoveEvent) => {
      if (parseNodeDndId(api, event.active.id) === null) return;
      updateHover(event.over, mouseFrom(event));
    },
    [api, mouseFrom, updateHover],
  );

  /* dnd-kit updates `over` inside onDragOver after onDragMove runs on the
     frame a pointer crosses into a new row, so updateHover here as well to
     keep the drop cursor aligned without lagging one event behind. */
  const onDragOver = useCallback(
    (event: DragOverEvent) => {
      if (parseNodeDndId(api, event.active.id) === null) return;
      updateHover(event.over, mouseFrom(event));
    },
    [api, mouseFrom, updateHover],
  );

  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      if (parseNodeDndId(api, event.active.id) === null) return;
      /* Read the pointer before teardown: stopTracking() clears pointerRef, and
         the event's delta is scroll-adjusted, so reading it afterwards would
         measure the drop from the wrong place when the list auto-scrolled. */
      const mouse = mouseFrom(event);
      stopTracking();
      if (event.over && updateHover(event.over, mouse) && api.canDrop()) {
        api.drop();
      }
      api.endDrag();
    },
    [api, mouseFrom, stopTracking, updateHover],
  );

  const onDragCancel = useCallback(
    (event: DragCancelEvent) => {
      if (parseNodeDndId(api, event.active.id) === null) return;
      stopTracking();
      api.endDrag();
    },
    [api, stopTracking],
  );

  return { onDragStart, onDragMove, onDragOver, onDragEnd, onDragCancel };
}
