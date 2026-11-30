import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Tree } from "./tree.js";
import { TreeApi } from "../interfaces/tree-api.js";

type Datum = { id: string; name: string; children?: Datum[] };

const data: Datum[] = [
  {
    id: "1",
    name: "root",
    children: [
      { id: "2", name: "a" },
      { id: "3", name: "b", children: [{ id: "4", name: "c" }] },
    ],
  },
];

/* Selecting a row kicks off tree.scrollTo(), whose promise resolves on a
   microtask after fireEvent's synchronous act() scope has exited — the
   resulting List scrollToItem() update would otherwise warn about not being
   wrapped in act(). Awaiting an async act flushes that trailing update. */
async function click(el: Element, init?: MouseEventInit) {
  await act(async () => {
    fireEvent.click(el, init);
  });
}

/* #303: multi-select should respond to Ctrl+Click (Windows) as well as
   Cmd/Meta+Click (macOS). */
test("Ctrl+Click adds a row to the selection (#303)", async () => {
  render(<Tree<Datum> data={data} openByDefault />);
  const [, a, b] = screen.getAllByRole("treeitem");

  await click(a);
  expect(a.getAttribute("aria-selected")).toBe("true");

  await click(b, { ctrlKey: true });
  expect(a.getAttribute("aria-selected")).toBe("true");
  expect(b.getAttribute("aria-selected")).toBe("true");
});

test("Ctrl+Click toggles an already-selected row off (#303)", async () => {
  render(<Tree<Datum> data={data} openByDefault />);
  const [, a, b] = screen.getAllByRole("treeitem");

  await click(a);
  await click(b, { ctrlKey: true });
  await click(b, { ctrlKey: true });

  expect(a.getAttribute("aria-selected")).toBe("true");
  expect(b.getAttribute("aria-selected")).toBe("false");
});

test("Ctrl+Click falls through to a plain select when multi-select is disabled (#303)", async () => {
  render(<Tree<Datum> data={data} openByDefault disableMultiSelection />);
  const [, a, b] = screen.getAllByRole("treeitem");

  await click(a);
  await click(b, { ctrlKey: true });

  expect(a.getAttribute("aria-selected")).toBe("false");
  expect(b.getAttribute("aria-selected")).toBe("true");
});

/* #10: a row's background/selection highlight must span the full scrollable
   width, not stop at the viewport edge, when content overflows horizontally. */
test("rows get min-width: max-content so the highlight spans overflow (#10)", () => {
  render(<Tree<Datum> data={data} openByDefault />);
  for (const row of screen.getAllByRole("treeitem")) {
    expect((row as HTMLElement).style.minWidth).toBe("max-content");
  }
});

/* #325: forward an accessible name and multiselectable state onto the
   role="tree" element. */
test("forwards aria-label to the role=tree element (#325)", () => {
  render(<Tree<Datum> data={data} aria-label="File explorer" />);
  expect(screen.getByRole("tree").getAttribute("aria-label")).toBe("File explorer");
});

test("forwards aria-labelledby to the role=tree element (#325)", () => {
  render(<Tree<Datum> data={data} aria-labelledby="heading-id" />);
  expect(screen.getByRole("tree").getAttribute("aria-labelledby")).toBe("heading-id");
});

test("marks the tree aria-multiselectable by default (#325)", () => {
  render(<Tree<Datum> data={data} />);
  expect(screen.getByRole("tree").getAttribute("aria-multiselectable")).toBe("true");
});

test("omits aria-multiselectable when multi-select is disabled (#325)", () => {
  render(<Tree<Datum> data={data} disableMultiSelection />);
  expect(screen.getByRole("tree").hasAttribute("aria-multiselectable")).toBe(false);
});

/* #245, #308: clicking the empty area below the rows clears the selection by
   default; disableDeselectOnClick opts out of that. The deselect handler lives
   on the list's outer (scroll) element, which is wired to tree.listEl. */
