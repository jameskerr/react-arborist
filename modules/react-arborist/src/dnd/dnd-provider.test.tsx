/**
 * Integration tests for the @dnd-kit DndContext initialisation inside
 * TreeProvider, custom sensor wiring, collision detection, and multiple
 * sibling tree rendering.
 */

import { createRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  DndContext,
  MouseSensor,
  useDndContext,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  Activators,
  Active,
  DragEndEvent,
  Over,
  SensorInstance,
  SensorOptions,
  SensorProps,
} from "@dnd-kit/core";
import { treeCollisionDetection } from "../components/collision-detection.js";
import { DefaultContainer } from "../components/default-container.js";
import { RowContainer } from "../components/row-container.js";
import { Tree } from "../components/tree.js";
import { useTreeApi } from "../context.js";
import { TreeApi } from "../interfaces/tree-api.js";
import { DragPreviewProps, NodeRendererProps } from "../types/renderers.js";
import { ARBORIST_DROPPABLE, nodeDndId, outerDropId, treeAccessibility } from "./dnd-protocol.js";

type Datum = { id: string; name: string; children?: Datum[] };

const data: Datum[] = [
  { id: "1", name: "Root" },
  { id: "2", name: "Child A" },
];

/** Minimal node renderer so the tree has something to show. */
function Node({ node, dragHandle }: NodeRendererProps<Datum>) {
  return <div ref={dragHandle}>{node.data.name}</div>;
}

