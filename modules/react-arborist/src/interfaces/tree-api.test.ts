import { createStore } from "redux";
import { rootReducer } from "../state/root-reducer.js";
import { actions as dnd } from "../state/dnd-slice.js";
import { TreeProps } from "../types/tree-props.js";
import { TreeApi } from "./tree-api.js";
import { NodeApi } from "./node-api.js";

function setupApi(props: TreeProps<any>) {
  const store = createStore(rootReducer);
  return new TreeApi(store, props, { current: null }, { current: null }, "test-tree");
}

/* tree.hover() reaches the store on the next animation frame. */
function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

test("tree.canDrop()", () => {
  expect(setupApi({ disableDrop: true }).canDrop()).toBe(false);
  expect(setupApi({ disableDrop: () => false }).canDrop()).toBe(true);
  expect(setupApi({ disableDrop: false }).canDrop()).toBe(true);
});

const rowData = [{ id: "a" }, { id: "b" }, { id: "c" }];

test("a captured selectedIds Set stays stable after a later selectMulti", () => {
  const api = setupApi({ data: rowData });
  api.select("a");
  const captured = api.selectedIds;
  api.selectMulti("b");
  expect(captured.has("a")).toBe(true);
  expect(captured.has("b")).toBe(false);
  expect(api.selectedIds.has("a")).toBe(true);
  expect(api.selectedIds.has("b")).toBe(true);
});

describe("tree.drop() fires onMove (#313)", () => {
  test("reports the hovered parent and index, mapping the root id to null", () => {
    const onMove = jest.fn();
    const api = setupApi({ data: rowData, onMove });
    // The bottom drop zone hovers the root with an index past the end, just like
    // computeDrop() reports it. tree.drop() should map the root id back to null.
    api.dispatch(dnd.dragStart("a", ["a"]));
    api.dispatch(dnd.hovering(api.root.id, 3));
    api.drop();
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["a"], parentId: null, index: 3 }),
    );
  });

  test("coerces a null index (dropped onto a folder) to 0", () => {
    const onMove = jest.fn();
    const folderData = [{ id: "folder", children: [{ id: "child" }] }];
    const api = setupApi({ data: folderData, onMove });
    // Dropping onto a folder (rather than between rows) reports the folder as the
    // parent with a null index, which tree.drop() should coerce to 0.
    api.dispatch(dnd.dragStart("child", ["child"]));
    api.dispatch(dnd.hovering("folder", null));
    api.drop();
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ parentId: "folder", index: 0 }));
  });
});

describe("custom idAccessor is honored when methods receive raw data (#347)", () => {
  const uuidData = [{ uuid: "a" }, { uuid: "b" }, { uuid: "c" }];

  test("select(data) resolves the id through idAccessor", () => {
    const onSelect = jest.fn();
    const api = setupApi({ data: uuidData, idAccessor: "uuid", onSelect });
    api.select(uuidData[1]);
    expect(api.selectedIds.has("b")).toBe(true);
    expect(api.selectedNodes.map((n) => n.id)).toEqual(["b"]);
  });

  test("focus(data) resolves the id through idAccessor", () => {
    const api = setupApi({ data: uuidData, idAccessor: "uuid" });
    api.focus(uuidData[2]);
    expect(api.focusedNode?.id).toBe("c");
  });

  test("delete(data) passes the accessor-derived id to onDelete", () => {
    const onDelete = jest.fn();
    const api = setupApi({ data: uuidData, idAccessor: "uuid", onDelete });
    api.delete(uuidData[0]);
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["a"] }));
  });

  test("create() focuses the new node by its accessor-derived id", async () => {
    // create() passes the raw row data returned by onCreate straight to
    // focus/edit/select; before the fix these read `.id` and lost the node.
    const onCreate = () => ({ uuid: "new" });
    const api = setupApi({ data: uuidData, idAccessor: "uuid", onCreate });
    await api.create();
    expect(api.state.nodes.focus.id).toBe("new");
  });

  test("a function idAccessor is honored too", () => {
    const fnData = [{ meta: { key: "x" } }, { meta: { key: "y" } }];
    const api = setupApi({
      data: fnData,
      idAccessor: (d: any) => d.meta.key,
    });
    api.select(fnData[1]);
    expect(api.selectedIds.has("y")).toBe(true);
  });

  test("selectContiguous resolves nodes to accessor-derived ids", () => {
    // selectContiguous feeds NodeApi lists to the selection slice, which stores
    // ids. Those must be the accessor-derived ids, not `undefined` from a missing
    // `.id` — guards the string-only selection slice against a custom accessor.
    const api = setupApi({
      data: [{ uuid: "a" }, { uuid: "b" }, { uuid: "c" }, { uuid: "d" }],
      idAccessor: "uuid",
    });
    api.select("a");
    api.selectContiguous("c");
    expect([...api.selectedIds].sort()).toEqual(["a", "b", "c"]);
  });
});