test("clicking empty tree space clears the selection by default (#245)", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault ref={ref} />);
  const [, a] = screen.getAllByRole("treeitem");

  await click(a);
  expect(a.getAttribute("aria-selected")).toBe("true");

  await click(ref.current!.listEl.current!);
  expect(a.getAttribute("aria-selected")).toBe("false");
});

test("disableDeselectOnClick keeps the selection when empty space is clicked (#245, #308)", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault disableDeselectOnClick ref={ref} />);
  const [, a] = screen.getAllByRole("treeitem");

  await click(a);
  expect(a.getAttribute("aria-selected")).toBe("true");

  await click(ref.current!.listEl.current!);
  expect(a.getAttribute("aria-selected")).toBe("true");
});

/* #257: an <input> rendered inside the tree (e.g. in a modal) must still
   receive Space keystrokes. The container's keydown handler calls
   preventDefault on Space to toggle/select, which would otherwise swallow the
   character as the event bubbles up from the nested input. */
test("does not preventDefault Space typed into a nested input (#257)", () => {
  render(
    <Tree<Datum> data={data} openByDefault>
      {() => (
        <div>
          <input aria-label="modal-input" />
        </div>
      )}
    </Tree>,
  );
  const [input] = screen.getAllByLabelText("modal-input");

  const notPrevented = fireEvent.keyDown(input, { key: " ", code: "Space" });
  // fireEvent returns false when a listener called preventDefault.
  expect(notPrevented).toBe(true);
});

test("does not preventDefault Space typed into a nested contenteditable (#257)", () => {
  render(
    <Tree<Datum> data={data} openByDefault>
      {() => (
        <div>
          <div aria-label="editable" contentEditable suppressContentEditableWarning />
        </div>
      )}
    </Tree>,
  );
  const [editable] = screen.getAllByLabelText("editable");

  const notPrevented = fireEvent.keyDown(editable, { key: " ", code: "Space" });
  expect(notPrevented).toBe(true);
});

test("still calls preventDefault on Space typed on the tree container itself (#257)", () => {
  render(<Tree<Datum> data={data} openByDefault />);
  const tree = screen.getByRole("tree");

  const notPrevented = fireEvent.keyDown(tree, { key: " ", code: "Space" });
  expect(notPrevented).toBe(false);
});

test("ArrowDown moves focus to next node", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault ref={ref} />);
  const tree = screen.getByRole("tree");
  await act(async () => {
    ref.current!.focus("1", { scroll: false });
  });
  expect(ref.current!.focusedNode?.id).toBe("1");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "ArrowDown" });
  });
  expect(ref.current!.focusedNode?.id).toBe("2");
});

test("Home moves focus to first node and End to last node", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault ref={ref} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "End" });
  });
  expect(ref.current!.focusedNode?.id).toBe("4");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Home" });
  });
  expect(ref.current!.focusedNode?.id).toBe("1");
});

test("ArrowLeft collapses open folder and ArrowRight opens it", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault ref={ref} />);
  const tree = screen.getByRole("tree");
  await act(async () => {
    ref.current!.focus("1", { scroll: false });
  });
  expect(ref.current!.focusedNode?.isOpen).toBe(true);

  await act(async () => {
    fireEvent.keyDown(tree, { key: "ArrowLeft" });
  });
  expect(ref.current!.get("1")?.isOpen).toBe(false);

  await act(async () => {
    fireEvent.keyDown(tree, { key: "ArrowRight" });
  });
  expect(ref.current!.get("1")?.isOpen).toBe(true);
});

/* PageDown used to fall through into the type-to-find handler, so the next key
   was appended to "PageDown" instead of starting a fresh search. */
test("PageDown does not leak into type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={[{ id: "p", name: "plan" }, ...data]} openByDefault ref={ref} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "PageDown" });
    fireEvent.keyDown(tree, { key: "p" });
  });

  expect(ref.current!.focusedNode?.id).toBe("p");
});

