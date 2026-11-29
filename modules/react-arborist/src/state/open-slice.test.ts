import { actions, initialOpenState, reducer } from "./open-slice.js";

test("VISIBILITY_TOGGLE opens an id like toString the first time", () => {
  const state = reducer(initialOpenState(), actions.toggle("toString", false));
  expect(state.unfiltered["toString"]).toBe(true);
});

test("open maps have no inherited keys", () => {
  const states = [
    initialOpenState({ a: true }),
    reducer(initialOpenState(), actions.open("a", false)),
    reducer(initialOpenState(), actions.close("a", true)),
    reducer(initialOpenState({ a: true }), actions.clear(false)),
  ];
  for (const { filtered, unfiltered } of states) {
    expect(filtered["constructor"]).toBeUndefined();
    expect(unfiltered["constructor"]).toBeUndefined();
  }
});