describe("custom idAccessor flows through drag-and-drop onMove (#170)", () => {
  // Data keyed by `uuid` instead of `id`, with a folder to reorder into. The
  // drag hook and computeDrop only ever see `node.id`, which createRoot derives
  // via the accessor — so onMove should report uuid values, never `undefined`.
  const uuidData = [{ uuid: "folder", children: [{ uuid: "child" }] }, { uuid: "sibling" }];

  test("dropping onto a folder reports accessor-derived dragIds and parentId", () => {
    const onMove = jest.fn();
    const api = setupApi({ data: uuidData, idAccessor: "uuid", onMove });
    const [folder, sibling] = api.root.children!;
    // Sanity: node ids come from the accessor, not a missing `.id`.
    expect([folder.id, sibling.id]).toEqual(["folder", "sibling"]);

    // Drag "sibling" onto the folder, exactly as the drag hook + computeDrop do:
    // both feed `node.id` into the dnd state that tree.drop() reads back.
    api.dispatch(dnd.dragStart(sibling.id, [sibling.id]));
    api.dispatch(dnd.hovering(folder.id, null));
    api.drop();

    expect(onMove).toHaveBeenCalledTimes(1);
    const args = onMove.mock.calls[0][0];
    expect(args).toEqual(
      expect.objectContaining({ dragIds: ["sibling"], parentId: "folder", index: 0 }),
    );
    expect(args.parentNode?.id).toBe("folder");
  });

  test("reordering at the root reports accessor-derived ids with parentId null", () => {
    const onMove = jest.fn();
    const api = setupApi({ data: uuidData, idAccessor: "uuid", onMove });
    const sibling = api.root.children![1];

    // Reorder "sibling" above "folder" at the root; computeDrop reports the root
    // id, which tree.drop() maps back to null.
    api.dispatch(dnd.dragStart(sibling.id, [sibling.id]));
    api.dispatch(dnd.hovering(api.root.id, 0));
    api.drop();

    expect(onMove).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["sibling"], parentId: null, index: 0 }),
    );
  });
});

describe("tree.filteredCount reports how many nodes match the search (#112, #256)", () => {
  // apple/apricot sit under a fruit folder; banana is a sibling leaf.
  const data = [{ id: "fruit", children: [{ id: "apple" }, { id: "apricot" }] }, { id: "banana" }];
  // Matches a node by its own id only, so folders never count just because a
  // child matched — isolating "true match" from "ancestor kept for structure".
  const matchById = (node: NodeApi<any>, term: string) => node.id.includes(term);

  test("is 0 when there is no active search term", () => {
    expect(setupApi({ data }).filteredCount).toBe(0);
    // Whitespace-only terms are not a real search, matching isFiltered.
    expect(setupApi({ data, searchTerm: "   " }).filteredCount).toBe(0);
  });

  test("counts only matching nodes, not the ancestors kept for structure", () => {
    // "apple" and "apricot" match "ap"; the "fruit" parent is shown to keep the
    // tree intact but is not itself a match under an id-only predicate.
    const api = setupApi({ data, searchTerm: "ap", searchMatch: matchById });
    expect(api.filteredCount).toBe(2);
  });

  test("counts matches even inside collapsed folders", () => {
    // filteredCount walks the whole tree, so open/closed state doesn't change it.
    const api = setupApi({ data, searchTerm: "apple", searchMatch: matchById });
    api.close("fruit");
    // close() only redraws; the provider rebuilds the list on open-state change,
    // so update() here is what actually re-counts against the collapsed tree.
    api.update(api.props);
    expect(api.visibleNodes.map((n) => n.id)).toEqual(["fruit"]);
    expect(api.filteredCount).toBe(1);
  });

  test("is 0 when the search term matches nothing", () => {
    expect(setupApi({ data, searchTerm: "zzz" }).filteredCount).toBe(0);
  });

  test("does not count ancestors under the default matcher", () => {
    // The default matcher searches a node's own fields, skipping its children,
    // so "fruit" is shown to keep the tree intact but doesn't inflate the count.
    const api = setupApi({ data, searchTerm: "ap" });
    expect(api.visibleNodes.map((n) => n.id)).toEqual(["fruit", "apple", "apricot"]);
    expect(api.filteredCount).toBe(2);
  });

  test("the default matcher ignores keys nested in the children data", () => {
    // Stringifying children leaked their keys, so every folder matched "id".
    expect(setupApi({ data, searchTerm: "id" }).filteredCount).toBe(0);
  });
});