test("type-to-find focuses the first node whose name starts with the typed key", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={data} openByDefault ref={ref} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "c" });
  });

  expect(ref.current!.focusedNode?.id).toBe("4");
});

test("Ctrl+a selects every node and a alone creates a leaf", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onCreate = jest.fn();
  render(<Tree<Datum> data={data} openByDefault ref={ref} onCreate={onCreate} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "a", ctrlKey: true });
  });
  expect(ref.current!.selectedIds.size).toBe(4);

  await act(async () => {
    fireEvent.keyDown(tree, { key: "a" });
  });
  expect(onCreate).toHaveBeenCalled();
});

test("'a' falls through to type-to-find when onCreate is not set", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> ref={ref} data={data} openByDefault />);
  const tree = screen.getByRole("tree");
  await act(async () => {
    fireEvent.keyDown(tree, { key: "a" });
  });
  expect(ref.current!.focusedNode?.id).toBe("2");
});

test("non-character keys and modifiers do not corrupt type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> ref={ref} data={data} openByDefault />);
  const tree = screen.getByRole("tree");
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Shift" });
    fireEvent.keyDown(tree, { key: "c", ctrlKey: true });
    fireEvent.keyDown(tree, { key: "c" });
  });
  expect(ref.current!.focusedNode?.id).toBe("4");
});

test("Space extends a pending type-to-find term instead of selecting", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "mine" },
        { id: "b", name: "my file" },
      ]}
      ref={ref}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    fireEvent.keyDown(tree, { key: "m" });
    fireEvent.keyDown(tree, { key: "y" });
    fireEvent.keyDown(tree, { key: " " });
  });

  expect(ref.current!.focusedNode?.id).toBe("b");
  expect(ref.current!.selectedIds.size).toBe(0);
});

test("a plain Alt+letter does not reach type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "alpha" },
        { id: "d", name: "delta" },
      ]}
      ref={ref}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.focus("a", { scroll: false });
    fireEvent.keyDown(tree, { key: "d", altKey: true });
  });

  expect(ref.current!.focusedNode?.id).toBe("a");
});

test("Backspace deletes the focused node through onDelete", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(<Tree<Datum> data={data} openByDefault ref={ref} onDelete={onDelete} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.focus("2", { scroll: false });
  });
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["2"] }));
  expect(ref.current!.focusedNode?.id).toBe("3");
});

test("Backspace on multi-selection at the end of the tree falls back to an unselected node", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(<Tree<Datum> data={data} openByDefault ref={ref} onDelete={onDelete} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("3");
    ref.current!.selectMulti("4");
  });
  expect(ref.current!.selectedIds.size).toBe(2);

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["3", "4"] }));
  expect(ref.current!.focusedNode?.id).toBe("2");
});

/* Selecting a folder and one of its children deletes the child's siblings too.
   Focus must not land on a row that the deletion removes. */
test("Backspace skips a selected folder's children when choosing focus", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        { id: "w", name: "w" },
        { id: "x", name: "x" },
        {
          id: "f",
          name: "f",
          children: [
            { id: "c1", name: "c1" },
            { id: "c2", name: "c2" },
          ],
        },
      ]}
      openByDefault
      ref={ref}
      onDelete={jest.fn()}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("x");
    ref.current!.selectMulti("f");
  });

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(ref.current!.focusedNode?.id).toBe("w");
});

test("Backspace skips a sibling that is deleted with its selected parent", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        {
          id: "1",
          name: "one",
          children: [
            { id: "2", name: "two" },
            { id: "3", name: "three" },
          ],
        },
        { id: "4", name: "four" },
      ]}
      openByDefault
      ref={ref}
      onDelete={jest.fn()}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("1");
    ref.current!.selectMulti("2");
  });

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(ref.current!.focusedNode?.id).toBe("4");
});