describe("DndProvider / DndContext integration", () => {
  test("renders tree nodes when using the default @dnd-kit setup", () => {
    render(
      <Tree<Datum> data={data} rowHeight={24}>
        {Node}
      </Tree>,
    );
    expect(screen.getByText("Root")).not.toBeNull();
    expect(screen.getByText("Child A")).not.toBeNull();
  });

  test("starts dragging when dragHandle moves beyond distance threshold", async () => {
    const handleMove = jest.fn();
    render(
      <Tree<Datum> data={data} rowHeight={24} onMove={handleMove}>
        {Node}
      </Tree>,
    );

    const rootEl = screen.getByText("Root");
    expect(rootEl).not.toBeNull();

    // Mouse drags activate on the MouseSensor's distance constraint.
    fireEvent.mouseDown(rootEl, { clientX: 10, clientY: 10, button: 0 });
    // Moving beyond distance threshold of 5px activates the drag
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    // Both the tree row and the active drag preview overlay render "Root"
    expect(screen.getAllByText("Root")).toHaveLength(2);

    // Release drag
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });

    // Drag ended: preview overlay unmounts, only the tree row remains
    expect(screen.getAllByText("Root")).toHaveLength(1);
  });

  test("keeps the drag alive after the source row unmounts (virtualization)", async () => {
    const many: Datum[] = Array.from({ length: 100 }, (_, i) => ({
      id: String(i),
      name: `Node ${i}`,
    }));
    const ref = createRef<TreeApi<Datum> | undefined>();
    render(
      <Tree<Datum> ref={ref} data={many} rowHeight={24} height={100} width={300}>
        {Node}
      </Tree>,
    );

    fireEvent.mouseDown(screen.getByText("Node 0"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });
    // Row plus the drag overlay.
    expect(screen.getAllByText("Node 0")).toHaveLength(2);

    // Scroll the source row out of the rendered window.
    await act(async () => {
      ref.current!.list.current!.scrollTo(2000);
    });
    expect(screen.getAllByText("Node 0")).toHaveLength(1);

    // The drag survives the unmount: it still ends cleanly.
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
    expect(screen.queryByText("Node 0")).toBeNull();
  });

  test("triggers onMove when dragging and dropping a node onto another node", async () => {
    const handleMove = jest.fn();
    const ref = createRef<TreeApi<Datum> | undefined>();
    render(
      <Tree<Datum> ref={ref} data={data} rowHeight={24} onMove={handleMove}>
        {Node}
      </Tree>,
    );

    /* Collision detection ignores rows outside the scroll container, and jsdom
       measures every element as 0x0 unless it is stubbed. */
    ref.current!.listEl.current!.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 48,
        left: 0,
        right: 300,
        width: 300,
        height: 48,
        x: 0,
        y: 0,
      }) as DOMRect;

    const childA = screen.getByText("Child A");
    const rootEl = screen.getByText("Root");

    const childRow = childA.closest("[role=treeitem]") as HTMLElement;
    const rootRow = rootEl.closest("[role=treeitem]") as HTMLElement;

    rootRow.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 300, width: 300, height: 24, x: 0, y: 0 }) as DOMRect;
    childRow.getBoundingClientRect = () =>
      ({
        top: 24,
        bottom: 48,
        left: 0,
        right: 300,
        width: 300,
        height: 24,
        x: 0,
        y: 24,
      }) as DOMRect;

    // Start drag on Child A
    fireEvent.mouseDown(childA, { clientX: 10, clientY: 30, button: 0 });
    await act(async () => {
      // Move up into Root row
      fireEvent.mouseMove(document, { clientX: 10, clientY: 12 });
    });

    // Drop onto Root
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 12 });
    });

    expect(handleMove).toHaveBeenCalledTimes(1);
    expect(handleMove).toHaveBeenCalledWith(
      expect.objectContaining({
        dragIds: ["2"],
      }),
    );
  });

  test("picks up a drag after disableDrag turns off", async () => {
    const { rerender } = render(
      <Tree<Datum> data={data} rowHeight={24} disableDrag>
        {Node}
      </Tree>,
    );

    /* The rows stay mounted across the re-render, so their ref callbacks do not
       run again. The listeners have to already be attached for this to work. */
    rerender(
      <Tree<Datum> data={data} rowHeight={24} disableDrag={false}>
        {Node}
      </Tree>,
    );

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    expect(screen.getAllByText("Root")).toHaveLength(2);

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  });

  test("a touch press and hold starts a drag", async () => {
    jest.useFakeTimers();
    try {
      render(
        <Tree<Datum> data={data} rowHeight={24}>
          {Node}
        </Tree>,
      );

      fireEvent.touchStart(screen.getByText("Root"), {
        touches: [{ clientX: 10, clientY: 10 }],
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      // The overlay renders the row a second time once the drag is active.
      expect(screen.getAllByText("Root")).toHaveLength(2);

      await act(async () => {
        fireEvent.touchEnd(document, { touches: [] });
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test("a touch swipe does not start a drag", async () => {
    jest.useFakeTimers();
    try {
      render(
        <Tree<Datum> data={data} rowHeight={24}>
          {Node}
        </Tree>,
      );

      fireEvent.touchStart(screen.getByText("Root"), {
        touches: [{ clientX: 10, clientY: 10 }],
      });
      await act(async () => {
        fireEvent.touchMove(screen.getByText("Root"), { touches: [{ clientX: 10, clientY: 80 }] });
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });

      expect(screen.getAllByText("Root")).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test("two sibling Trees render cleanly without singleton conflicts", () => {
    render(
      <>
        <Tree<Datum> data={data} rowHeight={24}>
          {Node}
        </Tree>
        <Tree<Datum> data={[{ id: "3", name: "Second Tree Node" }]} rowHeight={24}>
          {Node}
        </Tree>
      </>,
    );
    expect(screen.getByText("Root")).not.toBeNull();
    expect(screen.getByText("Child A")).not.toBeNull();
    expect(screen.getByText("Second Tree Node")).not.toBeNull();
  });

  test("Space and Enter on a nested button do not start a drag", () => {
    function RowWithButton({ node, dragHandle }: NodeRendererProps<Datum>) {
      return (
        <div ref={dragHandle}>
          <span>{node.data.name}</span>
          <button type="button">Action</button>
        </div>
      );
    }

    render(
      <Tree<Datum> data={data} rowHeight={24}>
        {RowWithButton}
      </Tree>,
    );

    /* One button per row. */
    const button = screen.getAllByText("Action")[0];
    fireEvent.keyDown(button, { key: " ", code: "Space" });
    fireEvent.keyDown(button, { key: "Enter", code: "Enter" });

    // A drag would mount the preview overlay, rendering the row text twice.
    expect(screen.getAllByText("Root")).toHaveLength(1);
  });

  test("puts dnd-kit's aria-describedby on draggable rows without overriding treeitem semantics", () => {
    const { rerender } = render(
      <Tree<Datum> data={data} rowHeight={24} disableDrag={false}>
        {Node}
      </Tree>,
    );

    const row = screen.getByText("Root").closest("[role=treeitem]")!;
    /* Without aria-describedby the screen-reader instructions are rendered but
       never referenced from the draggable, so they are never read. */
    const describedBy = row.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).not.toBeNull();

    /* The row keeps its own role and roving tabindex; dnd-kit's button role,
       tabIndex=0, aria-roledescription, and aria-disabled would override
       treeitem semantics or announce non-draggable rows as disabled. */
    expect(row.getAttribute("role")).toBe("treeitem");
    expect(row.getAttribute("tabindex")).toBe("-1");
    expect(row.hasAttribute("aria-roledescription")).toBe(false);
    expect(row.hasAttribute("aria-disabled")).toBe(false);
    expect(screen.getByText("Root").hasAttribute("role")).toBe(false);

    /* When a row can't drag, omit aria-describedby and keep aria-disabled off
       so the treeitem stays announced as an active item. */
    rerender(
      <Tree<Datum> data={data} rowHeight={24} disableDrag>
        {Node}
      </Tree>,
    );
    expect(row.hasAttribute("aria-describedby")).toBe(false);
    expect(row.hasAttribute("aria-roledescription")).toBe(false);
    expect(row.hasAttribute("aria-disabled")).toBe(false);
  });

  test("sets touch-action only on rows that can drag", () => {
    const { rerender } = render(
      <Tree<Datum> data={data} rowHeight={24} disableDrag>
        {Node}
      </Tree>,
    );
    expect(screen.getByText("Root").style.touchAction).not.toBe("manipulation");

    /* The row stays mounted across this re-render, so the ref callback has to
       run again for the gesture to work. */
    rerender(
      <Tree<Datum> data={data} rowHeight={24} disableDrag={false}>
        {Node}
      </Tree>,
    );
    expect(screen.getByText("Root").style.touchAction).toBe("manipulation");
  });

  test("leaves a consumer's own touch-action alone", () => {
    function TouchNode({ node, dragHandle }: NodeRendererProps<Datum>) {
      return (
        <div ref={dragHandle} style={{ touchAction: "none" }}>
          {node.data.name}
        </div>
      );
    }

    render(
      <Tree<Datum> data={data} rowHeight={24}>
        {TouchNode}
      </Tree>,
    );
    expect(screen.getByText("Root").style.touchAction).toBe("none");
  });

  test("binds a custom sensor's activator event", async () => {
    /* A long-press sensor might activate on contextmenu, which is outside the
       built-in pointer/mouse/touch list. The real MouseSensor's activator type
       is narrowed to onMouseDown, so this stands in as a minimal sensor. */
    class ContextMenuSensor implements SensorInstance {
      static activators: Activators<SensorOptions> = [
        { eventName: "onContextMenu", handler: () => true },
      ];
      autoScrollEnabled = false;

      constructor({ onStart, onEnd }: SensorProps<SensorOptions>) {
        onStart({ x: 0, y: 0 });
        document.addEventListener("mouseup", () => onEnd(), { once: true });
      }
    }

    function ContextMenuTree() {
      const sensors = useSensors(useSensor(ContextMenuSensor));
      return (
        <Tree<Datum> data={data} rowHeight={24} sensors={sensors}>
          {Node}
        </Tree>
      );
    }

    render(<ContextMenuTree />);

    await act(async () => {
      fireEvent.contextMenu(screen.getByText("Root"));
    });

    // The overlay renders the row a second time once the drag is active.
    expect(screen.getAllByText("Root")).toHaveLength(2);

    await act(async () => {
      fireEvent.mouseUp(document);
    });
  });

  test("announces pointer instructions and node names, not raw ids or Space", async () => {
    render(
      <Tree<Datum> data={data} rowHeight={24}>
        {Node}
      </Tree>,
    );

    expect(screen.getByText(/To pick up a node, press the mouse button/)).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/space bar/i);

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    expect(screen.getByRole("status").textContent).toBe("Picked up Root.");

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  });

  test("a pointer move over the tree does not re-render unrelated rows (#385)", async () => {
    const nested: Datum[] = [
      { id: "a", name: "Folder A", children: [{ id: "a1", name: "A1" }] },
      { id: "b", name: "Folder B", children: [{ id: "b1", name: "B1" }] },
      { id: "c", name: "Folder C", children: [{ id: "c1", name: "C1" }] },
    ];
    const renders: Record<string, number> = {};
    function CountedNode({ node, dragHandle }: NodeRendererProps<Datum>) {
      renders[node.id] = (renders[node.id] ?? 0) + 1;
      return <div ref={dragHandle}>{node.data.name}</div>;
    }

    render(
      <Tree<Datum>
        data={nested}
        rowHeight={24}
        height={200}
        width={300}
        openByDefault
        renderDragPreview={() => <div />}
      >
        {CountedNode}
      </Tree>,
    );

    const rows = screen.getAllByRole("treeitem") as HTMLElement[];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () =>
        ({
          top: i * 24,
          bottom: i * 24 + 24,
          left: 0,
          right: 300,
          width: 300,
          height: 24,
          x: 0,
          y: i * 24,
        }) as DOMRect;
    });

    fireEvent.mouseDown(screen.getByText("A1"), { clientX: 10, clientY: 36, button: 0 });
    // Each pointer move updates dnd-kit's InternalContext. Only rows whose
    // destination changed may repaint; a row in another subtree must not.
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 60 });
    });
    const before = { ...renders };

    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 108 });
    });
    expect(renders.a).toBe(before.a);
    expect(renders.a1).toBe(before.a1);

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 108 });
    });
  });

  describe("treeCollisionDetection", () => {
    const tree1Scope = { dndId: "tree-1", usesExternalDndContext: true };
    const outer1 = outerDropId(tree1Scope);
    const row1 = nodeDndId(tree1Scope, "node-1");
    const row0 = nodeDndId(tree1Scope, "node-0");

    test("prefers row droppable collisions over outer container droppable", () => {
      const mockContainers = [
        {
          id: outer1,
          key: outer1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: row1,
          key: row1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
      ];
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 400, width: 200, height: 400 }],
        [row1, { top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 }],
      ]);

      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: mockContainers as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 20 },
      });

      expect(collisions).toHaveLength(1);
      expect(collisions[0].id).toBe(row1);
    });

    test("ignores a row that sticks out beyond the scroll container", () => {
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 400, width: 200, height: 400 }],
        // The overscan row sits above the visible list.
        [row0, { top: -40, left: 0, right: 200, bottom: 0, width: 200, height: 40 }],
      ]);
      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: row0,
            key: row0,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        // Inside the row's rect, but above the list the user can see.
        pointerCoordinates: { x: 50, y: -10 },
      });

      expect(collisions).toEqual([]);
    });

    test("keeps a row collision when the pointer is inside the list", () => {
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 400, width: 200, height: 400 }],
        [row1, { top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 }],
      ]);
      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: row1,
            key: row1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 10 },
      });

      expect(collisions).toHaveLength(1);
      expect(collisions[0].id).toBe(row1);
    });

    test("falls back to outer container when hovering in empty list space", () => {
      const mockContainers = [
        {
          id: outer1,
          key: outer1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: row1,
          key: row1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
      ];
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 400, width: 200, height: 400 }],
        [row1, { top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 }],
      ]);

      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: mockContainers as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 150 }, // below row1, within list
      });

      expect(collisions).toHaveLength(1);
      expect(collisions[0].id).toBe(outer1);
    });

    test("returns empty array when pointer is outside all droppables", () => {
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 400, width: 200, height: 400 }],
      ]);
      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 500, y: 500 },
      });

      expect(collisions).toEqual([]);
    });

    test("clips Tree A overscan row while resolving Tree B row inside a shared DndContext", () => {
      const tree2Scope = { dndId: "tree-2", usesExternalDndContext: true };
      const outer2 = outerDropId(tree2Scope);
      const tree2Row = nodeDndId(tree2Scope, "node-1");
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 100, width: 200, height: 100 }],
        // Overscan row extends past Tree A's bottom into Tree B's region.
        [row0, { top: 90, left: 0, right: 200, bottom: 140, width: 200, height: 50 }],
        [outer2, { top: 110, left: 0, right: 200, bottom: 250, width: 200, height: 140 }],
        [tree2Row, { top: 110, left: 0, right: 200, bottom: 150, width: 200, height: 40 }],
      ]);

      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: row0,
            key: row0,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: outer2,
            key: outer2,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-2", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: tree2Row,
            key: tree2Row,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-2" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 120 },
      });

      expect(collisions.map((c) => c.id)).toEqual([tree2Row]);
    });

    test("clips Tree A overscan row while preserving an overlapping external droppable", () => {
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 100, width: 200, height: 100 }],
        [row0, { top: 90, left: 0, right: 200, bottom: 140, width: 200, height: 50 }],
        ["archive", { top: 110, left: 0, right: 200, bottom: 200, width: 200, height: 90 }],
      ]);

      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: row0,
            key: row0,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: "archive",
            key: "archive",
            data: { current: {} },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 125 },
      });

      expect(collisions.map((c) => c.id)).toEqual(["archive"]);
    });

    test("puts tree rows and outer drop ahead of overlapping external droppables", () => {
      const droppableRects = new Map([
        ["panel", { top: 0, left: 0, right: 300, bottom: 500, width: 300, height: 500 }],
        [outer1, { top: 20, left: 20, right: 220, bottom: 420, width: 200, height: 400 }],
        [row1, { top: 20, left: 20, right: 220, bottom: 60, width: 200, height: 40 }],
        ["badge", { top: 25, left: 180, right: 210, bottom: 50, width: 30, height: 25 }],
      ]);
      const containers = [
        {
          id: "panel",
          key: "panel",
          data: { current: {} },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: "badge",
          key: "badge",
          data: { current: {} },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: outer1,
          key: outer1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: row1,
          key: row1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
      ] as any;

      // Over empty list space inside a wrapping parent panel droppable: outer1 wins over panel
      const overEmptyList = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: containers,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 100, y: 150 },
      });
      expect(overEmptyList.map((c) => c.id)).toEqual([outer1, "panel"]);

      // Over a row that overlaps a small external droppable inside the wrapping panel: row1 wins first
      const overRow = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: containers,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 190, y: 35 },
      });
      expect(overRow.map((c) => c.id)).toEqual([row1, "badge", "panel"]);

      // Outside the tree bounds but still inside the wrapping panel: panel wins
      const overPanelOnly = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: containers,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 260, y: 450 },
      });
      expect(overPanelOnly.map((c) => c.id)).toEqual(["panel"]);
    });

    test("does not clip or outrank an external droppable that sets data.treeId", () => {
      const droppableRects = new Map([
        [outer1, { top: 0, left: 0, right: 200, bottom: 200, width: 200, height: 200 }],
        ["move-to-backlog", { top: 220, left: 0, right: 200, bottom: 300, width: 200, height: 80 }],
      ]);

      const collisions = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: [
          {
            id: outer1,
            key: outer1,
            data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1", isOuterDrop: true } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
          {
            id: "move-to-backlog",
            key: "move-to-backlog",
            data: { current: { treeId: "tree-1" } },
            disabled: false,
            node: { current: null },
            rect: { current: null },
          },
        ] as any,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 250 },
      });

      expect(collisions.map((c) => c.id)).toEqual(["move-to-backlog"]);
    });

    test("ranks unclipped tree rows (no registered outer droppable) after external droppables", () => {
      const droppableRects = new Map([
        [row1, { top: 0, left: 0, right: 200, bottom: 40, width: 200, height: 40 }],
        ["archive", { top: 20, left: 0, right: 200, bottom: 100, width: 200, height: 80 }],
      ]);
      const containers = [
        {
          id: row1,
          key: row1,
          data: { current: { [ARBORIST_DROPPABLE]: true, treeId: "tree-1" } },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
        {
          id: "archive",
          key: "archive",
          data: { current: {} },
          disabled: false,
          node: { current: null },
          rect: { current: null },
        },
      ] as any;

      const withExternal = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: containers,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 30 },
      });
      expect(withExternal.map((c) => c.id)).toEqual(["archive", row1]);

      const rowOnly = treeCollisionDetection({
        active: null as any,
        collisionRect: null as any,
        droppableContainers: containers,
        droppableRects: droppableRects as any,
        pointerCoordinates: { x: 50, y: 10 },
      });
      expect(rowOnly.map((c) => c.id)).toEqual([row1]);
    });
  });

  test("React stopPropagation on a nested button prevents starting a drag", async () => {
    function RowWithStopButton({ node, dragHandle }: NodeRendererProps<Datum>) {
      return (
        <div ref={dragHandle}>
          <span>{node.data.name}</span>
          <button type="button" onMouseDown={(e) => e.stopPropagation()}>
            Stop
          </button>
        </div>
      );
    }

    render(
      <Tree<Datum> data={data} rowHeight={24}>
        {RowWithStopButton}
      </Tree>,
    );

    const button = screen.getAllByText("Stop")[0];
    fireEvent.mouseDown(button, { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    expect(screen.getAllByText("Root")).toHaveLength(1);

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  });

  test("late-mounted list registers the outer droppable immediately and clears listEl on unmount", async () => {
    const handleMove = jest.fn();
    const ref = createRef<TreeApi<Datum> | undefined>();
    let setShowList!: (show: boolean) => void;

    function LateContainer() {
      const [show, setShow] = useState(false);
      setShowList = setShow;
      return show ? <DefaultContainer /> : <div data-testid="placeholder" />;
    }

    render(
      <Tree<Datum>
        ref={ref}
        data={data}
        rowHeight={24}
        renderContainer={LateContainer}
        onMove={handleMove}
      >
        {Node}
      </Tree>,
    );

    expect(screen.getByTestId("placeholder")).not.toBeNull();
    expect(ref.current!.listEl.current).toBeNull();

    await act(async () => {
      setShowList(true);
    });

    const listEl = ref.current!.listEl.current!;
    expect(listEl).not.toBeNull();
    listEl.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 200,
        left: 0,
        right: 300,
        width: 300,
        height: 200,
        x: 0,
        y: 0,
      }) as DOMRect;

    const rows = screen.getAllByRole("treeitem") as HTMLElement[];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () =>
        ({
          top: i * 24,
          bottom: i * 24 + 24,
          left: 0,
          right: 300,
          width: 300,
          height: 24,
          x: 0,
          y: i * 24,
        }) as DOMRect;
    });

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 12, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 120 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 120 });
    });

    expect(handleMove).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["1"], parentId: null, index: 1 }),
    );

    await act(async () => {
      setShowList(false);
    });
    expect(ref.current!.listEl.current).toBeNull();
  });

  test("assigns deterministic per-tree aria-describedby ids via useId rather than a global counter", () => {
    render(
      <>
        <Tree<Datum> data={data} rowHeight={24}>
          {Node}
        </Tree>
        <Tree<Datum> data={[{ id: "3", name: "Second Tree Node" }]} rowHeight={24}>
          {Node}
        </Tree>
      </>,
    );

    const id1 = screen
      .getByText("Root")
      .closest("[role=treeitem]")!
      .getAttribute("aria-describedby");
    const id2 = screen
      .getByText("Second Tree Node")
      .closest("[role=treeitem]")!
      .getAttribute("aria-describedby");

    expect(id1).toBeTruthy();
    expect(id2).toBeTruthy();
    expect(id1).not.toBe(id2);
    expect(id1).not.toMatch(/^DndDescribedBy-\d+$/);
    expect(id2).not.toMatch(/^DndDescribedBy-\d+$/);
    expect(document.getElementById(id1!)).not.toBeNull();
    expect(document.getElementById(id2!)).not.toBeNull();
  });

  test("custom renderContainer using tree.listEl registers the outer droppable", async () => {
    const handleMove = jest.fn();
    const ref = createRef<TreeApi<Datum> | undefined>();

    function CustomContainer() {
      const tree = useTreeApi<Datum>();
      return (
        <div role="tree" ref={tree.listEl}>
          {tree.visibleNodes.map((n, index) => (
            <RowContainer
              key={n.id}
              index={index}
              style={{ position: "absolute", top: index * 24, height: 24 }}
            />
          ))}
        </div>
      );
    }

    render(
      <Tree<Datum>
        ref={ref}
        data={data}
        rowHeight={24}
        renderContainer={CustomContainer}
        onMove={handleMove}
      >
        {Node}
      </Tree>,
    );

    const listEl = ref.current!.listEl.current!;
    expect(listEl).not.toBeNull();
    listEl.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 200,
        left: 0,
        right: 300,
        width: 300,
        height: 200,
        x: 0,
        y: 0,
      }) as DOMRect;

    const rows = screen.getAllByRole("treeitem") as HTMLElement[];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () =>
        ({
          top: i * 24,
          bottom: i * 24 + 24,
          left: 0,
          right: 300,
          width: 300,
          height: 24,
          x: 0,
          y: i * 24,
        }) as DOMRect;
    });

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 12, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 120 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 120 });
    });

    expect(handleMove).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["1"], parentId: null, index: 1 }),
    );
  });

  test("switching from DefaultContainer to custom renderContainer and swapping its element keeps outer droppable live", async () => {
    const handleMove = jest.fn();
    const ref = createRef<TreeApi<Datum> | undefined>();
    let registeredOuterNode: HTMLElement | null = null;
    let swapCustomElement!: () => void;

    function CustomContainer() {
      const tree = useTreeApi<Datum>();
      const { droppableContainers } = useDndContext();
      const [variant, setVariant] = useState(0);
      swapCustomElement = () => setVariant((v) => v + 1);
      registeredOuterNode = droppableContainers.get(outerDropId(tree))?.node.current ?? null;
      return (
        <div key={variant} role="tree" data-testid={`custom-list-${variant}`} ref={tree.listEl}>
          {tree.visibleNodes.map((n, index) => (
            <RowContainer
              key={n.id}
              index={index}
              style={{ position: "absolute", top: index * 24, height: 24 }}
            />
          ))}
        </div>
      );
    }

    const { rerender } = render(
      <Tree<Datum> ref={ref} data={data} rowHeight={24} onMove={handleMove}>
        {Node}
      </Tree>,
    );

    const defaultListEl = ref.current!.listEl.current!;
    expect(defaultListEl).not.toBeNull();

    // Switch from DefaultContainer to CustomContainer
    await act(async () => {
      rerender(
        <Tree<Datum>
          ref={ref}
          data={data}
          rowHeight={24}
          renderContainer={CustomContainer}
          onMove={handleMove}
        >
          {Node}
        </Tree>,
      );
    });

    const firstCustomEl = screen.getByTestId("custom-list-0");
    expect(ref.current!.listEl.current).toBe(firstCustomEl);
    expect(registeredOuterNode).toBe(firstCustomEl);

    // Swap CustomContainer's internal element without re-rendering Tree
    await act(async () => {
      swapCustomElement();
    });

    const secondCustomEl = screen.getByTestId("custom-list-1");
    expect(secondCustomEl).not.toBe(firstCustomEl);
    expect(ref.current!.listEl.current).toBe(secondCustomEl);
    expect(registeredOuterNode).toBe(secondCustomEl);

    secondCustomEl.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 200,
        left: 0,
        right: 300,
        width: 300,
        height: 200,
        x: 0,
        y: 0,
      }) as DOMRect;

    const rows = screen.getAllByRole("treeitem") as HTMLElement[];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () =>
        ({
          top: i * 24,
          bottom: i * 24 + 24,
          left: 0,
          right: 300,
          width: 300,
          height: 24,
          x: 0,
          y: i * 24,
        }) as DOMRect;
    });

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 12, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 120 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 120 });
    });

    expect(handleMove).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["1"], parentId: null, index: 1 }),
    );
  });

  test("positions multi-select drag badge at the leading edge inside a relatively positioned preview", async () => {
    const ref = createRef<TreeApi<Datum> | undefined>();
    const { container } = render(
      <Tree<Datum> ref={ref} data={data} rowHeight={24}>
        {Node}
      </Tree>,
    );

    await act(async () => {
      ref.current!.select("1");
      ref.current!.selectMulti("2");
    });

    const rootEl = screen.getByText("Root");
    fireEvent.mouseDown(rootEl, { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    const preview = container.querySelector(".row.preview") as HTMLElement | null;
    const badge = container.querySelector(".selected-count") as HTMLElement | null;
    expect(preview).not.toBeNull();
    expect(preview!.style.position).toBe("relative");
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe("2");
    expect(badge!.style.left).toBe("4px");
    expect(badge!.style.right).toBe("");

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  });

  test("inline sensor options do not trigger extra Node renders across parent re-renders", () => {
    let nodeRenders = 0;
    const fiveRows: Datum[] = [
      { id: "1", name: "One" },
      { id: "2", name: "Two" },
      { id: "3", name: "Three" },
      { id: "4", name: "Four" },
      { id: "5", name: "Five" },
    ];

    function CountingNode({ node, dragHandle }: NodeRendererProps<Datum>) {
      nodeRenders += 1;
      return <div ref={dragHandle}>{node.data.name}</div>;
    }

    let rerenderParent!: () => void;
    function Parent() {
      const [, setTick] = useState(0);
      rerenderParent = () => setTick((t) => t + 1);
      const sensors = useSensors(
        useSensor(MouseSensor, {
          activationConstraint: { distance: 5 },
        }),
      );
      return (
        <Tree<Datum> data={fiveRows} rowHeight={24} sensors={sensors}>
          {CountingNode}
        </Tree>
      );
    }

    render(<Parent />);
    expect(nodeRenders).toBeGreaterThanOrEqual(5);
    nodeRenders = 0;

    act(() => rerenderParent());
    act(() => rerenderParent());
    act(() => rerenderParent());

    expect(nodeRenders).toBe(0);
  });

  test("uses the row element dimensions rather than a small dragHandle grip for DragOverlay", async () => {
    function GripNode({ node, dragHandle }: NodeRendererProps<Datum>) {
      return (
        <div>
          <span ref={dragHandle} data-testid={`grip-${node.id}`}>
            ::
          </span>
          <span>{node.data.name}</span>
        </div>
      );
    }

    const { container } = render(
      <Tree<Datum> data={data} rowHeight={24}>
        {GripNode}
      </Tree>,
    );

    const grip = screen.getByTestId("grip-1");
    const row = grip.closest("[role=treeitem]") as HTMLElement;

    row.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 400, width: 400, height: 24, x: 0, y: 0 }) as DOMRect;
    grip.getBoundingClientRect = () =>
      ({ top: 4, bottom: 20, left: 4, right: 20, width: 16, height: 16, x: 4, y: 4 }) as DOMRect;

    fireEvent.mouseDown(grip, { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    const preview = container.querySelector(".row.preview") as HTMLElement | null;
    expect(preview).not.toBeNull();
    const overlayWrapper = preview!.parentElement as HTMLElement;
    expect(overlayWrapper.style.width).toBe("400px");
    expect(overlayWrapper.style.height).toBe("24px");

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  });

  test("preserves stylesheet touch-action on the dragHandle element", () => {
    /* jsdom's CSSOM leaves computed touchAction undefined even for <style>
       rules, so simulate the browser's computed touch-action for .custom-grip. */
    const realGetComputedStyle = window.getComputedStyle;
    const spy = jest.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      const style = realGetComputedStyle(el, pseudo);
      if (el instanceof Element && el.classList.contains("custom-grip")) {
        return { ...style, touchAction: "none" } as CSSStyleDeclaration;
      }
      return style;
    });

    function StyledGripNode({ node, dragHandle }: NodeRendererProps<Datum>) {
      return (
        <div ref={dragHandle} className="custom-grip" data-testid={`styled-grip-${node.id}`}>
          {node.data.name}
        </div>
      );
    }

    try {
      render(
        <Tree<Datum> data={data} rowHeight={24}>
          {StyledGripNode}
        </Tree>,
      );

      const grip = screen.getByTestId("styled-grip-1");
      expect(grip.style.touchAction).not.toBe("manipulation");
      expect(grip.getAttribute("style")).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  test("does not set touch-action when custom sensors are passed", () => {
    function CustomSensorsTree() {
      const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
      return (
        <Tree<Datum> data={data} rowHeight={24} sensors={sensors}>
          {Node}
        </Tree>
      );
    }

    render(<CustomSensorsTree />);
    const root = screen.getByText("Root");
    expect(root.style.touchAction).not.toBe("manipulation");
    expect(root.getAttribute("style")).toBeNull();
  });

  test("does not set touch-action when externalDndContext is enabled", () => {
    render(
      <DndContext collisionDetection={treeCollisionDetection}>
        <Tree<Datum> data={data} rowHeight={24} externalDndContext>
          {Node}
        </Tree>
      </DndContext>,
    );

    const root = screen.getByText("Root");
    expect(root.style.touchAction).not.toBe("manipulation");
    expect(root.getAttribute("style")).toBeNull();
  });

  test("two externalDndContext trees with overlapping node IDs reorder independently", async () => {
    const moveA = jest.fn();
    const moveB = jest.fn();
    const refA = createRef<TreeApi<Datum> | undefined>();
    const refB = createRef<TreeApi<Datum> | undefined>();
    const previewA = jest.fn(({ id }: DragPreviewProps) => <div data-testid="preview-a">{id}</div>);
    const previewB = jest.fn(({ id }: DragPreviewProps) => <div data-testid="preview-b">{id}</div>);

    const dataA: Datum[] = [
      { id: "1", name: "Alpha 1" },
      { id: "2", name: "Alpha 2" },
    ];
    const dataB: Datum[] = [
      { id: "1", name: "Beta 1" },
      { id: "2", name: "Beta 2" },
    ];

    function SharedTrees() {
      const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
      return (
        <DndContext sensors={sensors} collisionDetection={treeCollisionDetection}>
          <Tree<Datum>
            ref={refA}
            data={dataA}
            rowHeight={24}
            onMove={moveA}
            renderDragPreview={previewA}
            externalDndContext
          >
            {Node}
          </Tree>
          <Tree<Datum>
            ref={refB}
            data={dataB}
            rowHeight={24}
            onMove={moveB}
            renderDragPreview={previewB}
            externalDndContext
          >
            {Node}
          </Tree>
        </DndContext>
      );
    }

    render(<SharedTrees />);

    refA.current!.listEl.current!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 48, left: 0, right: 200, width: 200, height: 48, x: 0, y: 0 }) as DOMRect;
    refB.current!.listEl.current!.getBoundingClientRect = () =>
      ({
        top: 200,
        bottom: 248,
        left: 0,
        right: 200,
        width: 200,
        height: 48,
        x: 0,
        y: 200,
      }) as DOMRect;

    const alpha1 = screen.getByText("Alpha 1");
    const alpha2 = screen.getByText("Alpha 2");
    const beta1 = screen.getByText("Beta 1");
    const beta2 = screen.getByText("Beta 2");

    alpha1.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 200, width: 200, height: 24, x: 0, y: 0 }) as DOMRect;
    alpha2.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 24,
        bottom: 48,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 24,
      }) as DOMRect;
    beta1.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 200,
        bottom: 224,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 200,
      }) as DOMRect;
    beta2.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 224,
        bottom: 248,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 224,
      }) as DOMRect;

    // Drag Alpha 1 onto the bottom half of Alpha 2
    fireEvent.mouseDown(alpha1, { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 16 });
    });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 42 });
    });

    expect(screen.getByTestId("preview-a").textContent).toBe("1");
    expect(screen.queryByTestId("preview-b")).toBeNull();

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 42 });
    });

    expect(moveA).toHaveBeenCalledTimes(1);
    expect(moveA).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["1"], parentId: null, index: 2 }),
    );
    expect(moveB).not.toHaveBeenCalled();

    // Drag Beta 1 onto the bottom half of Beta 2
    previewA.mockClear();
    previewB.mockClear();
    fireEvent.mouseDown(beta1, { clientX: 10, clientY: 210, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 216 });
    });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 242 });
    });

    expect(screen.getByTestId("preview-b").textContent).toBe("1");
    expect(screen.queryByTestId("preview-a")).toBeNull();

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 242 });
    });

    expect(moveB).toHaveBeenCalledTimes(1);
    expect(moveB).toHaveBeenCalledWith(
      expect.objectContaining({ dragIds: ["1"], parentId: null, index: 2 }),
    );
    expect(moveA).toHaveBeenCalledTimes(1);
  });

  test("coordinates with external droppable and external draggable in a shared DndContext", async () => {
    const moveTree = jest.fn();
    const onParentDragEnd = jest.fn();
    const treeRef = createRef<TreeApi<Datum> | undefined>();
    const previewTree = jest.fn(({ id }: DragPreviewProps) => (
      <div data-testid="tree-preview">{id}</div>
    ));

    function ArchiveZone() {
      const { setNodeRef } = useDroppable({ id: "archive" });
      return (
        <div ref={setNodeRef} data-testid="archive-zone">
          Archive
        </div>
      );
    }

    function ExternalItem() {
      const { attributes, listeners, setNodeRef } = useDraggable({ id: "ext-1" });
      return (
        <div ref={setNodeRef} {...attributes} {...listeners} data-testid="external-item">
          External
        </div>
      );
    }

    function App() {
      const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
      return (
        <DndContext
          sensors={sensors}
          collisionDetection={treeCollisionDetection}
          onDragEnd={onParentDragEnd}
        >
          <Tree<Datum>
            ref={treeRef}
            data={data}
            rowHeight={24}
            onMove={moveTree}
            renderDragPreview={previewTree}
            externalDndContext
          >
            {Node}
          </Tree>
          <ArchiveZone />
          <ExternalItem />
        </DndContext>
      );
    }

    render(<App />);

    treeRef.current!.listEl.current!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 48, left: 0, right: 200, width: 200, height: 48, x: 0, y: 0 }) as DOMRect;

    const root = screen.getByText("Root");
    const childA = screen.getByText("Child A");
    const archive = screen.getByTestId("archive-zone");
    const external = screen.getByTestId("external-item");

    root.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 200, width: 200, height: 24, x: 0, y: 0 }) as DOMRect;
    childA.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 24,
        bottom: 48,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 24,
      }) as DOMRect;
    archive.getBoundingClientRect = () =>
      ({
        top: 100,
        bottom: 160,
        left: 0,
        right: 200,
        width: 200,
        height: 60,
        x: 0,
        y: 100,
      }) as DOMRect;
    external.getBoundingClientRect = () =>
      ({
        top: 200,
        bottom: 224,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 200,
      }) as DOMRect;

    // Drag tree node "Root" onto external droppable "archive"
    fireEvent.mouseDown(root, { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 16 });
    });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 50, clientY: 120 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 50, clientY: 120 });
    });

    expect(moveTree).not.toHaveBeenCalled();
    expect(onParentDragEnd).toHaveBeenCalledTimes(1);
    const parentEvent = onParentDragEnd.mock.calls[0][0] as DragEndEvent;
    expect(parentEvent.over?.id).toBe("archive");
    expect(parentEvent.active.data.current).toEqual(
      expect.objectContaining({
        id: "1",
        data: data[0],
        treeId: expect.any(String),
      }),
    );

    // Drag external item over a tree row: tree preview stays unmounted and onMove is not called
    onParentDragEnd.mockClear();
    previewTree.mockClear();
    fireEvent.mouseDown(external, { clientX: 10, clientY: 210, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 216 });
    });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 36 });
    });
    expect(screen.queryByTestId("tree-preview")).toBeNull();

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 36 });
    });
    expect(moveTree).not.toHaveBeenCalled();
    expect(onParentDragEnd).toHaveBeenCalledTimes(1);
  });

  test("externalDndContext survives virtualized source unmount during drag", async () => {
    const manyItems: Datum[] = Array.from({ length: 100 }, (_, i) => ({
      id: `item-${i}`,
      name: `Item ${i}`,
    }));
    const treeRef = createRef<TreeApi<Datum> | undefined>();
    const moveSpy = jest.fn();

    function SharedVirtualizedTree() {
      const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 0 } }));
      return (
        <DndContext sensors={sensors} collisionDetection={treeCollisionDetection}>
          <Tree<Datum>
            ref={treeRef}
            data={manyItems}
            rowHeight={24}
            height={100}
            width={300}
            onMove={moveSpy}
            externalDndContext
          >
            {Node}
          </Tree>
        </DndContext>
      );
    }

    render(<SharedVirtualizedTree />);

    treeRef.current!.listEl.current!.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 100,
        left: 0,
        right: 300,
        width: 300,
        height: 100,
        x: 0,
        y: 0,
      }) as DOMRect;

    const item0 = screen.getByText("Item 0");
    item0.closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 300, width: 300, height: 24, x: 0, y: 0 }) as DOMRect;

    fireEvent.mouseDown(item0, { clientX: 10, clientY: 12, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 18 });
    });
    // Row plus the DragOverlay preview.
    expect(screen.getAllByText("Item 0")).toHaveLength(2);

    // Scroll the source row out of the rendered window.
    await act(async () => {
      treeRef.current!.list.current!.scrollTo(2000);
    });
    expect(screen.getAllByText("Item 0")).toHaveLength(1);

    const visibleRow = screen.getAllByRole("treeitem")[0] as HTMLElement;
    visibleRow.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 300, width: 300, height: 24, x: 0, y: 0 }) as DOMRect;

    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 6 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 6 });
    });

    expect(moveSpy).toHaveBeenCalledWith(expect.objectContaining({ dragIds: ["item-0"] }));
  });

  test("standalone mode passes plain node IDs to user-supplied accessibility announcements", async () => {
    const onDragStart = jest.fn(({ active }: { active: Active }) => `Picked ${active.id}`);
    const onDragOver = jest.fn(
      ({ active, over }: { active: Active; over: Over | null }) =>
        `Over ${active.id} -> ${over?.id ?? "none"}`,
    );
    const onDragEnd = jest.fn(
      ({ active, over }: { active: Active; over: Over | null }) =>
        `End ${active.id} -> ${over?.id ?? "none"}`,
    );

    const treeRef = createRef<TreeApi<Datum> | undefined>();
    render(
      <Tree<Datum>
        ref={treeRef}
        data={data}
        rowHeight={24}
        accessibility={{
          announcements: { onDragStart, onDragOver, onDragEnd, onDragCancel: jest.fn() },
        }}
      >
        {Node}
      </Tree>,
    );

    treeRef.current!.listEl.current!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 48, left: 0, right: 200, width: 200, height: 48, x: 0, y: 0 }) as DOMRect;
    screen.getByText("Root").closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 200, width: 200, height: 24, x: 0, y: 0 }) as DOMRect;
    screen.getByText("Child A").closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 24,
        bottom: 48,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 24,
      }) as DOMRect;

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 16 });
    });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 36 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 36 });
    });

    expect(onDragStart).toHaveBeenCalledWith(
      expect.objectContaining({ active: expect.objectContaining({ id: "1" }) }),
    );
    expect(onDragOver).toHaveBeenCalledWith(
      expect.objectContaining({
        active: expect.objectContaining({ id: "1" }),
        over: expect.objectContaining({ id: "2" }),
      }),
    );
    expect(onDragEnd).toHaveBeenCalledWith(
      expect.objectContaining({
        active: expect.objectContaining({ id: "1" }),
        over: expect.objectContaining({ id: "2" }),
      }),
    );
  });

  test("treeAccessibility announces node names, stripped unmounted IDs, outer drops, and external items", () => {
    const announcements = treeAccessibility.announcements!;
    const backlogScope = { dndId: "backlog", usesExternalDndContext: true };
    const mountedNode = {
      id: nodeDndId(backlogScope, "1"),
      data: { current: { treeId: "backlog", id: "1", data: { id: "1", name: "Audit focus" } } },
    } as unknown as Active;
    const targetNode = {
      id: nodeDndId(backlogScope, "2"),
      data: { current: { treeId: "backlog", id: "2", data: { id: "2", name: "Publish notes" } } },
    } as unknown as Over;
    const outerTarget = {
      id: outerDropId(backlogScope),
      data: { current: { treeId: "backlog", isOuterDrop: true } },
    } as unknown as Over;
    const unmountedNode = {
      id: nodeDndId(backlogScope, "item-15"),
      data: { current: undefined },
    } as unknown as Active;
    const externalArchive = {
      id: "archive",
      data: { current: {} },
    } as unknown as Over;

    expect(announcements.onDragStart({ active: mountedNode })).toBe("Picked up Audit focus.");
    expect(announcements.onDragOver({ active: mountedNode, over: targetNode })).toBe(
      "Audit focus moved over Publish notes.",
    );
    expect(announcements.onDragOver({ active: mountedNode, over: outerTarget })).toBe(
      "Audit focus moved over the end of the list.",
    );
    expect(announcements.onDragEnd({ active: mountedNode, over: externalArchive })).toBe(
      "Dropped Audit focus at archive.",
    );
    expect(announcements.onDragCancel({ active: unmountedNode, over: null })).toBe(
      "Cancelled dragging item-15.",
    );
  });

  test("dndId sets tree.dndId and active.data.current.treeId", async () => {
    const onParentDragEnd = jest.fn();
    const treeRef = createRef<TreeApi<Datum> | undefined>();

    function App() {
      const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
      return (
        <DndContext
          sensors={sensors}
          accessibility={treeAccessibility}
          collisionDetection={treeCollisionDetection}
          onDragEnd={onParentDragEnd}
        >
          <Tree<Datum> ref={treeRef} data={data} rowHeight={24} dndId="backlog" externalDndContext>
            {Node}
          </Tree>
        </DndContext>
      );
    }

    render(<App />);
    expect(treeRef.current!.dndId).toBe("backlog");

    treeRef.current!.listEl.current!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 48, left: 0, right: 200, width: 200, height: 48, x: 0, y: 0 }) as DOMRect;
    screen.getByText("Root").closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 24, left: 0, right: 200, width: 200, height: 24, x: 0, y: 0 }) as DOMRect;
    screen.getByText("Child A").closest("[role=treeitem]")!.getBoundingClientRect = () =>
      ({
        top: 24,
        bottom: 48,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: 24,
      }) as DOMRect;

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 18 });
    });

    expect(screen.getByRole("status").textContent).toBe("Root moved over Root.");

    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 36 });
    });

    expect(screen.getByRole("status").textContent).toBe("Root moved over Child A.");

    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 36 });
    });

    expect(onParentDragEnd).toHaveBeenCalledTimes(1);
    const event = onParentDragEnd.mock.calls[0][0] as DragEndEvent;
    expect(event.active.data.current).toEqual(
      expect.objectContaining({
        treeId: "backlog",
        id: "1",
      }),
    );
  });

  test("changing externalDndContext after mount keeps the tree mounted", async () => {
    const treeRef = createRef<TreeApi<Datum> | undefined>();
    const { rerender } = render(
      <DndContext>
        <Tree<Datum> ref={treeRef} data={data} rowHeight={24} externalDndContext>
          {Node}
        </Tree>
      </DndContext>,
    );

    const initialListEl = treeRef.current!.listEl.current;
    expect(initialListEl).not.toBeNull();
    expect(treeRef.current!.usesExternalDndContext).toBe(true);

    await act(async () => {
      rerender(
        <DndContext>
          <Tree<Datum> ref={treeRef} data={data} rowHeight={24} externalDndContext={false}>
            {Node}
          </Tree>
        </DndContext>,
      );
    });

    expect(treeRef.current!.listEl.current).toBe(initialListEl);
    expect(treeRef.current!.usesExternalDndContext).toBe(true);
  });

  test("a node being edited cannot start a drag (#195)", async () => {
    const treeRef = createRef<TreeApi<Datum> | undefined>();
    render(
      <Tree<Datum> ref={treeRef} data={data} rowHeight={24}>
        {Node}
      </Tree>,
    );

    await act(async () => {
      void treeRef.current!.edit("1");
    });
    expect(treeRef.current!.get("1")!.isEditing).toBe(true);

    const row = screen.getByText("Root").closest("[role=treeitem]")!;
    expect(row.getAttribute("aria-describedby")).toBeNull();

    fireEvent.mouseDown(screen.getByText("Root"), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });

    // Preview overlay does not mount while editing.
    expect(screen.getAllByText("Root")).toHaveLength(1);
  });
});

