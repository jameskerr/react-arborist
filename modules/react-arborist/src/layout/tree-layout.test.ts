import type { NodeApi } from "../interfaces/node-api.js";
import { DEFAULT_HEIGHT, DEFAULT_ROW_HEIGHT, TreeLayout, TreeLayoutHost } from "./tree-layout.js";

type Datum = { id: string; size?: number };

function makeNode(id: string, size?: number): NodeApi<Datum> {
  return { id, data: { id, size } } as unknown as NodeApi<Datum>;
}

function createHost(overrides: Partial<TreeLayoutHost<Datum>> = {}): {
  host: TreeLayoutHost<Datum>;
  nodes: NodeApi<Datum>[];
  resetCalls: Array<[number, boolean | undefined]>;
  state: { usesDefaultContainer: boolean; props: TreeLayoutHost<Datum>["props"] };
} {
  const nodes = [makeNode("a", 20), makeNode("b", 40), makeNode("c", 30)];
  const resetCalls: Array<[number, boolean | undefined]> = [];
  const state = {
    usesDefaultContainer: true,
    props: overrides.props ?? {},
  };
  const host: TreeLayoutHost<Datum> = {
    get props() {
      return state.props;
    },
    get visibleNodesLength() {
      return overrides.visibleNodesLength ?? nodes.length;
    },
    nodeAt: overrides.nodeAt ?? ((index) => nodes[index] ?? null),
    resetListCache:
      overrides.resetListCache ??
      ((afterIndex, shouldForceUpdate) => {
        resetCalls.push([afterIndex, shouldForceUpdate]);
      }),
    get usesDefaultContainer() {
      return state.usesDefaultContainer;
    },
  };
  return { host, nodes, resetCalls, state };
}

