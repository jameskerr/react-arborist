import type { Align } from "react-window";
import type { NodeApi } from "../interfaces/node-api.js";
import type { TreeProps } from "../types/tree-props.js";

/** The height a tree falls back to when nothing else determines one. */
export const DEFAULT_HEIGHT = 500;
export const DEFAULT_ROW_HEIGHT = 24;

export type HeightPlan = {
  /** CSS height for the tree element. */
  cssHeight: number | string;
  /** CSS max-height for the tree element, when the maxHeight prop is set. */
  cssMaxHeight: number | string | undefined;
  /** Pixel height handed to the virtualized list. */
  listHeight: number;
  /** Whether the element has to be measured to know its pixel height. */
  needsMeasure: boolean;
  /** Whether the element's height comes from the rows, so changing row heights
      changes it. */
  sizedByContent: boolean;
};

type ResolveTreeHeightArgs = {
  height: number | string | undefined | null;
  maxHeight: number | string | undefined | null;
  /* Called only when the tree is sized by its rows: a rowHeight function may
     read tree.height, which would otherwise recurse into it. */
  contentHeight: () => number;
  measured: number | null;
};

/**
 * Work out what the tree element's CSS should be and how many pixels tall the
 * virtualized list inside it is.
 *
 * react-window needs a real pixel height, but the height prop may be a CSS
 * value only the browser can resolve ("100%", "50vh"). Those cases go on the
 * element and come back through a ResizeObserver; everything else is computed
 * here so the common numeric-height tree never measures anything.
 */
export function resolveTreeHeight(args: ResolveTreeHeightArgs): HeightPlan {
  const { contentHeight, measured } = args;
  const height = normalizeHeight(args.height);
  const maxHeight = normalizeMaxHeight(args.maxHeight);
  /* "auto" means "as tall as the rows"; a bare maxHeight implies it, since a
     tree that is always DEFAULT_HEIGHT tall would ignore the cap. */
  const isAuto = height === "auto" || (height === undefined && maxHeight !== undefined);
  /* The height the tree asks for, before any cap. Null when only the browser
     can resolve it. */
  const requested = isAuto
    ? contentHeight()
    : typeof height === "number"
      ? height
      : height === undefined
        ? DEFAULT_HEIGHT
        : null;
  const needsMeasure = requested === null || typeof maxHeight === "string";
  const cap = typeof maxHeight === "number" ? maxHeight : Infinity;
  return {
    cssHeight: requested ?? (height as string),
    cssMaxHeight: maxHeight,
    /* Before the first measurement the list has no height to fill, so it
       mounts nothing beyond react-window's minimum row. That lasts one
       pre-paint render, and beats guessing a height and mounting every row of
       a large tree. */
    listHeight: needsMeasure ? (measured ?? 0) : Math.min(requested as number, cap),
    needsMeasure,
    sizedByContent: isAuto,
  };
}

/* Keywords that leave the height to the content: auto, the content keywords,
   and the CSS-wide keywords that reset height to auto (height doesn't
   inherit). The tree element's only content is the list, which takes its
   height from the tree, so measuring would be circular and read 0. "As tall as
   the content" is what "auto" does. */
const AUTO_KEYWORDS = new Set([
  "auto",
  "fit-content",
  "max-content",
  "min-content",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);

function normalizeHeight(value: number | string | undefined | null) {
  const pixels = asPixels(value);
  if (typeof pixels !== "string") return pixels;
  return AUTO_KEYWORDS.has(pixels.toLowerCase()) ? "auto" : pixels;
}

/* max-height: none, and the keywords above, mean no cap. */
function normalizeMaxHeight(value: number | string | undefined | null) {
  const pixels = asPixels(value);
  if (typeof pixels !== "string") return pixels;
  const keyword = pixels.toLowerCase();
  return keyword === "none" || AUTO_KEYWORDS.has(keyword) ? undefined : pixels;
}

/**
 * A number of pixels, whether it arrived as a number or as a bare numeric
 * string. "400" is not valid CSS - the browser drops it, leaving the tree with
 * no height at all - but it is what a config value, a query param or String(n)
 * hands you, so read it as pixels rather than as a CSS value. Null and "" read
 * as absent, the way the height prop has always treated null.
 */
function asPixels(value: number | string | undefined | null) {
  if (value == null) return undefined;
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed === "") return undefined;
  return /^\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : trimmed;
}

