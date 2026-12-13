import type { Active, Over } from "@dnd-kit/core";
import type { NodeApi } from "../interfaces/node-api.js";
import type { TreeApi } from "../interfaces/tree-api.js";
import {
  ARBORIST_DROPPABLE,
  createNodeDraggable,
  createNodeDroppable,
  createOuterDroppable,
  createTreeAccessibility,
  isOuterDropId,
  nodeDndId,
  OUTER_DROP_ID,
  outerDropId,
  parseNodeDndId,
  readDroppableData,
  treeAccessibility,
} from "./dnd-protocol.js";

describe("dnd-protocol", () => {
  const standalone = { dndId: "tree-1", usesExternalDndContext: false };
  const external = { dndId: "backlog", usesExternalDndContext: true };
  const otherExternal = { dndId: "sprint", usesExternalDndContext: true };

  test("keeps plain IDs in standalone mode and prefixes in external mode", () => {
    expect(nodeDndId(standalone, "row-1")).toBe("row-1");
    expect(outerDropId(standalone)).toBe(OUTER_DROP_ID);
    expect(parseNodeDndId(standalone, "row-1")).toBe("row-1");
    expect(parseNodeDndId(standalone, OUTER_DROP_ID)).toBeNull();
    expect(isOuterDropId(standalone, OUTER_DROP_ID)).toBe(true);

    const prefixedNode = nodeDndId(external, "row-1");
    const prefixedOuter = outerDropId(external);
    expect(prefixedNode).not.toBe("row-1");
    expect(prefixedOuter).not.toBe(OUTER_DROP_ID);
    expect(parseNodeDndId(external, prefixedNode)).toBe("row-1");
    expect(parseNodeDndId(external, prefixedOuter)).toBeNull();
    expect(isOuterDropId(external, prefixedOuter)).toBe(true);

    // Other tree IDs are rejected in external mode
    expect(parseNodeDndId(otherExternal, prefixedNode)).toBeNull();
    expect(isOuterDropId(otherExternal, prefixedOuter)).toBe(false);
    expect(parseNodeDndId(external, "plain-external-id")).toBeNull();
  });

  test("builds consistent typed descriptors for draggables, row droppables, and outer drops", () => {
    const fakeNode = {
      id: "n1",
      data: { id: "n1", name: "Item 1" },
      tree: {
        ...external,
        dragIdsFor: (id: string) => (id === "n1" ? ["n1", "n2"] : [id]),
      },
    } as unknown as NodeApi<{ id: string; name: string }>;
    const elRef = { current: null };

    const draggable = createNodeDraggable(fakeNode);
    expect(draggable).toEqual({
      id: nodeDndId(external, "n1"),
      data: {
        treeId: "backlog",
        id: "n1",
        dragIds: ["n1", "n2"],
        node: fakeNode,
        data: { id: "n1", name: "Item 1" },
      },
    });

    const droppable = createNodeDroppable(fakeNode, elRef);
    expect(droppable).toEqual({
      id: nodeDndId(external, "n1"),
      data: {
        [ARBORIST_DROPPABLE]: true,
        treeId: "backlog",
        id: "n1",
        node: fakeNode,
        data: { id: "n1", name: "Item 1" },
        elementRef: elRef,
      },
    });
    expect(readDroppableData({ data: { current: droppable.data } } as unknown as Over)).toBe(
      droppable.data,
    );

    const outer = createOuterDroppable(external);
    expect(outer).toEqual({
      id: outerDropId(external),
      data: {
        [ARBORIST_DROPPABLE]: true,
        treeId: "backlog",
        isOuterDrop: true,
      },
    });
  });

  test("createTreeAccessibility resolves live node data, unmounted fallbacks, and outer drops", () => {
    const mockTree = {
      ...standalone,
      get: (id: string) => (id === "u1" ? ({ data: { name: "Unmounted Node" } } as NodeApi) : null),
    } as unknown as TreeApi<unknown>;
    const standaloneAcc = createTreeAccessibility(mockTree);

    const unmountedStandalone = {
      id: "u1",
      data: { current: undefined },
    } as unknown as Active;
    expect(standaloneAcc.announcements!.onDragStart({ active: unmountedStandalone })).toBe(
      "Picked up Unmounted Node.",
    );

    const mountedExternal = {
      id: nodeDndId(external, "1"),
      data: { current: { treeId: "backlog", id: "1", data: { id: "1", name: "Audit focus" } } },
    } as unknown as Active;
    const unmountedExternal = {
      id: nodeDndId(external, "item-15"),
      data: { current: undefined },
    } as unknown as Active;
    const outerOver = {
      id: outerDropId(external),
      data: { current: createOuterDroppable(external).data },
    } as unknown as Over;
    const externalZone = {
      id: "archive",
      data: { current: {} },
    } as unknown as Over;

    const announcements = treeAccessibility.announcements!;
    expect(announcements.onDragStart({ active: mountedExternal })).toBe("Picked up Audit focus.");
    expect(announcements.onDragOver({ active: mountedExternal, over: outerOver })).toBe(
      "Audit focus moved over the end of the list.",
    );
    expect(announcements.onDragEnd({ active: mountedExternal, over: externalZone })).toBe(
      "Dropped Audit focus at archive.",
    );
    expect(announcements.onDragCancel({ active: unmountedExternal, over: null })).toBe(
      "Cancelled dragging item-15.",
    );
  });
});

describe("namespaced ids", () => {
  const scope = (dndId: string) => ({ dndId, usesExternalDndContext: true });

  test("round-trip node ids, including ones that look like markers", () => {
    for (const nodeId of ["1", "section:outer", "a:node:b", ""]) {
      const id = nodeDndId(scope("t"), nodeId);
      expect(parseNodeDndId(scope("t"), id)).toBe(nodeId);
    }
  });

  test("a node whose id ends in :outer is not an outer drop", () => {
    const node = nodeDndId(scope("t"), "section:outer");
    expect(isOuterDropId(scope("t"), node)).toBe(false);
    expect(isOuterDropId(scope("t"), outerDropId(scope("t")))).toBe(true);
    const label = treeAccessibility.announcements!.onDragStart!({
      active: { id: node, data: { current: undefined } } as unknown as Active,
    });
    expect(label).toBe("Picked up section:outer.");
  });

  test("a tree id that is a prefix of another never claims its drags", () => {
    const id = nodeDndId(scope("a:node:b"), "1");
    expect(parseNodeDndId(scope("a"), id)).toBeNull();
    expect(parseNodeDndId(scope("a:node:b"), id)).toBe("1");
    expect(parseNodeDndId(scope("a:node:b"), nodeDndId(scope("a"), "b:node:1"))).toBeNull();
  });

  test("tree ids containing colons, like React 18.2 useId(), work", () => {
    const id = nodeDndId(scope(":r0:"), "1");
    expect(parseNodeDndId(scope(":r0:"), id)).toBe("1");
    expect(parseNodeDndId(scope(":r1:"), id)).toBeNull();
    expect(isOuterDropId(scope(":r0:"), outerDropId(scope(":r0:")))).toBe(true);
  });

  test("malformed keys fall back to the raw id in announcements", () => {
    for (const key of ["__react_arborist__:", "__react_arborist__:x:a:node:1", "plain"]) {
      const text = treeAccessibility.announcements!.onDragStart!({
        active: { id: key, data: { current: undefined } } as unknown as Active,
      });
      expect(text).toBe(`Picked up ${key}.`);
    }
  });
});
