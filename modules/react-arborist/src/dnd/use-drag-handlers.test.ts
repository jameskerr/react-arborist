import { act, renderHook } from "@testing-library/react";
import type { DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import type { NodeApi } from "../interfaces/node-api.js";
import type { TreeApi } from "../interfaces/tree-api.js";
import { nodeDndId } from "./dnd-protocol.js";
import { useDragHandlers } from "./use-drag-handlers.js";

const externalScope = { dndId: "tree-1", usesExternalDndContext: true };
const standaloneScope = { dndId: "tree-1", usesExternalDndContext: false };

/* A single leaf row at the top of the list. The maths only reads these members,
   so a minimal stub stands in for a real NodeApi. */
function setup(external = true) {
  const scope = external ? externalScope : standaloneScope;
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
    ...scope,
    indent: 10,
    listEl: { current: null },
    visibleNodes: [node],
    get: (id: string) => (id === "a" ? node : null),
    startDrag: jest.fn(),
    endDrag: jest.fn(),
    hover: jest.fn(),
    cancelHover: jest.fn(),
    clearHover: jest.fn(),
    hideCursor: jest.fn(),
    redrawList: jest.fn(),
    canDrop: jest.fn(() => true),
    drop: jest.fn(),
    isSelected: () => false,
    dragIdsFor: (id: string) => [id],
    selectedIds: new Set<string>(),
  };

  const { result } = renderHook(() => useDragHandlers(api as unknown as TreeApi<unknown>));

  return {
    api,
    handlers: result.current,
    over: {
      id: nodeDndId(scope, "a"),
      data: { current: { treeId: "tree-1", id: "a", elementRef: { current: element } } },
    } as unknown as DragMoveEvent["over"],
  };
}

function startEvent(id = nodeDndId(externalScope, "a")): DragStartEvent {
  return { active: { id } } as unknown as DragStartEvent;
}

function moveEvent(
  over: DragMoveEvent["over"],
  delta: { x: number; y: number },
  activeId = nodeDndId(externalScope, "a"),
): DragMoveEvent {
  return {
    active: { id: activeId },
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
      active: { id: nodeDndId(externalScope, "a") },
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
  expect(api.endDrag).toHaveBeenCalledTimes(1);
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
      active: { id: nodeDndId(externalScope, "a") },
      over: null,
      activatorEvent: null,
      delta: { x: 0, y: 0 },
    } as unknown as DragEndEvent);
  });

  expect(api.drop).not.toHaveBeenCalled();
  expect(api.endDrag).toHaveBeenCalledTimes(1);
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
    id: nodeDndId(externalScope, "b"),
    data: { current: { treeId: "tree-1", id: "b", elementRef: { current: elementB } } },
  } as unknown as DragOverEvent["over"];

  act(() => {
    handlers.onDragStart(startEvent());
    /* First move into the middle of row B: onDragMove still receives stale
       over=a, then onDragOver arrives in the same tick with current over=b. */
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 30 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 30 }));
    handlers.onDragOver({
      active: { id: nodeDndId(externalScope, "a") },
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

test("ignores drag lifecycle events from another tree or external draggable", () => {
  const { api, handlers, over } = setup();
  const foreignActiveId = nodeDndId({ dndId: "tree-2", usesExternalDndContext: true }, "a");

  act(() => {
    handlers.onDragStart(startEvent(foreignActiveId));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 5 }, foreignActiveId));
    handlers.onDragOver({
      active: { id: foreignActiveId },
      over,
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: 5 },
    } as unknown as DragOverEvent);
    handlers.onDragEnd({
      active: { id: foreignActiveId },
      over,
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: 5 },
    } as unknown as DragEndEvent);
    handlers.onDragCancel({
      active: { id: "external-draggable" },
      over: null,
      activatorEvent: null,
      delta: { x: 0, y: 0 },
    } as unknown as DragEndEvent);
  });

  expect(api.startDrag).not.toHaveBeenCalled();
  expect(api.hover).not.toHaveBeenCalled();
  expect(api.clearHover).not.toHaveBeenCalled();
  expect(api.drop).not.toHaveBeenCalled();
  expect(api.endDrag).not.toHaveBeenCalled();
});

test("clears hover and skips drop when dragging over another tree or external droppable", () => {
  const { api, handlers, over } = setup();
  const externalOver = {
    id: nodeDndId({ dndId: "tree-2", usesExternalDndContext: true }, "a"),
    data: { current: { treeId: "tree-2", id: "a", elementRef: over?.data.current?.elementRef } },
  } as unknown as DragOverEvent["over"];

  act(() => {
    handlers.onDragStart(startEvent());
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 5 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 0 }));
    handlers.onDragMove(moveEvent(externalOver, { x: 0, y: 0 }));
    handlers.onDragEnd({
      active: { id: nodeDndId(externalScope, "a") },
      over: {
        id: "archive-drop-zone",
        data: { current: {} },
      },
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: 0 },
    } as unknown as DragEndEvent);
  });

  expect(api.clearHover).toHaveBeenCalled();
  expect(api.drop).not.toHaveBeenCalled();
  expect(api.endDrag).toHaveBeenCalledTimes(1);
});

test("accepts plain node IDs in standalone mode", () => {
  const { api, handlers, over } = setup(false);

  act(() => {
    handlers.onDragStart(startEvent("a"));
    document.dispatchEvent(new MouseEvent("pointermove", { clientX: 0, clientY: 5 }));
    handlers.onDragMove(moveEvent(over, { x: 0, y: 0 }, "a"));
    handlers.onDragEnd({
      active: { id: "a" },
      over,
      activatorEvent: { clientX: 0, clientY: 0 },
      delta: { x: 0, y: 0 },
    } as unknown as DragEndEvent);
  });

  expect(api.startDrag).toHaveBeenCalledWith("a");
  expect(api.drop).toHaveBeenCalledTimes(1);
  expect(api.endDrag).toHaveBeenCalledTimes(1);
});
