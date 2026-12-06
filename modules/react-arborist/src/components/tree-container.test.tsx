import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Tree } from "./tree.js";
import { TreeApi } from "../interfaces/tree-api.js";
import { ContainerProps } from "../types/renderers.js";
import { DefaultContainer, RowContainer, handleTreeKeyDown, useTreeApi } from "../index.js";

type Datum = { id: string; name: string; children?: Datum[] };

const data: Datum[] = [
  {
    id: "1",
    name: "root",
    children: [
      { id: "2", name: "a" },
      { id: "3", name: "b" },
    ],
  },
];

/* A container built only from the public API: no react-window, rows laid out
   by hand. */
function ListContainer({ tree }: ContainerProps<Datum>) {
  return (
    <div
      role="tree"
      data-testid="custom"
      tabIndex={0}
      ref={tree.listEl}
      onKeyDown={(e) => handleTreeKeyDown(e, tree)}
    >
      {tree.visibleNodes.map((node, index) => (
        <RowContainer
          key={node.id}
          index={index}
          style={{ position: "absolute", top: index * 24, height: 24 }}
        />
      ))}
    </div>
  );
}

test("renderContainer receives the tree api as a prop", () => {
  let received: TreeApi<Datum> | null = null;
  function Spy({ tree }: ContainerProps<Datum>) {
    received = tree;
    return null;
  }
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree<Datum> ref={ref} data={data} renderContainer={Spy} />);
  expect(received).toBe(ref.current);
});

test("a custom container re-renders when open state changes (#52)", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum> ref={ref} data={data} openByDefault={false} renderContainer={ListContainer} />,
  );
  expect(screen.getAllByRole("treeitem")).toHaveLength(1);

  await act(async () => {
    ref.current!.open("1");
  });
  expect(screen.getAllByRole("treeitem")).toHaveLength(3);
});

test("a custom container can reuse the default keyboard handling", async () => {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(
    <Tree<Datum> ref={ref} data={data} openByDefault={false} renderContainer={ListContainer} />,
  );

  await act(async () => {
    ref.current!.focus("1");
  });
  expect(ref.current!.isOpen("1")).toBe(false);
  await act(async () => {
    fireEvent.keyDown(screen.getByTestId("custom"), { key: "ArrowRight" });
  });
  expect(ref.current!.isOpen("1")).toBe(true);
  expect(screen.getAllByRole("treeitem")).toHaveLength(3);
});

test("a custom container can wrap DefaultContainer and read the tree from context", () => {
  function Wrapped() {
    const tree = useTreeApi<Datum>();
    return (
      <section data-testid="wrapper" data-count={tree.visibleNodes.length}>
        <DefaultContainer />
      </section>
    );
  }
  render(<Tree<Datum> data={data} openByDefault renderContainer={Wrapped} />);
  expect(screen.getByTestId("wrapper").getAttribute("data-count")).toBe("3");
  expect(screen.getAllByRole("treeitem")).toHaveLength(3);
});
