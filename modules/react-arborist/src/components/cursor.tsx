import { useTreeApi } from "../context.js";
import { useDndCursor } from "../state/subscriptions.js";

export function Cursor() {
  const tree = useTreeApi();
  const cursor = useDndCursor();
  if (!cursor || cursor.type !== "line") return null;
  const indent = tree.indent;
  const top = tree.rowTopPosition(cursor.index) + tree.paddingTop;
  const left = indent * cursor.level;
  const Cursor = tree.renderCursor;
  return <Cursor {...{ top, left, indent }} />;
}
