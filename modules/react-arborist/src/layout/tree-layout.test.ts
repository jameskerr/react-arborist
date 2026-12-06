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
