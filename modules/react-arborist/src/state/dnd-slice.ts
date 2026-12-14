import type { Cursor } from "../dnd/compute-drop.js";
import { ActionTypes } from "../types/utils.js";

/* Types */
export type DndState = {
  dragId: null | string;
  cursor: Cursor;
  dragIds: string[];
  parentId: null | string;
  index: number | null;
  destinationParentId: string | null;
  destinationIndex: number | null;
};

/* Actions */
export const actions = {
  cursor(cursor: Cursor) {
    return { type: "DND_CURSOR" as const, cursor };
  },
  dragStart(id: string, dragIds: string[]) {
    return { type: "DND_DRAG_START" as const, id, dragIds };
  },
  dragEnd() {
    return { type: "DND_DRAG_END" as const };
  },
  hovering(parentId: string | null, index: number | null) {
    return { type: "DND_HOVERING" as const, parentId, index };
  },
  /* The consumer-facing destination (willReceiveDrop / dragDestinationParent).
     Dispatched when the target is droppable, so it never points somewhere
     canDrop()/the cursor forbids (#247). Subscriptions read it selectively per
     row (see useDestinationUpdates). */
  setDestination(parentId: string | null, index: number | null) {
    return { type: "DND_DESTINATION" as const, parentId, index };
  },
  setHover(args: {
    parentId?: string | null;
    index?: number | null;
    destinationParentId: string | null;
    destinationIndex: number | null;
    cursor?: Cursor;
  }) {
    return { type: "DND_SET_HOVER" as const, ...args };
  },
  clearHover() {
    return { type: "DND_CLEAR_HOVER" as const };
  },
};

/* `dragover` fires many times per frame, but the resulting cursor is usually identical.
   Comparing the cursors lets the reducer keep the previous state object so that React
   can skip the (expensive) re-render of the tree. */
function isSameCursor(a: Cursor, b: Cursor): boolean {
  if (a === b) return true;
  if (a.type !== b.type) return false;
  switch (a.type) {
    case "line":
      return b.type === "line" && a.index === b.index && a.level === b.level;
    case "highlight":
      return b.type === "highlight" && a.id === b.id;
    case "none":
      return true;
    default: {
      const _exhaustive: never = a;
      return false;
    }
  }
}

export const initialDndState = (): DndState => ({
  cursor: { type: "none" },
  dragId: null,
  dragIds: [],
  parentId: null,
  index: -1,
  destinationParentId: null,
  destinationIndex: null,
});

/* Reducer */
export function reducer(
  state: DndState = initialDndState(),
  action: ActionTypes<typeof actions>,
): DndState {
  switch (action.type) {
    case "DND_CURSOR":
      return isSameCursor(state.cursor, action.cursor)
        ? state
        : { ...state, cursor: action.cursor };
    case "DND_DRAG_START":
      return { ...state, dragId: action.id, dragIds: action.dragIds };
    case "DND_DRAG_END":
      return initialDndState();
    case "DND_HOVERING":
      return state.parentId === action.parentId && state.index === action.index
        ? state
        : { ...state, parentId: action.parentId, index: action.index };
    case "DND_DESTINATION":
      return state.destinationParentId === action.parentId &&
        state.destinationIndex === action.index
        ? state
        : { ...state, destinationParentId: action.parentId, destinationIndex: action.index };
    case "DND_SET_HOVER": {
      const parentId = action.parentId !== undefined ? action.parentId : state.parentId;
      const index = action.index !== undefined ? action.index : state.index;
      const cursor = action.cursor !== undefined ? action.cursor : state.cursor;
      if (
        state.parentId === parentId &&
        state.index === index &&
        state.destinationParentId === action.destinationParentId &&
        state.destinationIndex === action.destinationIndex &&
        isSameCursor(state.cursor, cursor)
      ) {
        return state;
      }
      return {
        ...state,
        parentId,
        index,
        destinationParentId: action.destinationParentId,
        destinationIndex: action.destinationIndex,
        cursor,
      };
    }
    case "DND_CLEAR_HOVER": {
      if (
        state.parentId === null &&
        state.index === null &&
        state.destinationParentId === null &&
        state.destinationIndex === null &&
        state.cursor.type === "none"
      ) {
        return state;
      }
      return {
        ...state,
        parentId: null,
        index: null,
        destinationParentId: null,
        destinationIndex: null,
        cursor: { type: "none" },
      };
    }
    default:
      return state;
  }
}