test("rowHeight defaults to 24", () => {
  const api = setupApi({});
  expect(api.rowHeight).toBe(24);
  expect(api.rowHeightAt(0)).toBe(24);
});

test("fixed numeric rowHeight", () => {
  const api = setupApi({ data: rowData, rowHeight: 30 });
  expect(api.rowHeight).toBe(30);
  expect(api.rowHeightAt(0)).toBe(30);
  expect(api.rowTopPosition(0)).toBe(0);
  expect(api.rowTopPosition(2)).toBe(60);
  expect(api.rowTopPosition(3)).toBe(90); // total list height
});

test("variable rowHeight function", () => {
  const heights: Record<string, number> = { a: 10, b: 20, c: 40 };
  const api = setupApi({
    data: rowData,
    rowHeight: (node) => heights[node.id],
  });
  // The back-compat getter falls back to the default for variable heights.
  expect(api.rowHeight).toBe(24);
  expect(api.rowHeightAt(0)).toBe(10);
  expect(api.rowHeightAt(1)).toBe(20);
  expect(api.rowTopPosition(0)).toBe(0);
  expect(api.rowTopPosition(1)).toBe(10);
  expect(api.rowTopPosition(2)).toBe(30);
  expect(api.rowTopPosition(3)).toBe(70); // total list height
  // Out-of-range index falls back to the default height, never an invalid 0.
  expect(api.rowHeightAt(99)).toBe(24);
});

