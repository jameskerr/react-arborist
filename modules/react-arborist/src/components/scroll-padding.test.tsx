import { createRef } from "react";
import { act, render } from "@testing-library/react";
import { Tree } from "./tree.js";
import { TreeApi } from "../interfaces/tree-api.js";

type Datum = { id: string; name: string };

const data: Datum[] = Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: `n${i}` }));

/* #81: with the padding props, selecting a row scrolled the list as if the row
   sat paddingTop higher than it is drawn. A 100px tree of 20px rows, 30px of
   top padding, scrolled to 50: row i is drawn at [30 + 20i, 50 + 20i). */
async function scrollAfterSelecting(id: string) {
  const ref = createRef<TreeApi<Datum> | undefined>();
  render(<Tree ref={ref} data={data} width={200} height={100} rowHeight={20} paddingTop={30} />);
  const tree = ref.current!;
  await act(async () => {
    tree.scrollToOffset(50);
  });
  await act(async () => {
    tree.select(id);
  });
  return tree.scrollOffset;
}

test("selecting a fully visible row near the top doesn't jump the scroll", async () => {
  expect(await scrollAfterSelecting("1")).toBe(50);
});

test("selecting a row just below the viewport scrolls it into view", async () => {
  expect(await scrollAfterSelecting("6")).toBe(70);
});
