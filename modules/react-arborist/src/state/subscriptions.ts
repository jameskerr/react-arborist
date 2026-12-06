import { useSyncExternalStore } from "react";
import { useTreeApi } from "../context.js";
import type { Cursor } from "../dnd/compute-drop.js";
import type { TreeApi } from "../interfaces/tree-api.js";
import type { RootState } from "./root-reducer.js";

/**
 * Subscribe to a slice or derived value from the tree's Redux store via
 * React's useSyncExternalStore so components only re-render when the value
 * they read changes.
 */
export function useTreeSelector<R>(selector: (state: RootState) => R): R {
  const tree = useTreeApi();
  return useSyncExternalStore(
    tree.store.subscribe,
    () => selector(tree.store.getState()),
    () => selector(tree.store.getState()),
  );
}

/** Re-render a row when node state (open, selection, focus, edit) or active drag id changes. */
export function useRowStateUpdates() {
  useTreeSelector((s) => s.nodes);
  useTreeSelector((s) => s.dnd.dragId);
}

/** Subscribe to the current DnD drop cursor without re-rendering on hover/destination updates. */
export function useDndCursor(): Cursor {
  return useTreeSelector((s) => s.dnd.cursor);
}

/** Subscribe to the dragged node ids for rendering the drag preview. */
export function useDragIds(): string[] {
  return useTreeSelector((s) => s.dnd.dragIds);
}

/* What the drop destination means to a single row. A row reads the destination
   through its own place in the tree - it is the destination (willReceiveDrop),
   or it sits inside it (a highlighted target subtree, an insertion marker). A
   row outside the destination's subtree cannot tell that the destination moved
   within another one, so it has nothing to repaint. A root-level destination
   has no parent row, and every row sits inside the root. */
function destinationFor(tree: TreeApi<any>, id: string) {
  const { destinationParentId, destinationIndex } = tree.state.dnd;
  if (destinationParentId === null && destinationIndex === null) return null;
  const parent = tree.dragDestinationParent;
  if (parent && !parent.isAncestorOf(tree.get(id))) return null;
  /* JSON keeps a root-level null parent distinct from a node whose id is "null". */
  return JSON.stringify([destinationParentId, destinationIndex]);
}

/**
 * Re-render a row when the drop destination it can observe changes. Keeping
 * destination updates scoped per row ensures hovering repaints only the rows
 * entering and leaving the destination rather than the entire tree.
 */
export function useDestinationUpdates(id: string) {
  const tree = useTreeApi();
  return useSyncExternalStore(
    tree.store.subscribe,
    () => destinationFor(tree, id),
    () => null,
  );
}
