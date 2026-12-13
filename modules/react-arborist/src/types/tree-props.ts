import { BoolFunc } from "./utils.js";
import type * as handlers from "./handlers.js";
import type * as renderers from "./renderers.js";
import { ElementType, MouseEventHandler } from "react";
import { ListOnScrollProps, CommonProps as ReactWindowCommonProps } from "react-window";
import type { NodeApi } from "../interfaces/node-api.js";
import type { OpenMap } from "../state/open-slice.js";
import type { DndContextProps, SensorDescriptor, SensorOptions } from "@dnd-kit/core";

/** Returns the height in pixels for a given node's row. */
export type RowHeightAccessor<T> = (node: NodeApi<T>) => number;

export interface TreeProps<T> {
  /* Data Options */
  data?: readonly T[];
  initialData?: readonly T[];

  /* Data Handlers */
  onCreate?: handlers.CreateHandler<T>;
  onMove?: handlers.MoveHandler<T>;
  onRename?: handlers.RenameHandler<T>;
  onDelete?: handlers.DeleteHandler<T>;

  /* Renderers*/
  children?: ElementType<renderers.NodeRendererProps<T>>;
  renderRow?: ElementType<renderers.RowRendererProps<T>>;
  renderDragPreview?: ElementType<renderers.DragPreviewProps>;
  renderCursor?: ElementType<renderers.CursorProps>;
  renderContainer?: ElementType<renderers.ContainerProps<T>>;

  /* Sizes */
  rowHeight?: number | RowHeightAccessor<T>;
  overscanCount?: number;
  width?: number | string;
  /* A number is a pixel height. A CSS value ("100%", "50vh", "calc(100% - 2rem)")
     sizes the tree element with CSS and measures the result, so the tree can fill
     its parent. "auto" grows the tree to fit its rows; pair it with maxHeight to
     cap the growth and keep the list virtualized. Defaults to 500. */
  height?: number | string;
  /* Caps the tree's height. Takes a number of pixels or a CSS value. */
  maxHeight?: number | string;
  indent?: number;
  paddingTop?: number;
  paddingBottom?: number;
  padding?: number;

  /* Config */
  childrenAccessor?: string | ((d: T) => readonly T[] | null);
  idAccessor?: string | ((d: T) => string);
  openByDefault?: boolean;
  selectionFollowsFocus?: boolean;
  disableMultiSelection?: boolean;
  disableDeselectOnClick?: boolean;
  disableSelect?: string | boolean | BoolFunc<T>;
  disableEdit?: string | boolean | BoolFunc<T>;
  disableDrag?: string | boolean | BoolFunc<T>;
  disableDrop?:
    | string
    | boolean
    | ((args: { parentNode: NodeApi<T>; dragNodes: NodeApi<T>[]; index: number }) => boolean);

  /* Event Handlers */
  onActivate?: (node: NodeApi<T>) => void;
  onSelect?: (nodes: NodeApi<T>[]) => void;
  onScroll?: (props: ListOnScrollProps) => void;
  onToggle?: (id: string) => void;
  onFocus?: (node: NodeApi<T>) => void;

  /* Selection */
  selection?: string;

  /* Open State */
  initialOpenState?: OpenMap;

  /* Search */
  searchTerm?: string;
  searchMatch?: (node: NodeApi<T>, searchTerm: string) => boolean;

  /* Accessibility */
  "aria-label"?: string;
  "aria-labelledby"?: string;

  /* Extra */
  className?: string | undefined;
  rowClassName?: string | undefined;

  onClick?: MouseEventHandler;
  onContextMenu?: MouseEventHandler;
  /** Pointer-based sensors for @dnd-kit DndContext (e.g. MouseSensor, TouchSensor, PointerSensor).
   * Non-pointer sensors such as KeyboardSensor are not supported because hover targeting and collision
   * detection measure live pointer coordinates. Defaults to MouseSensor and a delayed TouchSensor. */
  sensors?: SensorDescriptor<SensorOptions>[];
  /** Custom @dnd-kit screen-reader instructions and announcements. Defaults to pointer-only instructions and node names. */
  accessibility?: DndContextProps["accessibility"];
  /** Opt into an ancestor @dnd-kit <DndContext> instead of creating one per tree.
   * Read on mount; changing it later has no effect (pass a new React key to remount).
   * Configure sensors, accessibility (e.g. treeAccessibility), collisionDetection
   * (e.g. treeCollisionDetection), and drag-handle touch-action on the parent context. */
  externalDndContext?: boolean;
  /** Stable identifier for this tree's drag-and-drop namespace and active.data.current.treeId.
   * Read on mount; defaults to a generated id. Pass a readable ID (e.g. "backlog") when
   * coordinating multiple trees in a shared <DndContext>. It must be unique among the trees
   * sharing that context: two trees with the same dndId register identical draggable and
   * droppable ids, and a warning is logged. */
  dndId?: string;

  /* Custom react-window outer/inner elements */
  outerElementType?: ReactWindowCommonProps["outerElementType"];
  innerElementType?: ReactWindowCommonProps["innerElementType"];
}
