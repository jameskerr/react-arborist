import { act, renderHook } from "@testing-library/react";
import type { DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import type { Store } from "redux";
import type { NodeApi } from "../interfaces/node-api.js";
import type { TreeApi } from "../interfaces/tree-api.js";
import type { Actions, RootState } from "../state/root-reducer.js";
import { useDragHandlers } from "./use-drag-handlers.js";

/* A single leaf row at the top of the list. The maths only reads these members,
   so a minimal stub stands in for a real NodeApi. */
function setup() {
  const root = { id: "root", level: 0, children: [] as NodeApi[] };
  const parent = { id: "p", level: 0, parent: root, children: [] as NodeApi[] };
  const node = {
    id: "a",
    level: 1,
    isLeaf: true,
    isInternal: false,
    parent,
    children: [],
    prev: null,
    next: null,
    rowIndex: 0,
  } as unknown as NodeApi;
  parent.children.push(node);
  root.children.push(parent as unknown as NodeApi);

  /* Half of the row: y below 10 is the top half. */
  const element = { getBoundingClientRect: () => ({ x: 0, y: 0, height: 20 }) };

  const api = {
    indent: 10,
    listEl: { current: null },
    visibleNodes: [node],
    get: (id: string) => (id === "a" ? node : null),
    hover: jest.fn(),
    cancelHover: jest.fn(),
    clearHover: jest.fn(),
    hideCursor: jest.fn(),
    redrawList: jest.fn(),
    canDrop: jest.fn(() => true),
    drop: jest.fn(),
    isSelected: () => false,
    selectedIds: new Set<string>(),
  };
  const store = { dispatch: jest.fn() };

  const { result } = renderHook(() =>
    useDragHandlers(
      api as unknown as TreeApi<unknown>,
      store as unknown as Store<RootState, Actions>,
    ),
  );

  return {
    api,
    store,
    handlers: result.current,
    over: {
      id: "a",
      data: { current: { elementRef: { current: element } } },
    } as unknown as DragMoveEvent["over"],
  };
}

function startEvent(): DragStartEvent {
  return { active: { id: "a" } } as unknown as DragStartEvent;
}

function moveEvent(over: DragMoveEvent["over"], delta: { x: number; y: number }): DragMoveEvent {
  return {
    over,
    activatorEvent: { clientX: 0, clientY: 0 },
    delta,
  } as unknown as DragMoveEvent;
}

/* dnd-kit adds the list's scroll offset to `delta`, so after a mid-drag scroll
   `activator + delta` is not where the pointer is. The drop has to use the
   pointer, or it lands one row off. */
test("measures against the pointer, not activator + delta", () => {
  const { api, handlers, over } = setup();

  /* onDragStart and the pointer event are in one act() on purpose: if the
     listeners were attached in an effect they would not exist yet, and the
     drag would fall back to activator + delta. */
  act(() => {
    handlers.onDragStart(startEvent());
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 5 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 200 }));
  });

  /* Pointer y 5 is the top half of the row, so the drop goes above it. Using
     activator + delta (y 200) would put the cursor below the row instead. */
  expect(api.hover).toHaveBeenCalledWith(
    { parentId: "p", index: 0 },
    { type: "line", index: 0, level: 0 },
  );
});

/* The click that ends a drag carries a delta that includes the distance the
   list scrolled, so reading the pointer after teardown measures the drop from
   the wrong place. Here the pointer sits on the row's bottom half while
   activator + delta points above the row; the two resolve differently. */
test("onDragEnd measures the drop from the pointer, not the scroll-adjusted delta", () => {
  const { api, handlers, over } = setup();

  act(() => {
    handlers.onDragStart(startEvent());
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 15 }));
  });
  act(() => {
    handlers.onDragEnd({
      over,
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: -10 },
    } as unknown as DragEndEvent);
  });

  expect(api.hover).toHaveBeenLastCalledWith(
    { parentId: "root", index: 1 },
    { type: "line", index: 1, level: 0 },
  );
  expect(api.drop).toHaveBeenCalled();
});

test("clears the hover when the pointer leaves every droppable", () => {
  const { api, handlers, over } = setup();

  act(() => handlers.onDragStart(startEvent()));
  act(() => {
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 5 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 0 }));
    handlers.onDragMove(moveEvent(null, { x: 0, y: 0 }));
  });

  /* clearHover() resets the target, the destination and the cursor together,
     so a folder can't stay highlighted after the pointer leaves the tree. */
  expect(api.clearHover).toHaveBeenCalled();
});

test("does not drop when the drag ends over nothing", () => {
  const { api, handlers, over } = setup();

  act(() => handlers.onDragStart(startEvent()));
  act(() => {
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 5 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 0 }));
    handlers.onDragEnd({
      over: null,
      activatorEvent: null,
      delta: { x: 0, y: 0 },
    } as unknown as DragEndEvent);
  });

  expect(api.drop).not.toHaveBeenCalled();
});

test("onDragOver updates hover when over switches to a new row", () => {
  const { api, handlers, over } = setup();
  const nodeA = api.get("a")!;
  const nodeB = {
    id: "b",
    level: 1,
    isLeaf: false,
    isInternal: true,
    parent: nodeA.parent,
    children: [],
    prev: nodeA,
    next: null,
    rowIndex: 1,
  } as unknown as NodeApi;
  (nodeA as unknown as { next: NodeApi | null }).next = nodeB;
  nodeA.parent!.children!.push(nodeB);
  api.visibleNodes.push(nodeB);
  const origGet = api.get;
  api.get = (id: string) => (id === "b" ? nodeB : origGet(id));

  const elementB = { getBoundingClientRect: () => ({ x: 0, y: 20, height: 20 }) };
  const overB = {
    id: "b",
    data: { current: { elementRef: { current: elementB } } },
  } as unknown as DragOverEvent["over"];

  act(() => {
    handlers.onDragStart(startEvent());
    /* First move into the middle of row B: onDragMove still receives stale
       over=a, then onDragOver arrives in the same tick with current over=b. */
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 30 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 30 }));
    handlers.onDragOver({
      over: overB,
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: 30 },
    } as unknown as DragOverEvent);
  });

  expect(api.hover).toHaveBeenNthCalledWith(
    1,
    { parentId: "p", index: 1 },
    { type: "line", index: 1, level: 1 },
  );
  expect(api.hover).toHaveBeenNthCalledWith(
    2,
    { parentId: "b", index: null },
    { type: "highlight", id: "b" },
  );
});