test("Backspace skips selected nodes that are hidden inside a collapsed folder", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "a" },
        { id: "b", name: "b" },
        {
          id: "f",
          name: "f",
          children: [
            { id: "c1", name: "c1" },
            { id: "c2", name: "c2" },
          ],
        },
        { id: "g", name: "g" },
      ]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("c1");
    ref.current!.selectMulti("c2");
    ref.current!.close("f");
  });

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).not.toHaveBeenCalled();
});

test("Backspace skips a hidden selected node whose id is toString", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(
    <Tree<Datum>
      data={[{ id: "f", name: "f", children: [{ id: "toString", name: "toString" }] }]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
    />,
  );

  await act(async () => {
    ref.current!.select("toString");
    ref.current!.close("f");
  });

  await act(async () => {
    fireEvent.keyDown(screen.getByRole("tree"), { key: "Backspace" });
  });

  expect(onDelete).not.toHaveBeenCalled();
});

test("Backspace deletes the selected row, not the row that has focus", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("a");
    ref.current!.focus("b", { scroll: false });
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["a"] }));
  expect(ref.current!.focusedNode?.id).toBe("b");
});

test("Ctrl+A is still swallowed when multi-selection is disabled", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={[{ id: "a", name: "A" }]} disableMultiSelection ref={ref} />);
  const tree = screen.getByRole("tree");

  let notPrevented = true;
  await act(async () => {
    notPrevented = fireEvent.keyDown(tree, { key: "a", ctrlKey: true });
  });

  expect(notPrevented).toBe(false);
  expect(ref.current!.selectedIds.size).toBe(0);
});

/* AltGr reports ctrlKey+altKey and macOS Option-composed letters report
   altKey, so both must still reach type-to-find. */
test("AltGr characters still reach type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        { id: "1", name: "łódź" },
        { id: "2", name: "other" },
      ]}
      ref={ref}
    />,
  );

  await act(async () => {
    fireEvent.keyDown(screen.getByRole("tree"), { key: "ł", ctrlKey: true, altKey: true });
  });

  expect(ref.current!.focusedNode?.id).toBe("1");
});

test("Option-composed characters still reach type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[
        { id: "1", name: "öl" },
        { id: "2", name: "other" },
      ]}
      ref={ref}
    />,
  );

  await act(async () => {
    fireEvent.keyDown(screen.getByRole("tree"), { key: "ö", altKey: true });
  });

  expect(ref.current!.focusedNode?.id).toBe("1");
});

test("Backspace on single node at end of root falls back to previous node rather than root", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.focus("b", { scroll: false });
  });

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["b"] }));
  expect(ref.current!.focusedNode?.id).toBe("a");
});

test("pressing Backspace twice deletes the selected row then the newly focused row", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const treeData: Datum[] = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
    { id: "c", name: "C" },
  ];
  const onDelete = jest.fn();
  const { rerender } = render(
    <Tree<Datum> data={treeData} openByDefault ref={ref} onDelete={onDelete} />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("a");
  });
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });
  expect(onDelete).toHaveBeenNthCalledWith(1, expect.objectContaining({ ids: ["a"] }));
  expect(ref.current!.focusedNode?.id).toBe("b");

  await act(async () => {
    rerender(<Tree<Datum> data={treeData.slice(1)} openByDefault ref={ref} onDelete={onDelete} />);
  });
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });
  expect(onDelete).toHaveBeenNthCalledWith(2, expect.objectContaining({ ids: ["b"] }));
  expect(ref.current!.focusedNode?.id).toBe("c");
});

test("Backspace deletes the focused visible row when the selection is hidden by searchTerm", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  const treeData: Datum[] = [
    { id: "x", name: "xray" },
    { id: "y", name: "yellow" },
  ];
  const { rerender } = render(
    <Tree<Datum> data={treeData} searchTerm="" openByDefault ref={ref} onDelete={onDelete} />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("x");
    rerender(
      <Tree<Datum>
        data={treeData}
        searchTerm="yellow"
        openByDefault
        ref={ref}
        onDelete={onDelete}
      />,
    );
  });
  await act(async () => {
    ref.current!.focus("y", { scroll: false });
  });
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["y"] }));
});

