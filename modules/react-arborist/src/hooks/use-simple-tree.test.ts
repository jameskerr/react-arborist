import { act, renderHook } from "@testing-library/react";
import { useSimpleTree } from "./use-simple-tree.js";

/* onCreate has to write a new node's id (and a folder's children) under a key
   the accessors will read back. A function accessor can't be inverted to a key,
   so creation with one must fail fast rather than return an unusable node
   (issue #73 review follow-up). */
describe("useSimpleTree onCreate guards function accessors", () => {
  function controllerFor<T>(data: T[], options: Parameters<typeof useSimpleTree<T>>[1]) {
    const { result } = renderHook(() => useSimpleTree<T>(data, options));
    return result.current[1];
  }

  const create = { parentId: null, parentNode: null, index: 0 } as const;

  test("throws when idAccessor is a function", () => {
    const controller = controllerFor([{ uuid: "1", name: "a" }], { idAccessor: (d) => d.uuid });
    expect(() => controller.onCreate({ ...create, type: "leaf" })).toThrow(
      /idAccessor is a function/,
    );
  });

  test("throws when creating a folder with a function childrenAccessor", () => {
    const controller = controllerFor([{ id: "1", name: "a" }], {
      childrenAccessor: (d) => (d as any).kids,
    });
    expect(() => controller.onCreate({ ...create, type: "internal" })).toThrow(
      /childrenAccessor is a function/,
    );
  });

  test("a leaf can still be created when only childrenAccessor is a function", () => {
    const controller = controllerFor([{ id: "1", name: "a" }], {
      childrenAccessor: (d) => (d as any).kids,
    });
    // onCreate calls setData, so run it inside act to keep the suite warning-clean.
    expect(() => act(() => void controller.onCreate({ ...create, type: "leaf" }))).not.toThrow();
  });
});

/* A single onChange callback lets callers persist the whole tree after any
   internal mutation, without wiring up each handler themselves (#302). */
describe("useSimpleTree onChange fires on mutations with the latest data (#302)", () => {
  const initial = [
    { id: "a", name: "a" },
    { id: "b", name: "b" },
  ];

  function setup() {
    const onChange = jest.fn();
    const { result } = renderHook(() => useSimpleTree(initial, { onChange }));
    return { onChange, data: () => result.current[0], controller: () => result.current[1] };
  }

  test("does not fire on mount", () => {
    const { onChange } = setup();
    expect(onChange).not.toHaveBeenCalled();
  });

  test("fires on rename with the exact array the hook now returns", () => {
    const { onChange, data, controller } = setup();
    act(() => controller().onRename({ id: "a", name: "renamed", node: null as any }));
    expect(onChange).toHaveBeenCalledTimes(1);
    const arg = onChange.mock.calls[0][0];
    expect(arg.find((n: any) => n.id === "a")?.name).toBe("renamed");
    // onChange receives the same reference committed to state, not a fresh copy.
    expect(data()).toBe(arg);
  });

  test("fires on move with the reordered data", () => {
    const { onChange, controller } = setup();
    act(() =>
      controller().onMove({
        dragIds: ["a"],
        parentId: null,
        index: 2,
        dragNodes: [] as any,
        parentNode: null,
      }),
    );
    expect(onChange.mock.calls[0][0].map((n: any) => n.id)).toEqual(["b", "a"]);
  });

  test("fires on delete with the remaining data", () => {
    const { onChange, controller } = setup();
    act(() => controller().onDelete({ ids: ["a"], nodes: [] as any }));
    expect(onChange.mock.calls[0][0].map((n: any) => n.id)).toEqual(["b"]);
  });

  test("fires on create with the grown data", () => {
    const { onChange, controller } = setup();
    act(
      () =>
        void controller().onCreate({ parentId: null, parentNode: null, index: 0, type: "leaf" }),
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0]).toHaveLength(3);
  });
});

describe("useSimpleTree onMove keeps the dragged rows in order", () => {
  const initial = [
    { id: "a", name: "a" },
    { id: "b", name: "b" },
    { id: "c", name: "c" },
    { id: "d", name: "d" },
  ];

  function moveTo(dragIds: string[], index: number, parentId: string | null = null) {
    const { result } = renderHook(() => useSimpleTree(initial.map((n) => ({ ...n }))));
    act(() =>
      result.current[1].onMove({
        dragIds,
        parentId,
        index,
        dragNodes: [] as any,
        parentNode: null,
      }),
    );
    return result.current[0].map((n: any) => n.id);
  }

  test("moving two rows up keeps their order", () => {
    expect(moveTo(["c", "d"], 0)).toEqual(["c", "d", "a", "b"]);
  });

  test("moving two rows down keeps their order", () => {
    expect(moveTo(["a", "b"], 3)).toEqual(["c", "a", "b", "d"]);
  });

  test("moving rows from both sides of the slot keeps their order", () => {
    expect(moveTo(["a", "d"], 2)).toEqual(["b", "a", "d", "c"]);
  });

  test("rows selected out of tree order still land in tree order", () => {
    expect(moveTo(["d", "c"], 0)).toEqual(["c", "d", "a", "b"]);
    expect(moveTo(["d", "a"], 2)).toEqual(["b", "a", "d", "c"]);
  });

  test("ids that are not in the tree are skipped", () => {
    expect(moveTo(["z", "c", "a"], 0)).toEqual(["a", "c", "b", "d"]);
  });

  test("a nested row selected first still lands after an earlier top-level row", () => {
    const data = [
      { id: "a", name: "a" },
      { id: "f", name: "f", children: [{ id: "x", name: "x" }] },
      { id: "b", name: "b" },
    ];
    const { result } = renderHook(() => useSimpleTree(data));
    act(() =>
      result.current[1].onMove({
        dragIds: ["x", "a"],
        parentId: null,
        index: 3,
        dragNodes: [] as any,
        parentNode: null,
      }),
    );
    expect(result.current[0].map((n: any) => n.id)).toEqual(["f", "b", "a", "x"]);
  });

  test("moving two rows into a folder keeps their order", () => {
    const data = [
      { id: "f", name: "f", children: [{ id: "x", name: "x" }] },
      { id: "a", name: "a" },
      { id: "b", name: "b" },
    ];
    const { result } = renderHook(() => useSimpleTree(data));
    act(() =>
      result.current[1].onMove({
        dragIds: ["a", "b"],
        parentId: "f",
        index: 0,
        dragNodes: [] as any,
        parentNode: null,
      }),
    );
    expect(result.current[0].map((n: any) => n.id)).toEqual(["f"]);
    expect(result.current[0][0].children!.map((n: any) => n.id)).toEqual(["a", "b", "x"]);
  });
});
