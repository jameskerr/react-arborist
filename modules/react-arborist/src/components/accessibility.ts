import type { Active, DndContextProps, Over } from "@dnd-kit/core";
import { isAnyOuterDropId, parseAnyNodeDndId } from "../dnd/dnd-ids.js";

function itemLabel(item: Active | Over): string {
  const current = item.data.current as
    | { id?: unknown; data?: unknown; isOuterDrop?: unknown }
    | undefined;
  if (current?.isOuterDrop || isAnyOuterDropId(item.id)) return "the end of the list";

  const payload = current?.data;
  if (payload && typeof payload === "object" && "name" in payload) {
    const name = (payload as { name?: unknown }).name;
    if (typeof name === "string" || typeof name === "number") {
      return String(name);
    }
  }

  if (typeof current?.id === "string" || typeof current?.id === "number") {
    return String(current.id);
  }

  return parseAnyNodeDndId(item.id) ?? String(item.id);
}

/** Accessible pointer instructions and live announcements for a shared <DndContext>.
 * Resolves each node's data.name (falling back to node.id when unmounted) so screen
 * readers never hear internal prefixed drag IDs. */
export const treeAccessibility: NonNullable<DndContextProps["accessibility"]> = {
  screenReaderInstructions: {
    draggable: "To pick up a node, press the mouse button and drag it. Press Escape to cancel.",
  },
  announcements: {
    onDragStart: ({ active }) => `Picked up ${itemLabel(active)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${itemLabel(active)} moved over ${itemLabel(over)}.`
        : `${itemLabel(active)} is no longer over a row.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped ${itemLabel(active)} at ${itemLabel(over)}.`
        : `Dropped ${itemLabel(active)}.`,
    onDragCancel: ({ active }) => `Cancelled dragging ${itemLabel(active)}.`,
  },
};
