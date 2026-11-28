import { createRef } from "react";
import { act, render } from "@testing-library/react";
import { Tree } from "../components/tree.js";
import { TreeApi } from "../interfaces/tree-api.js";
import { NodeRendererProps } from "../types/renderers.js";

type Datum = { id: string; name: string; children?: Datum[] };

/* A row's clone keeps the rowIndex of the rebuild it was cloned in. Opening a
   folder above the row moves it without changing its state, data or level, so
   without rowIndex in the memo deps the clone's prev/next still point at the
   rows around its old position. */
test("a row clone follows the row when a folder above it opens", () => {
  const seen: Record<string, string | null> = {};
  function Recorder({ node, dragHandle }: NodeRendererProps<Datum>) {
    seen[node.id] = node.prev?.id ?? null;
    return <div ref={dragHandle}>{node.data.name}</div>;
  }

  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      ref={ref}
      openByDefault={false}
      data={[
        { id: "f", name: "folder", children: [{ id: "c1", name: "c1" }] },
        { id: "x", name: "x" },
      ]}
    >
      {Recorder}
    </Tree>,
  );

  expect(seen.x).toBe("f");

  act(() => ref.current!.open("f"));

  expect(seen.x).toBe("c1");
});

test("a row sees updated parent.children, nextSibling, and parent.data after a tree rebuild", () => {
  const seen: Record<
    string,
    { nextSibling: string | null; parentName: string | null; siblingCount: number | null }
  > = {};
  function Recorder({ node, dragHandle }: NodeRendererProps<Datum>) {
    seen[node.id] = {
      nextSibling: node.nextSibling?.id ?? null,
      parentName: node.parent?.data.name ?? null,
      siblingCount: node.parent?.children?.length ?? null,
    };
    return <div ref={dragHandle}>{node.data.name}</div>;
  }

  const childA: Datum = { id: "a", name: "a" };
  const childB: Datum = { id: "b", name: "b" };
  const folder = { id: "f", name: "folder", children: [childA, childB] };

  const { rerender } = render(
    <Tree<Datum> openByDefault data={[folder]}>
      {Recorder}
    </Tree>,
  );

  expect(seen.a).toEqual({ nextSibling: "b", parentName: "folder", siblingCount: 2 });

  /* Deleting sibling b keeps a's id, rowIndex, data, level, and parent.id
     identical, so without original.parent in deps a keeps the stale parent. */
  rerender(
    <Tree<Datum> openByDefault data={[{ ...folder, children: [childA] }]}>
      {Recorder}
    </Tree>,
  );
  expect(seen.a).toEqual({ nextSibling: null, parentName: "folder", siblingCount: 1 });

  rerender(
    <Tree<Datum> openByDefault data={[{ id: "f", name: "renamed", children: [childA] }]}>
      {Recorder}
    </Tree>,
  );
  expect(seen.a).toEqual({ nextSibling: null, parentName: "renamed", siblingCount: 1 });
});