describe("TreeLayout", () => {
  test("computes defaults and fixed rowHeight geometry", () => {
    const { host } = createHost();
    const layout = new TreeLayout(host);

    expect(layout.width).toBe(300);
    expect(layout.indent).toBe(24);
    expect(layout.paddingTop).toBe(0);
    expect(layout.paddingBottom).toBe(0);
    expect(layout.rowHeight).toBe(DEFAULT_ROW_HEIGHT);
    expect(layout.rowHeightAt(0)).toBe(DEFAULT_ROW_HEIGHT);
    expect(layout.rowTopPosition(2)).toBe(48);
    expect(layout.contentHeight).toBe(72);
    expect(layout.height).toBe(DEFAULT_HEIGHT);
  });

  test("resolves padding over paddingTop/paddingBottom", () => {
    const { host, state } = createHost({
      props: { rowHeight: 20, paddingTop: 6, paddingBottom: 10 },
    });
    const layout = new TreeLayout(host);
    expect(layout.paddingTop).toBe(6);
    expect(layout.paddingBottom).toBe(10);
    expect(layout.contentHeight).toBe(60 + 6 + 10);

    state.props = { rowHeight: 20, padding: 12, paddingTop: 6, paddingBottom: 10 };
    expect(layout.paddingTop).toBe(12);
    expect(layout.paddingBottom).toBe(12);
    expect(layout.contentHeight).toBe(60 + 24);
  });

  test("computes variable rowHeightAt, prefix-sum offsets, clamping, and fallback", () => {
    let scale = 1;
    const { host, resetCalls } = createHost({
      props: {
        rowHeight: (node) => (node.data.size ?? 10) * scale,
      },
    });
    const layout = new TreeLayout(host);

    expect(layout.rowHeight).toBe(DEFAULT_ROW_HEIGHT);
    expect(layout.rowHeightAt(0)).toBe(20);
    expect(layout.rowHeightAt(99)).toBe(DEFAULT_ROW_HEIGHT);
    expect(layout.rowTopPosition(-5)).toBe(0);
    expect(layout.rowTopPosition(0)).toBe(0);
    expect(layout.rowTopPosition(1)).toBe(20);
    expect(layout.rowTopPosition(2)).toBe(60);
    expect(layout.rowTopPosition(3)).toBe(90);
    expect(layout.rowTopPosition(99)).toBe(90);

    scale = 2;
    /* Cached offsets remain until dropRowSizes or redrawList invalidates them. */
    expect(layout.rowTopPosition(2)).toBe(60);

    layout.dropRowSizes();
    expect(resetCalls).toEqual([[0, false]]);
    expect(layout.rowTopPosition(2)).toBe(120);
    expect(layout.contentHeight).toBe(180);
  });

  test("setMeasuredHeight skips unchanged values and resets variable row cache on change", () => {
    const { host, resetCalls } = createHost({
      props: {
        height: "100%",
        rowHeight: (node) => node.data.size ?? 10,
      },
    });
    const layout = new TreeLayout(host);

    expect(layout.setMeasuredHeight(null)).toBe(false);
    expect(resetCalls).toEqual([]);

    expect(layout.setMeasuredHeight(240)).toBe(true);
    expect(layout.height).toBe(240);
    expect(resetCalls).toEqual([[0, false]]);

    expect(layout.setMeasuredHeight(240)).toBe(false);
    expect(resetCalls).toHaveLength(1);
  });

  test("falls back to DEFAULT_HEIGHT for unmeasurable custom container CSS heights", () => {
    const { host, state } = createHost({
      props: { height: "100%" },
    });
    state.usesDefaultContainer = false;
    const layout = new TreeLayout(host);

    expect(layout.height).toBe(DEFAULT_HEIGHT);
  });

  test("redrawList clears cache, increments redrawCount, and notifies subscribed listeners", () => {
    const { host, resetCalls } = createHost();
    const layout = new TreeLayout(host);

    const listener = jest.fn();
    const unsubscribe = layout.onRedraw(listener);

    layout.redrawList(-3);
    expect(resetCalls).toEqual([[0, undefined]]);
    expect(layout.redrawCount).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    layout.redrawList(2);
    expect(resetCalls).toEqual([
      [0, undefined],
      [2, undefined],
    ]);
    expect(layout.redrawCount).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    layout.redrawList();
    expect(layout.redrawCount).toBe(3);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("TreeLayout.scrollOffsetForRow accounts for the padding props (#81)", () => {
  /* 20 rows of 20px in a 100px viewport, drawn 30px down (paddingTop) with 10px
     below the last row: row i spans [30 + 20i, 50 + 20i), and the content is
     30 + 400 + 10 = 440px tall, so the furthest scroll is 340. */
  function paddedLayout(props: TreeLayoutHost<Datum>["props"] = {}) {
    const { host } = createHost({
      visibleNodesLength: 20,
      props: { rowHeight: 20, height: 100, paddingTop: 30, paddingBottom: 10, ...props },
    });
    return new TreeLayout(host);
  }

  test("leaves a fully visible row alone instead of scrolling by paddingTop", () => {
    // Row 1 spans [50, 70), inside the [50, 150) viewport.
    expect(paddedLayout().scrollOffsetForRow(1, "smart", 50)).toBe(50);
    expect(paddedLayout().scrollOffsetForRow(1, "auto", 50)).toBe(50);
  });

  test("scrolls down to a row the padding pushed below the viewport", () => {
    // Row 6 spans [150, 170): just below the viewport, so its bottom aligns to it.
    expect(paddedLayout().scrollOffsetForRow(6, "smart", 50)).toBe(70);
  });

  test("scrolls up to a row above the viewport", () => {
    // Row 2 spans [70, 90); the viewport starts at 100.
    expect(paddedLayout().scrollOffsetForRow(2, "auto", 100)).toBe(70);
  });

  test("shows the top padding when scrolling to the first row", () => {
    expect(paddedLayout().scrollOffsetForRow(0, "smart", 50)).toBe(0);
    expect(paddedLayout().scrollOffsetForRow(0, "start", 50)).toBe(0);
  });

  test("shows the bottom padding when scrolling to the last row", () => {
    expect(paddedLayout().scrollOffsetForRow(19, "smart", 300)).toBe(340);
    expect(paddedLayout().scrollOffsetForRow(19, "end", 0)).toBe(340);
  });

  test("start, end, and center align the row as drawn", () => {
    const layout = paddedLayout();
    // Row 10 spans [230, 250).
    expect(layout.scrollOffsetForRow(10, "start", 0)).toBe(230);
    expect(layout.scrollOffsetForRow(10, "end", 0)).toBe(150);
    expect(layout.scrollOffsetForRow(10, "center", 0)).toBe(190);
    // smart centers a row more than a viewport away.
    expect(layout.scrollOffsetForRow(10, "smart", 0)).toBe(190);
  });

  test("start never scrolls past the end of the content", () => {
    expect(paddedLayout().scrollOffsetForRow(18, "start", 0)).toBe(340);
  });

  test("leaves room for a horizontal scrollbar", () => {
    expect(paddedLayout().scrollOffsetForRow(6, "auto", 50, { scrollbarSize: 15 })).toBe(85);
  });

  test("matches react-window's offsets when there is no padding", () => {
    const layout = paddedLayout({ paddingTop: 0, paddingBottom: 0 });
    // Row 6 spans [120, 140).
    expect(layout.scrollOffsetForRow(6, "auto", 0)).toBe(40);
    expect(layout.scrollOffsetForRow(6, "start", 0)).toBe(120);
    expect(layout.scrollOffsetForRow(6, "auto", 50)).toBe(50);
  });

  test("uses variable row heights", () => {
    // Rows of 20, 40, 30px under 30px of padding: row 1 spans [50, 90).
    const { host } = createHost({
      props: { rowHeight: (node) => node.data.size!, height: 50, paddingTop: 30 },
    });
    expect(new TreeLayout(host).scrollOffsetForRow(1, "auto", 0)).toBe(40);
  });

  test("keeps the last row in view when the bottom padding is taller than the viewport", () => {
    // paddingBottom 100: the last row spans [380, 400) and the content is 500px
    // tall. Only 80px of padding fits beside the row, so it aligns at 380 and
    // stays there instead of hiding the row at 400.
    const layout = paddedLayout({ paddingTop: 0, paddingBottom: 100 });
    expect(layout.scrollOffsetForRow(19, "auto", 300)).toBe(380);
    expect(layout.scrollOffsetForRow(19, "auto", 380)).toBe(380);
    expect(layout.scrollOffsetForRow(19, "end", 0)).toBe(380);
  });

  test("keeps the first row in view when the top padding is taller than the viewport", () => {
    // paddingTop 200: row 0 spans [200, 220). 80px of padding fits above it.
    const layout = paddedLayout({ paddingTop: 200, paddingBottom: 0 });
    expect(layout.scrollOffsetForRow(0, "auto", 300)).toBe(120);
    expect(layout.scrollOffsetForRow(0, "start", 300)).toBe(120);
    expect(layout.scrollOffsetForRow(0, "auto", 0)).toBe(120);
  });

  test("splits the room between both paddings for a lone row", () => {
    // One 20px row under 60px of padding and over 60px more: 80px of room,
    // 60 above and 20 below, so the box is [0, 100).
    const { host } = createHost({
      visibleNodesLength: 1,
      props: { rowHeight: 20, height: 100, paddingTop: 60, paddingBottom: 60 },
    });
    const layout = new TreeLayout(host);
    expect(layout.scrollOffsetForRow(0, "auto", 40)).toBe(0);
    expect(layout.scrollOffsetForRow(0, "end", 40)).toBe(0);
  });

  test("center snaps to the top near the start for fixed row heights, like FixedSizeList", () => {
    const layout = paddedLayout({ paddingTop: 0, paddingBottom: 0 });
    // Row 1 spans [20, 40); centered it would be at 10, under half a viewport.
    expect(layout.scrollOffsetForRow(1, "center", 0)).toBe(0);
    expect(layout.scrollOffsetForRow(1, "smart", 300)).toBe(0);
  });

  test("center doesn't snap for variable row heights, like VariableSizeList", () => {
    // Rows of 20, 40, 30px in a 50px viewport: row 1 spans [20, 60).
    const { host } = createHost({ props: { rowHeight: (node) => node.data.size!, height: 50 } });
    expect(new TreeLayout(host).scrollOffsetForRow(1, "center", 0)).toBe(15);
  });

  test("keeps the last row clear of a horizontal scrollbar under large bottom padding", () => {
    // paddingBottom 100 and a 15px scrollbar: 65px of padding fits beside the
    // row, so the row's top at 380 is the first visible pixel, not hidden at 395.
    const layout = paddedLayout({ paddingTop: 0, paddingBottom: 100 });
    expect(layout.scrollOffsetForRow(19, "auto", 300, { scrollbarSize: 15 })).toBe(380);
  });

  describe("with a 15px horizontal scrollbar, the list scrolls 15px further", () => {
    // The visible height is 85px, so the furthest scroll is 440 - 85 = 355.
    const scrollbar = { scrollbarSize: 15 };

    test("center (via smart) reaches a last row the clamp used to stop short of", () => {
      // The last row spans [410, 430); at 340 its bottom 5px sat under the scrollbar.
      expect(paddedLayout().scrollOffsetForRow(19, "smart", 0, scrollbar)).toBe(355);
      expect(paddedLayout().scrollOffsetForRow(19, "center", 0, scrollbar)).toBe(355);
    });

    test("start can scroll to the real end of the content", () => {
      // Row 18 spans [390, 410): start would put it at the top, but the list
      // stops at 355.
      expect(paddedLayout().scrollOffsetForRow(18, "start", 0, scrollbar)).toBe(355);
    });

    test("auto and end bring the last row fully above the scrollbar", () => {
      expect(paddedLayout().scrollOffsetForRow(19, "auto", 0, scrollbar)).toBe(355);
      expect(paddedLayout().scrollOffsetForRow(19, "end", 0, scrollbar)).toBe(355);
    });

    test("the same holds without padding", () => {
      // 400px of rows: the furthest scroll is 400 - 85 = 315, and the last row
      // spans [380, 400).
      const layout = paddedLayout({ paddingTop: 0, paddingBottom: 0 });
      expect(layout.scrollOffsetForRow(19, "center", 0, scrollbar)).toBe(315);
      expect(layout.scrollOffsetForRow(19, "start", 0, scrollbar)).toBe(315);
      expect(layout.scrollOffsetForRow(19, "auto", 0, scrollbar)).toBe(315);
    });

    test("the first row is unaffected", () => {
      expect(paddedLayout().scrollOffsetForRow(0, "smart", 200, scrollbar)).toBe(0);
      expect(paddedLayout().scrollOffsetForRow(0, "start", 200, scrollbar)).toBe(0);
    });
  });

  test("measures against the list's own height when given one", () => {
    // The layout says 100px, but the mounted list is 200px: row 10 spans
    // [230, 250), visible from 50 in a 200px list ([50, 250)).
    const layout = paddedLayout();
    expect(layout.scrollOffsetForRow(10, "auto", 50, { viewport: 200 })).toBe(50);
    // From 0 it scrolls just far enough: 250 - 200.
    expect(layout.scrollOffsetForRow(10, "auto", 0, { viewport: 200 })).toBe(50);
  });

  test("leaves the offset alone in an empty tree", () => {
    const { host } = createHost({ visibleNodesLength: 0, props: { height: 100, paddingTop: 30 } });
    expect(new TreeLayout(host).scrollOffsetForRow(0, "smart", 25)).toBe(25);
  });
});