export interface TreeLayoutHost<T> {
  readonly props: Pick<
    TreeProps<T>,
    | "width"
    | "height"
    | "maxHeight"
    | "indent"
    | "rowHeight"
    | "padding"
    | "paddingTop"
    | "paddingBottom"
  >;
  readonly visibleNodesLength: number;
  nodeAt(index: number): NodeApi<T> | null;
  resetListCache(afterIndex: number, shouldForceUpdate?: boolean): void;
  readonly usesDefaultContainer: boolean;
}

/**
 * Encapsulates tree geometry, row offsets, padding, height resolution, and
 * redraw notifications so TreeApi can delegate sizing without leaking internal
 * measurement hooks.
 */
export class TreeLayout<T> {
  /* Memoized prefix-sum of row heights; only used for variable heights. */
  private rowOffsets: number[] | null = null;
  /* The tree element's measured height, when the height prop is a CSS value
     the browser has to resolve. Written by the default container's layout
     effect and resize observer, never during render. */
  private measuredHeight: number | null = null;
  /* Notified when redrawList() invalidates the row heights. */
  private redrawListeners = new Set<() => void>();
  private _redrawCount = 0;

  constructor(private readonly host: TreeLayoutHost<T>) {}

  get redrawCount(): number {
    return this._redrawCount;
  }

  get heightProp(): TreeProps<T>["height"] {
    return this.host.props.height;
  }

  get width(): number | string {
    return this.host.props.width ?? 300;
  }

  get indent(): number {
    return this.host.props.indent ?? 24;
  }

  get paddingTop(): number {
    return this.host.props.padding ?? this.host.props.paddingTop ?? 0;
  }

  get paddingBottom(): number {
    return this.host.props.padding ?? this.host.props.paddingBottom ?? 0;
  }

  get rowHeight(): number {
    return typeof this.host.props.rowHeight === "number"
      ? this.host.props.rowHeight
      : DEFAULT_ROW_HEIGHT;
  }

  rowHeightAt(index: number): number {
    const rowHeight = this.host.props.rowHeight;
    if (typeof rowHeight === "function") {
      const node = this.host.nodeAt(index);
      return node ? rowHeight(node) : this.rowHeight;
    }
    return rowHeight ?? DEFAULT_ROW_HEIGHT;
  }

  rowTopPosition(index: number): number {
    /* Fixed heights: O(1). */
    if (typeof this.host.props.rowHeight !== "function") {
      return index * this.rowHeight;
    }
    /* Variable heights: O(1) amortized via a memoized prefix sum. */
    const offsets = this.getRowOffsets();
    const clamped = Math.max(0, Math.min(index, offsets.length - 1));
    return offsets[clamped];
  }