test("Backspace after deselecting anchors focus on the focused row instead of stale mostRecent", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn();
  const treeData: Datum[] = [
    { id: "1", name: "row 1" },
    { id: "2", name: "row 2" },
    { id: "3", name: "row 3" },
    { id: "10", name: "row 10" },
  ];
  render(<Tree<Datum> data={treeData} openByDefault ref={ref} onDelete={onDelete} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("10");
    ref.current!.deselect("10");
    ref.current!.focus("2", { scroll: false });
  });
  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["2"] }));
  expect(ref.current!.focusedNode?.id).toBe("3");
});

test("plain Alt+a and Alt+A do not trigger onCreate or type-to-find", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onCreate = jest.fn();
  const treeData: Datum[] = [
    { id: "1", name: "alpha" },
    { id: "2", name: "beta" },
  ];
  const { unmount } = render(<Tree<Datum> data={treeData} ref={ref} onCreate={onCreate} />);
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.focus("2", { scroll: false });
    fireEvent.keyDown(tree, { key: "a", altKey: true });
    fireEvent.keyDown(tree, { key: "A", altKey: true });
  });
  expect(onCreate).not.toHaveBeenCalled();
  unmount();

  const refWithoutCreate = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> data={treeData} ref={refWithoutCreate} />);
  const treeWithoutCreate = screen.getByRole("tree");

  await act(async () => {
    refWithoutCreate.current!.focus("2", { scroll: false });
    fireEvent.keyDown(treeWithoutCreate, { key: "a", altKey: true });
    fireEvent.keyDown(treeWithoutCreate, { key: "A", altKey: true });
  });
  expect(refWithoutCreate.current!.focusedNode?.id).toBe("2");
});

test("Space still toggles a folder after an unmatched type-to-find key", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum>
      data={[{ id: "f", name: "folder", children: [{ id: "c", name: "child" }] }]}
      openByDefault={false}
      ref={ref}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.focus("f", { scroll: false });
    fireEvent.keyDown(tree, { key: "z" });
    fireEvent.keyDown(tree, { key: " " });
  });

  expect(ref.current!.get("f")?.isOpen).toBe(true);
});

test("Backspace calls onSelect with remaining selection after onDelete resolves", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn().mockResolvedValue(undefined);
  const onSelect = jest.fn();
  render(
    <Tree<Datum>
      data={[
        { id: "f", name: "folder", children: [{ id: "hidden", name: "hidden" }] },
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
      onSelect={onSelect}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("hidden");
    ref.current!.selectMulti("a");
    ref.current!.close("f");
  });
  onSelect.mockClear();

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["a"] }));
  expect(Array.from(ref.current!.selectedIds)).toEqual(["hidden"]);
  expect(onSelect).toHaveBeenCalledTimes(1);
  // Hidden nodes are omitted from tree.get()/selectedNodes while their parent is closed.
  expect(onSelect).toHaveBeenCalledWith([]);
});

test("Backspace keeps selection intact when onDelete rejects", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  const onDelete = jest.fn().mockRejectedValue(new Error("cancelled"));
  const onSelect = jest.fn();
  render(
    <Tree<Datum>
      data={[
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ]}
      openByDefault
      ref={ref}
      onDelete={onDelete}
      onSelect={onSelect}
    />,
  );
  const tree = screen.getByRole("tree");

  await act(async () => {
    ref.current!.select("a");
  });
  onSelect.mockClear();

  await act(async () => {
    fireEvent.keyDown(tree, { key: "Backspace" });
  });

  expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ ids: ["a"] }));
  expect(Array.from(ref.current!.selectedIds)).toEqual(["a"]);
  expect(onSelect).not.toHaveBeenCalled();
});
