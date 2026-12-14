import { createRef } from "react";
import { act, render } from "@testing-library/react";
import { Cursor } from "../components/cursor.js";
import { Tree } from "../components/tree.js";
import { TreeApi } from "../interfaces/tree-api.js";
import { CursorProps, NodeRendererProps } from "../types/renderers.js";
import { actions as dnd } from "./dnd-slice.js";

type Datum = { id: string; name: string; children?: Datum[] };

const data: Datum[] = [
  {
    id: "a",
    name: "Alpha",
    children: [{ id: "a1", name: "Alpha 1" }],
  },
  { id: "b", name: "Beta" },
  { id: "c", name: "Gamma" },
  { id: "d", name: "Delta" },
];

describe("tree state subscriptions", () => {
  test("custom container does not re-render on selection, focus, edit, or dnd transitions", async () => {
    let containerRenders = 0;
    function CustomContainer({ tree }: { tree: TreeApi<Datum> }) {
      containerRenders += 1;
      return <div data-count={tree.visibleNodes.length} />;
    }

    const ref = createRef<TreeApi<Datum> | undefined>();
    const { rerender } = render(
      <Tree<Datum> data={data} ref={ref} openByDefault renderContainer={CustomContainer} />,
    );
    const api = ref.current!;
    const afterMount = containerRenders;

    await act(async () => {
      api.select("b");
      api.focus("c");
      void api.edit("b");
      api.reset();
      api.dispatch(dnd.dragStart("a", ["a", "b"]));
      api.dispatch(
        dnd.setHover({
          parentId: null,
          index: 1,
          destinationParentId: null,
          destinationIndex: 1,
          cursor: { type: "line", index: 1, level: 0 },
        }),
      );
      api.dispatch(dnd.dragEnd());
    });
    expect(containerRenders).toBe(afterMount);

    /* Open-state changes rebuild visibleNodes and do notify DataUpdates consumers. */
    await act(async () => {
      api.close("a");
    });
    expect(containerRenders).toBe(afterMount + 1);

    /* Tree prop changes also notify DataUpdates consumers. */
    await act(async () => {
      rerender(
        <Tree<Datum>
          data={[...data]}
          ref={ref}
          openByDefault
          indent={32}
          renderContainer={CustomContainer}
        />,
      );
    });
    expect(containerRenders).toBeGreaterThan(afterMount + 1);
  });

  test("Cursor only re-renders when dnd.cursor changes", () => {
    let cursorRenders = 0;
    function CustomCursor(_props: CursorProps) {
      cursorRenders += 1;
      return <div data-testid="cursor" />;
    }

    function Probe(_props: NodeRendererProps<Datum>) {
      return null;
    }

    const ref = createRef<TreeApi<Datum> | undefined>();
    render(
      <Tree<Datum> data={data} ref={ref} openByDefault renderCursor={CustomCursor}>
        {Probe}
      </Tree>,
    );
    const api = ref.current!;

    act(() => {
      api.dispatch(dnd.cursor({ type: "line", index: 1, level: 0 }));
    });
    expect(cursorRenders).toBe(1);

    /* Hovering and destination updates without changing cursor leave Cursor untouched. */
    act(() => {
      api.dispatch(dnd.hovering("a", 0));
      api.dispatch(dnd.setDestination("a", 0));
    });
    expect(cursorRenders).toBe(1);

    /* Identical cursor coordinates are also a no-op. */
    act(() => {
      api.dispatch(dnd.cursor({ type: "line", index: 1, level: 0 }));
    });
    expect(cursorRenders).toBe(1);

    act(() => {
      api.dispatch(dnd.cursor({ type: "line", index: 2, level: 0 }));
    });
    expect(cursorRenders).toBe(2);

    /* Standalone Cursor component stays compatible. */
    expect(Cursor).toBeDefined();
  });

  test("compound selection and hover actions emit minimal store notifications", async () => {
    const ref = createRef<TreeApi<Datum> | undefined>();
    render(<Tree<Datum> data={data} ref={ref} openByDefault />);
    const api = ref.current!;

    let notifications = 0;
    const unsubscribe = api.store.subscribe(() => {
      notifications += 1;
    });

    await act(async () => {
      api.select("a", { focus: false });
    });
    notifications = 0;

    /* selectMulti with focus:false commits selection, anchor, and mostRecent in one dispatch. */
    await act(async () => {
      api.selectMulti("c", { focus: false });
    });
    expect(notifications).toBe(1);
    expect([...api.selectedIds].sort()).toEqual(["a", "c"]);
    expect(api.state.nodes.selection.anchor).toBe("c");
    expect(api.state.nodes.selection.mostRecent).toBe("c");

    notifications = 0;
    /* selectContiguous emits one focus dispatch + one atomic selection.set dispatch. */
    await act(async () => {
      api.selectContiguous("d");
    });
    expect(notifications).toBe(2);
    expect([...api.selectedIds].sort()).toEqual(["a", "c", "d"]);
    expect(api.state.nodes.selection.mostRecent).toBe("d");

    /* dragStart / dragNode / isDragging read cleanly from dnd state without nodes.drag. */
    await act(async () => {
      api.dispatch(dnd.dragStart("b", ["b", "c"]));
    });
    expect(api.dragNode?.id).toBe("b");
    expect(api.isDragging("b")).toBe(true);
    expect(api.isDragging("c")).toBe(false);

    /* hover + RAF applies hovering, destination, and cursor in one store dispatch. */
    const rafCallbacks: FrameRequestCallback[] = [];
    const origRaf = window.requestAnimationFrame;
    const origCancel = window.cancelAnimationFrame;
    window.requestAnimationFrame = (cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    };
    window.cancelAnimationFrame = () => {};

    try {
      notifications = 0;
      api.hover({ parentId: "a", index: 1 }, { type: "line", index: 2, level: 1 });
      expect(notifications).toBe(0);

      await act(async () => {
        rafCallbacks.forEach((cb) => cb(16));
      });
      expect(notifications).toBe(1);
      expect(api.dragDestinationParent?.id).toBe("a");
      expect(api.dragDestinationIndex).toBe(1);
      expect(api.state.dnd.cursor).toEqual({ type: "line", index: 2, level: 1 });

      notifications = 0;
      await act(async () => {
        api.clearHover();
      });
      expect(notifications).toBe(1);
      expect(api.dragDestinationParent).toBeNull();
      expect(api.dragDestinationIndex).toBeNull();
      expect(api.state.dnd.cursor).toEqual({ type: "none" });
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
      unsubscribe();
    }
  });
});