describe("onSelect fires exactly once per selection method (#332)", () => {
  function setupWithSpy() {
    const onSelect = jest.fn();
    const api = setupApi({ data: rowData, onSelect });
    return { api, onSelect };
  }

  test("setSelection", () => {
    const { api, onSelect } = setupWithSpy();
    api.setSelection({ ids: ["a"], anchor: "a", mostRecent: "a" });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("select", () => {
    const { api, onSelect } = setupWithSpy();
    api.select("a");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("selectMulti", () => {
    const { api, onSelect } = setupWithSpy();
    api.selectMulti("a");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("selectContiguous", () => {
    const { api, onSelect } = setupWithSpy();
    api.select("a");
    onSelect.mockClear();
    api.selectContiguous("c");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("selectAll", () => {
    const { api, onSelect } = setupWithSpy();
    api.selectAll();
    expect(api.selectedIds.size).toBe(3);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("deselectAll", () => {
    const { api, onSelect } = setupWithSpy();
    api.selectAll();
    onSelect.mockClear();
    api.deselectAll();
    expect(api.selectedIds.size).toBe(0);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("deselect", () => {
    const { api, onSelect } = setupWithSpy();
    api.selectMulti("a");
    api.selectMulti("b");
    onSelect.mockClear();
    api.deselect("a");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("scrollTo brings a deeply nested node into view horizontally (#220)", () => {
  // A folder tree where "deep" sits at level 2 (indented 2 * 24 = 48px).
  const nestedData = [{ id: "root", children: [{ id: "mid", children: [{ id: "deep" }] }] }];

  // The list itself only scrolls vertically; the horizontal scroll happens on
  // the outer list element, which we stub here.
  function setupWithListEl(el: Partial<HTMLDivElement>) {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const listEl = { current: el as HTMLDivElement };
    return new TreeApi(store, { data: nestedData }, list, listEl, "test-tree");
  }

  test("scrolls right when the node is past the right edge", async () => {
    const el = { scrollWidth: 500, clientWidth: 40, scrollLeft: 0 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    // Aligns the node's indentation start (level 2 * indent 24) to the left edge.
    expect(el.scrollLeft).toBe(48);
  });

  test("scrolls left when the node is past the left edge", async () => {
    const el = { scrollWidth: 500, clientWidth: 100, scrollLeft: 200 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    expect(el.scrollLeft).toBe(48);
  });

  test("scrolls when the node's start sits exactly on the right edge", async () => {
    // viewRight === left (48): the visible range is half-open, so the content
    // start is already clipped and must be scrolled into view.
    const el = { scrollWidth: 500, clientWidth: 48, scrollLeft: 0 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    expect(el.scrollLeft).toBe(48);
  });

  test("clamps the target to the maximum scrollable distance", async () => {
    // left (48) exceeds maxScroll (60 - 40 = 20), so scrollLeft is clamped.
    const el = { scrollWidth: 60, clientWidth: 40, scrollLeft: 0 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    expect(el.scrollLeft).toBe(20);
  });

  test("leaves scroll untouched when the node is already in view", async () => {
    const el = { scrollWidth: 500, clientWidth: 200, scrollLeft: 0 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    expect(el.scrollLeft).toBe(0);
  });

  test("no-ops when the list does not overflow horizontally", async () => {
    const el = { scrollWidth: 100, clientWidth: 100, scrollLeft: 0 };
    const api = setupWithListEl(el);
    await api.scrollTo("deep");
    expect(el.scrollLeft).toBe(0);
  });
});

describe("scrollTo stops waiting for an id that never appears (#403)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("gives up without scrolling and leaves no timer running", async () => {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const api = new TreeApi(store, { data: rowData }, list, { current: null }, "test-tree");
    const done = api.scrollTo("missing");
    jest.runAllTimers();
    await done;
    expect(jest.getTimerCount()).toBe(0);
    expect(list.current.scrollTo).not.toHaveBeenCalled();
  });
});

describe("scrollTo returns a promise even without an id", () => {
  test.each([null, ""])("%p", async (id) => {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const api = new TreeApi(store, { data: rowData }, list, { current: null }, "test-tree");
    await expect(api.scrollTo(id)).resolves.toBeUndefined();
    expect(list.current.scrollTo).not.toHaveBeenCalled();
  });
});

describe("scrollTo surfaces errors thrown while scrolling", () => {
  function setup() {
    const store = createStore(rootReducer);
    const scrollTo = jest.fn(() => {
      throw new Error("scroll failed");
    });
    const list = { current: { scrollTo } as any };
    return {
      api: new TreeApi(store, { data: rowData }, list, { current: null }, "test-tree"),
      scrollTo,
    };
  }

  test("rejects with the error from scrolling the list", async () => {
    const { api } = setup();
    await expect(api.scrollTo("b")).rejects.toThrow("scroll failed");
  });

  test.each(["focus", "select", "selectMulti", "selectContiguous", "edit"] as const)(
    "%s does not turn it into an unhandled rejection",
    async (method) => {
      const { api, scrollTo } = setup();
      api[method]("b");
      // Node rethrows an unhandled rejection once the task ends, which fails this test.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(scrollTo).toHaveBeenCalled();
    },
  );
});

describe("a newer scrollTo replaces an older one that is still waiting", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("the older call does not scroll when its row appears later", async () => {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const api = new TreeApi(store, { data: rowData }, list, { current: null }, "test-tree");
    const rowFor = jest.spyOn(api.layout, "scrollOffsetForRow");
    const older = api.scrollTo("late");
    await api.scrollTo("b");
    api.update({ data: [...rowData, { id: "late" }] });
    jest.runAllTimers();
    await older;
    expect(jest.getTimerCount()).toBe(0);
    expect(list.current.scrollTo).toHaveBeenCalledTimes(1);
    expect(rowFor.mock.calls.map(([index, align]) => [index, align])).toEqual([[1, "smart"]]);
  });

  test("a scroll started by select() does not replace it", async () => {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const api = new TreeApi(store, { data: rowData }, list, { current: null }, "test-tree");
    const rowFor = jest.spyOn(api.layout, "scrollOffsetForRow");
    const pending = api.scrollTo("late");
    // What the controlled `selection` effect in provider.tsx does.
    api.select("b", { focus: false });
    api.update({ data: [...rowData, { id: "late" }] });
    jest.runAllTimers();
    await pending;
    expect(jest.getTimerCount()).toBe(0);
    expect(list.current.scrollTo).toHaveBeenCalledTimes(2);
    expect(rowFor.mock.calls.map(([index, align]) => [index, align])).toEqual([
      [1, "smart"],
      [3, "smart"],
    ]);
  });
});

describe("scrollToOffset / scrollOffset set and read the vertical position (#194)", () => {
  const data = [{ id: "a" }, { id: "b" }, { id: "c" }];

  function setup(el?: Partial<HTMLDivElement>) {
    const store = createStore(rootReducer);
    const list = { current: { scrollTo: jest.fn() } as any };
    const listEl = { current: (el ?? null) as HTMLDivElement | null };
    return { api: new TreeApi(store, { data }, list, listEl, "test-tree"), list, listEl };
  }

  test("scrollToOffset forwards the offset to the underlying list", () => {
    const { api, list } = setup();
    api.scrollToOffset(120);
    expect(list.current.scrollTo).toHaveBeenCalledWith(120);
  });

  test("scrollToOffset clamps negative offsets to the top", () => {
    const { api, list } = setup();
    api.scrollToOffset(-50);
    expect(list.current.scrollTo).toHaveBeenCalledWith(0);
  });

  test("scrollToOffset coerces non-finite offsets to the top", () => {
    const { api, list } = setup();
    api.scrollToOffset(NaN);
    api.scrollToOffset(Infinity);
    expect(list.current.scrollTo).toHaveBeenNthCalledWith(1, 0);
    expect(list.current.scrollTo).toHaveBeenNthCalledWith(2, 0);
  });

  test("scrollOffset reads the list element's scrollTop", () => {
    const { api } = setup({ scrollTop: 80 });
    expect(api.scrollOffset).toBe(80);
  });

  test("scrollOffset is 0 before the list element mounts", () => {
    const { api } = setup();
    expect(api.scrollOffset).toBe(0);
  });
});

describe("tree.hover() keeps the destination consistent with canDrop (#247)", () => {
  // box(0) > slider(1), folder2(0) > child2(1)
  const data = [
    { id: "box", children: [{ id: "slider" }] },
    { id: "folder2", children: [{ id: "child2" }] },
  ];

  test("a droppable line hover records the destination and shows the cursor", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("slider", ["slider"]));
    // Drop slider as a sibling at the root — a valid line drop.
    api.hover({ parentId: null, index: 2 }, { type: "line", index: 2, level: 0 });
    await nextFrame();
    expect(api.canDrop()).toBe(true);
    expect(api.state.dnd.destinationIndex).toBe(2);
    expect(api.state.dnd.cursor).toEqual({ type: "line", index: 2, level: 0 });
  });

  test("a droppable folder hover highlights it via willReceiveDrop", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("slider", ["slider"]));
    // Drop slider INTO folder2 (index null → highlight).
    api.hover({ parentId: "folder2", index: null }, { type: "highlight", id: "folder2" });
    await nextFrame();
    expect(api.canDrop()).toBe(true);
    expect(api.willReceiveDrop("folder2")).toBe(true);
    expect(api.dragDestinationParent?.id).toBe("folder2");
    expect(api.state.dnd.cursor).toEqual({ type: "highlight", id: "folder2" });
  });

  test("a can't-drop hover records no destination and hides the cursor", async () => {
    const api = setupApi({ data });
    // A folder can't be dropped into its own subtree.
    api.dispatch(dnd.dragStart("box", ["box"]));
    api.hover({ parentId: "box", index: null }, { type: "highlight", id: "box" });
    await nextFrame();

    expect(api.canDrop()).toBe(false);
    // The consumer-facing destination and cursor all agree: "no drop here".
    expect(api.willReceiveDrop("box")).toBe(false);
    expect(api.dragDestinationParent).toBe(null);
    expect(api.state.dnd.destinationParentId).toBe(null);
    expect(api.state.dnd.cursor).toEqual({ type: "none" });
    // But the drop guard still sees the real target, so a release is rejected
    // rather than falling back to a root drop.
    expect(api.state.dnd.parentId).toBe("box");
  });

  test("moving from a droppable to a can't-drop hover clears the stale destination", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("box", ["box"]));
    // Valid: drop box INTO folder2.
    api.hover({ parentId: "folder2", index: null }, { type: "highlight", id: "folder2" });
    await nextFrame();
    expect(api.willReceiveDrop("folder2")).toBe(true);
    // Then slide into box's own subtree, where the drop is invalid.
    api.hover({ parentId: "box", index: null }, { type: "highlight", id: "box" });
    await nextFrame();
    expect(api.willReceiveDrop("folder2")).toBe(false);
    expect(api.dragDestinationParent).toBe(null);
  });
});

describe("tree.hover() reaches the store once per animation frame", () => {
  const data = [{ id: "box", children: [{ id: "slider" }] }, { id: "folder2" }];

  test("only the last hover of a frame is applied", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("slider", ["slider"]));
    const dispatch = jest.spyOn(api, "dispatch");

    api.hover({ parentId: "box", index: 1 }, { type: "line", index: 1, level: 1 });
    api.hover({ parentId: "folder2", index: 0 }, { type: "highlight", id: "folder2" });
    expect(dispatch).not.toHaveBeenCalled();

    await nextFrame();
    // The first hover is dropped entirely; only the second one reaches the store.
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      {
        type: "DND_SET_HOVER",
        parentId: "folder2",
        index: 0,
        destinationParentId: "folder2",
        destinationIndex: 0,
        cursor: { type: "highlight", id: "folder2" },
      },
    ]);
    expect(api.state.dnd.cursor).toEqual({ type: "highlight", id: "folder2" });
  });

  test("the drop guards see the last hover, not the last painted frame", () => {
    const onMove = jest.fn();
    const api = setupApi({ data, onMove });
    api.dispatch(dnd.dragStart("box", ["box"]));
    const dispatch = jest.spyOn(api, "dispatch");
    // Hovering box's own subtree can't be dropped on...
    api.hover({ parentId: "box", index: null }, { type: "highlight", id: "box" });
    // ...but the pointer reaches a valid spot before the frame lands.
    api.hover({ parentId: "folder2", index: 0 }, { type: "highlight", id: "folder2" });
    // Neither hover has been applied yet, so a release now is judged by the
    // pointer's current spot rather than the state of the last painted frame.
    expect(dispatch).not.toHaveBeenCalled();
    expect(api.canDrop()).toBe(true);
    api.drop();
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ parentId: "folder2", index: 0 }));
  });

  test("the drop applies the pending hover before onMove runs", () => {
    const seen: unknown[] = [];
    const api = setupApi({
      data,
      onMove: () => {
        seen.push({
          destination: api.dragDestinationParent?.id ?? null,
          willReceiveDrop: api.willReceiveDrop("folder2"),
          cursor: api.state.dnd.cursor,
        });
      },
    });
    api.dispatch(dnd.dragStart("slider", ["slider"]));
    api.hover({ parentId: "folder2", index: null }, { type: "highlight", id: "folder2" });
    // No frame has passed, so the store is still empty when the release comes in.
    api.drop();
    expect(seen).toEqual([
      {
        destination: "folder2",
        willReceiveDrop: true,
        cursor: { type: "highlight", id: "folder2" },
      },
    ]);
  });

  test("a tree receiving a drag from another tree shows and drops on the hover", async () => {
    const onMove = jest.fn();
    // No dragStart: the drag began in a different tree, so this store never saw it.
    const api = setupApi({ data, onMove });
    api.hover({ parentId: "folder2", index: null }, { type: "highlight", id: "folder2" });
    await nextFrame();
    expect(api.willReceiveDrop("folder2")).toBe(true);
    expect(api.state.dnd.cursor).toEqual({ type: "highlight", id: "folder2" });

    api.hover({ parentId: "box", index: 0 }, { type: "line", index: 1, level: 1 });
    api.drop();
    expect(onMove).toHaveBeenCalledWith(expect.objectContaining({ parentId: "box", index: 0 }));
  });

  test("cancelHover() discards the hover waiting for the next frame", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("box", ["box"]));
    api.hover({ parentId: "folder2", index: 0 }, { type: "highlight", id: "folder2" });
    api.cancelHover();
    await nextFrame();
    expect(api.state.dnd.cursor).toEqual({ type: "none" });
    expect(api.state.dnd.parentId).toBe(null);
  });

  test("clearHover() resets the target, destination and cursor together", async () => {
    const api = setupApi({ data });
    api.dispatch(dnd.dragStart("box", ["box"]));
    api.hover({ parentId: "folder2", index: null }, { type: "highlight", id: "folder2" });
    await nextFrame();
    expect(api.willReceiveDrop("folder2")).toBe(true);

    api.clearHover();

    expect(api.state.dnd.parentId).toBe(null);
    expect(api.state.dnd.destinationParentId).toBe(null);
    expect(api.state.dnd.destinationIndex).toBe(null);
    expect(api.state.dnd.cursor).toEqual({ type: "none" });
    expect(api.willReceiveDrop("folder2")).toBe(false);
  });
});

describe("scrolling a row into view reads the list's own scroll position (#81)", () => {
  // 50 rows of 20px in a 100px viewport.
  const many = Array.from({ length: 50 }, (_, i) => ({ id: String(i) }));

  test("keeps a visible row in place when the container leaves listEl unset", async () => {
    const store = createStore(rootReducer);
    // Scrolled to 500, showing [500, 600): row 26, at [520, 540), is fully visible.
    const list = { current: { state: { scrollOffset: 500 }, scrollTo: jest.fn() } as any };
    const api = new TreeApi(
      store,
      { data: many, height: 100, rowHeight: 20 },
      list,
      { current: null },
      "test-tree",
    );
    await api.scrollTo("26");
    expect(list.current.scrollTo).toHaveBeenCalledWith(500);
  });

  test("measures against the mounted list's height, not tree.height", async () => {
    const store = createStore(rootReducer);
    // tree.height is 500, but a custom container mounted a 200px list. Row 30
    // spans [600, 620), so from 0 it needs scrolling to 620 - 200 = 420.
    const list = {
      current: { state: { scrollOffset: 0 }, props: { height: 200 }, scrollTo: jest.fn() } as any,
    };
    const api = new TreeApi(
      store,
      { data: many, height: 500, rowHeight: 20 },
      list,
      { current: null },
      "test-tree",
    );
    await api.scrollTo("30", "auto");
    expect(list.current.scrollTo).toHaveBeenCalledWith(420);
  });
});

describe("scrolling a row into view measures what the list element shows (#81)", () => {
  // 50 rows of 20px in a list whose react-window height is 100px. Row 30 spans
  // [600, 620); scrolling to it from 0 lines its bottom up with the bottom of
  // what's visible.
  const many = Array.from({ length: 50 }, (_, i) => ({ id: String(i) }));

  function scrollWith(el: Partial<HTMLDivElement>) {
    const store = createStore(rootReducer);
    const list = {
      current: { state: { scrollOffset: 0 }, props: { height: 100 }, scrollTo: jest.fn() } as any,
    };
    const listEl = { current: { scrollLeft: 0, ...el } as HTMLDivElement };
    const api = new TreeApi(store, { data: many, height: 100, rowHeight: 20 }, list, listEl, "t");
    return api.scrollTo("30", "auto").then(() => list.current.scrollTo.mock.calls[0][0]);
  }

  test("doesn't count a bordered list's borders as scrollbar", async () => {
    // content-box with 4px borders and a 15px scrollbar: 85px of rows show.
    const el = { offsetHeight: 108, clientHeight: 85, scrollWidth: 300, clientWidth: 200 };
    expect(await scrollWith(el)).toBe(620 - 85);
  });

  test("uses what's visible when borders sit inside the list's height", async () => {
    // border-box with 4px borders and a 15px scrollbar: 77px of rows show.
    const el = { offsetHeight: 100, clientHeight: 77, scrollWidth: 300, clientWidth: 200 };
    expect(await scrollWith(el)).toBe(620 - 77);
  });

  test("ignores borders when there's no horizontal scrollbar", async () => {
    const el = { offsetHeight: 108, clientHeight: 100, scrollWidth: 200, clientWidth: 200 };
    expect(await scrollWith(el)).toBe(620 - 100);
  });
});
