import {
  nodeDndId,
  outerDropId,
  parseAnyNodeDndId,
  parseNodeDndId,
  isAnyOuterDropId,
  isOuterDropId,
  OUTER_DROP_ID,
} from "./dnd-ids.js";

describe("standalone ids", () => {
  test("stay plain", () => {
    expect(nodeDndId("t", "1", false)).toBe("1");
    expect(outerDropId("t", false)).toBe(OUTER_DROP_ID);
    expect(parseNodeDndId("t", "1", false)).toBe("1");
    expect(parseNodeDndId("t", OUTER_DROP_ID, false)).toBeNull();
    expect(isOuterDropId("t", OUTER_DROP_ID, false)).toBe(true);
  });
});

describe("namespaced ids", () => {
  test("round-trip node ids, including ones that look like markers", () => {
    for (const nodeId of ["1", "section:outer", "a:node:b", ""]) {
      const id = nodeDndId("t", nodeId, true);
      expect(parseNodeDndId("t", id, true)).toBe(nodeId);
      expect(parseAnyNodeDndId(id)).toBe(nodeId);
      expect(isAnyOuterDropId(id)).toBe(false);
    }
  });

  test("a node whose id ends in :outer is not an outer drop", () => {
    expect(isAnyOuterDropId(nodeDndId("t", "section:outer", true))).toBe(false);
    expect(isAnyOuterDropId(outerDropId("t", true))).toBe(true);
    expect(isOuterDropId("t", outerDropId("t", true), true)).toBe(true);
    expect(isOuterDropId("t", nodeDndId("t", "section:outer", true), true)).toBe(false);
  });

  test("a tree id that is a prefix of another never claims its drags", () => {
    const id = nodeDndId("a:node:b", "1", true);
    expect(parseNodeDndId("a", id, true)).toBeNull();
    expect(parseNodeDndId("a:node:b", id, true)).toBe("1");
    expect(parseAnyNodeDndId(id)).toBe("1");
    expect(parseNodeDndId("a:node:b", nodeDndId("a", "b:node:1", true), true)).toBeNull();
  });

  test("tree ids containing colons, like React 18.2 useId(), work", () => {
    const id = nodeDndId(":r0:", "1", true);
    expect(parseNodeDndId(":r0:", id, true)).toBe("1");
    expect(parseNodeDndId(":r1:", id, true)).toBeNull();
    expect(isAnyOuterDropId(outerDropId(":r0:", true))).toBe(true);
  });

  test("malformed keys parse to null", () => {
    for (const key of [
      "__react_arborist__:",
      "__react_arborist__:x:a:node:1",
      "__react_arborist__:99:a:node:1",
      "plain",
    ]) {
      expect(parseAnyNodeDndId(key)).toBeNull();
      expect(isAnyOuterDropId(key)).toBe(false);
    }
  });
});