describe("shared DndContext review follow-ups", () => {
  function pointerSensors() {
    return [useSensor(MouseSensor, { activationConstraint: { distance: 5 } })] as const;
  }

  async function dragRow(label: string) {
    fireEvent.mouseDown(screen.getByText(label), { clientX: 10, clientY: 10, button: 0 });
    await act(async () => {
      fireEvent.mouseMove(document, { clientX: 10, clientY: 30 });
    });
    await act(async () => {
      fireEvent.mouseUp(document, { clientX: 10, clientY: 30 });
    });
  }

  test("active.data.current.dragIds is the selection when the grabbed row is selected, else [id]", async () => {
    const onParentDragEnd = jest.fn();
    const treeRef = createRef<TreeApi<Datum> | undefined>();

    function App() {
      const sensors = useSensors(...pointerSensors());
      return (
        <DndContext sensors={sensors} onDragEnd={onParentDragEnd}>
          <Tree<Datum> ref={treeRef} data={data} rowHeight={24} dndId="backlog" externalDndContext>
            {Node}
          </Tree>
        </DndContext>
      );
    }

    render(<App />);
    await act(async () => {
      treeRef.current!.select("1");
      treeRef.current!.selectMulti("2");
    });

    await dragRow("Root");
    const selected = onParentDragEnd.mock.calls[0][0] as DragEndEvent;
    expect(selected.active.data.current).toEqual(
      expect.objectContaining({ treeId: "backlog", id: "1", dragIds: ["1", "2"] }),
    );

    await act(async () => {
      treeRef.current!.deselectAll();
    });
    await dragRow("Child A");
    const unselected = onParentDragEnd.mock.calls[1][0] as DragEndEvent;
    expect(unselected.active.data.current).toEqual(
      expect.objectContaining({ id: "2", dragIds: ["2"] }),
    );
  });

  test("externalDndContext outside a DndContext explains the cause", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() =>
        render(
          <Tree<Datum> data={data} rowHeight={24} externalDndContext>
            {Node}
          </Tree>,
        ),
      ).toThrow(/<Tree externalDndContext> must be rendered inside a @dnd-kit <DndContext>/);
    } finally {
      error.mockRestore();
    }
  });

  test("warns when two trees in one DndContext share a dndId, not across contexts", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { unmount } = render(
        <>
          <DndContext>
            <Tree<Datum> data={data} rowHeight={24} dndId="files" externalDndContext>
              {Node}
            </Tree>
          </DndContext>
          <DndContext>
            <Tree<Datum> data={data} rowHeight={24} dndId="files" externalDndContext>
              {Node}
            </Tree>
          </DndContext>
        </>,
      );
      expect(warn).not.toHaveBeenCalled();
      unmount();

      render(
        <DndContext>
          <Tree<Datum> data={data} rowHeight={24} dndId="files" externalDndContext>
            {Node}
          </Tree>
          <Tree<Datum> data={data} rowHeight={24} dndId="files" externalDndContext>
            {Node}
          </Tree>
        </DndContext>,
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/dndId="files"/);
    } finally {
      warn.mockRestore();
    }
  });

  test("standalone trees keep unique, valid dnd-kit DOM ids whatever their dndId", () => {
    render(
      <>
        <Tree<Datum> data={data} rowHeight={24} dndId="my files">
          {Node}
        </Tree>
        <Tree<Datum> data={data} rowHeight={24} dndId="my files">
          {Node}
        </Tree>
      </>,
    );
    const ids = Array.from(
      new Set(
        screen
          .getAllByRole("treeitem")
          .map((row) => row.getAttribute("aria-describedby"))
          .filter((id): id is string => id !== null),
      ),
    );
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(id).not.toMatch(/\s/);
  });

  test("a TreeApi constructed without a dndId gets a generated one", () => {
    const store = undefined as unknown as ConstructorParameters<typeof TreeApi>[0];
    const list = { current: null };
    const listEl = { current: null };
    const a = new TreeApi<Datum>(store, { data }, list, listEl);
    const b = new TreeApi<Datum>(store, { data }, list, listEl);
    expect(a.dndId).toEqual(expect.any(String));
    expect(a.dndId).not.toBe(b.dndId);
  });
});