  /**
   * The vertical scroll offset that brings row `index` into view, following
   * react-window's scrollToItem alignment rules. react-window can't be asked
   * directly: it doesn't know about the padding props, while the tree draws
   * every row paddingTop lower, so its offsets were off by that much (#81).
   * The first row's box takes in the top padding and the last row's the
   * bottom padding, so scrolling to either end shows that padding too, but
   * only as much as fits in the viewport beside the row, so the row itself
   * always ends up in view.
   */
  scrollOffsetForRow(
    index: number,
    align: Align,
    scrollOffset: number,
    opts: {
      /** A horizontal scrollbar's height, when one covers the bottom of the list. */
      scrollbarSize?: number;
      /** The mounted list's height, when a custom container sizes it itself. */
      viewport?: number;
    } = {},
  ): number {
    const count = this.host.visibleNodesLength;
    if (count === 0) return scrollOffset;
    const scrollbarSize = opts.scrollbarSize ?? 0;
    const viewport = opts.viewport ?? this.height;
    const i = Math.max(0, Math.min(index, count - 1));
    const rowTop = this.paddingTop + this.rowTopPosition(i);
    const rowHeight = this.rowHeightAt(i);
    /* What the list shows above a horizontal scrollbar. It sets how far the
       list can scroll and how much room a row has; the smart and center rules
       below measure distance in whole viewports, as react-window does. */
    const visible = Math.max(0, viewport - scrollbarSize);
    const room = Math.max(0, visible - rowHeight);
    const padAbove = i === 0 ? Math.min(this.paddingTop, room) : 0;
    const padBelow = i === count - 1 ? Math.min(this.paddingBottom, room - padAbove) : 0;
    const top = rowTop - padAbove;
    const bottom = rowTop + rowHeight + padBelow;
    const lastOffset = Math.max(0, this.contentHeight - visible);
    const maxOffset = Math.min(lastOffset, top);
    const minOffset = Math.max(0, bottom - visible);
    let mode = align;
    if (mode === "smart") {
      const near = scrollOffset >= minOffset - viewport && scrollOffset <= maxOffset + viewport;
      mode = near ? "auto" : "center";
    }
    switch (mode) {
      case "start":
        return maxOffset;
      case "end":
        return minOffset;
      case "center": {
        const middle = Math.round(minOffset + (maxOffset - minOffset) / 2);
        /* FixedSizeList snaps to the top when centering would leave less than
           half a viewport above; VariableSizeList doesn't. */
        if (typeof this.host.props.rowHeight !== "function" && middle < Math.ceil(viewport / 2)) {
          return 0;
        }
        return Math.max(0, Math.min(lastOffset, middle));
      }
      default:
        if (scrollOffset >= minOffset && scrollOffset <= maxOffset) return scrollOffset;
        return scrollOffset < minOffset ? minOffset : maxOffset;
    }
  }

  get contentHeight(): number {
    return this.rowTopPosition(this.host.visibleNodesLength) + this.paddingTop + this.paddingBottom;
  }

  get heightPlan(): HeightPlan {
    return resolveTreeHeight({
      height: this.host.props.height,
      maxHeight: this.host.props.maxHeight,
      contentHeight: () => this.contentHeight,
      measured: this.measuredHeight,
    });
  }

  get height(): number {
    const plan = this.heightPlan;
    if (plan.needsMeasure && !this.host.usesDefaultContainer) return DEFAULT_HEIGHT;
    return plan.listHeight;
  }

  /* Variable-height mode renders a VariableSizeList, which caches item
     measurements by index and never invalidates them on its own; the prefix
     sum in rowOffsets is a cache too. Fixed-height mode renders a
     FixedSizeList (no cache, nothing to reset). Callers are about to re-render
     the list, so pass shouldForceUpdate=false: update() runs during render,
     where a forceUpdate would warn about setting state mid-render. */
  dropRowSizes(): void {
    this.rowOffsets = null;
    this.host.resetListCache(0, false);
  }

  /** Records a DOM height measurement; returns whether it changed. */
  setMeasuredHeight(height: number | null): boolean {
    if (this.measuredHeight === height) return false;
    this.measuredHeight = height;
    /* A rowHeight function may read tree.height, the way a userland resize
       observer feeding the height prop through update() always allowed. */
    if (typeof this.host.props.rowHeight === "function") this.dropRowSizes();
    return true;
  }

  redrawList(afterIndex: number = 0): void {
    this.rowOffsets = null;
    /* Only the VariableSizeList (function rowHeight) caches measurements; a
       FixedSizeList has constant heights and nothing to recompute. */
    this.host.resetListCache(Math.max(0, afterIndex));
    this._redrawCount += 1;
    this.redrawListeners.forEach((listener) => listener());
  }

  onRedraw(listener: () => void): () => void {
    this.redrawListeners.add(listener);
    return () => {
      this.redrawListeners.delete(listener);
    };
  }

  /** Lazily-built prefix sum where offsets[i] is the top of row i. */
  private getRowOffsets(): number[] {
    if (this.rowOffsets) return this.rowOffsets;
    const offsets: number[] = [0];
    for (let i = 0; i < this.host.visibleNodesLength; i++) {
      offsets.push(offsets[i] + this.rowHeightAt(i));
    }
    this.rowOffsets = offsets;
    return offsets;
  }
}
