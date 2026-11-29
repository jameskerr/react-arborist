import { ActionTypes } from "../types/utils.js";

/* Types */
export type OpenMap = { [id: string]: boolean };
export type OpenSlice = { unfiltered: OpenMap; filtered: OpenMap };

// No prototype, so ids like "toString" and "__proto__" are ordinary keys.
const openMap = (...entries: OpenMap[]): OpenMap => Object.assign(Object.create(null), ...entries);

export const initialOpenState = (unfiltered: OpenMap = {}): OpenSlice => ({
  filtered: openMap(),
  unfiltered: openMap(unfiltered),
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

function openMapReducer(state: OpenMap = openMap(), action: ActionTypes<typeof actions>) {
  if (action.type === "VISIBILITY_OPEN") {
    return openMap(state, { [action.id]: true });
  } else if (action.type === "VISIBILITY_CLOSE") {
    return openMap(state, { [action.id]: false });
  } else if (action.type === "VISIBILITY_TOGGLE") {
    const prev = state[action.id];
    return openMap(state, { [action.id]: !prev });
  } else if (action.type === "VISIBILITY_CLEAR") {
    return openMap();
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
