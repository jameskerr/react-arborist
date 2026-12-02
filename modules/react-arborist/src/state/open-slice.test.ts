import { actions, initialOpenState, reducer } from "./open-slice.js";

test("VISIBILITY_TOGGLE opens an id like toString the first time", () => {
  const state = reducer(initialOpenState(), actions.toggle("toString", false));
  expect(state.unfiltered["toString"]).toBe(true);
});

test("an id like __proto__ is kept as a key when the map is updated", () => {
  let state = reducer(initialOpenState(), actions.open("__proto__", false));
  state = reducer(state, actions.close("a", false));
  expect(Object.keys(state.unfiltered)).toEqual(["__proto__", "a"]);
  expect(Object.getPrototypeOf(state.unfiltered)).toBe(Object.prototype);
});
