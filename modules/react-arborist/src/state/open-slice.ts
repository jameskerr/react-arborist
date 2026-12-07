import { ActionTypes } from "../types/utils.js";
import { getOwn, setOwn } from "../utils.js";

/* Types */
export type OpenMap = { [id: string]: boolean };
export type OpenSlice = { unfiltered: OpenMap; filtered: OpenMap };

export const initialOpenState = (unfiltered: OpenMap = {}): OpenSlice => ({
  filtered: {},
  unfiltered,
});

/* Actions */
export const actions = {
  open(id: string, filtered: boolean) {
    return { type: "VISIBILITY_OPEN" as const, id, filtered };
  },
  close(id: string, filtered: boolean) {
    return { type: "VISIBILITY_CLOSE" as const, id, filtered };
  },
  toggle(id: string, filtered: boolean) {
    return { type: "VISIBILITY_TOGGLE" as const, id, filtered };
  },
  clear(filtered: boolean) {
    return { type: "VISIBILITY_CLEAR" as const, filtered };
  },
};

/* Reducer */

// A spread compiles to Object.assign, which would drop a "__proto__" key.
function withOpen(state: OpenMap, id: string, open: boolean): OpenMap {
  const next: OpenMap = {};
  for (const key of Object.keys(state)) setOwn(next, key, state[key]);
  setOwn(next, id, open);
  return next;
}

function openMapReducer(state: OpenMap = {}, action: ActionTypes<typeof actions>) {
  if (action.type === "VISIBILITY_OPEN") {
    return withOpen(state, action.id, true);
  } else if (action.type === "VISIBILITY_CLOSE") {
    return withOpen(state, action.id, false);
  } else if (action.type === "VISIBILITY_TOGGLE") {
    const prev = getOwn(state, action.id);
    return withOpen(state, action.id, !prev);
  } else if (action.type === "VISIBILITY_CLEAR") {
    return {};
  } else {
    return state;
  }
}

export function reducer(
  state: OpenSlice = initialOpenState(),
  action: ActionTypes<typeof actions>,
): OpenSlice {
  if (!action.type.startsWith("VISIBILITY")) return state;
  if (action.filtered) {
    return { ...state, filtered: openMapReducer(state.filtered, action) };
  } else {
    return { ...state, unfiltered: openMapReducer(state.unfiltered, action) };
  }
}
