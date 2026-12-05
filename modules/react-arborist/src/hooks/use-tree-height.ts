import { MutableRefObject, useEffect, useLayoutEffect, useReducer, useRef } from "react";
/* Type-only: tree-api imports resolveTreeHeight from here, so keep this module
   free of a runtime dependency back on it. */
import type { TreeApi } from "../interfaces/tree-api.js";

/** The height a tree falls back to when nothing else determines one. */
export const DEFAULT_HEIGHT = 500;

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

type Args = {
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
export function resolveTreeHeight(args: Args): HeightPlan {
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

/* Layout effects don't run on the server, where React warns about them. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Resolve the tree's height, measuring the element when the height prop is a
 * CSS value. Returns the ref to attach to the tree element along with the plan
 * for rendering it. The measurement is stored on the tree, where tree.height
 * reads it.
 */
export function useTreeHeight<T>(tree: TreeApi<T>): {
  ref: MutableRefObject<HTMLDivElement | null>;
  plan: HeightPlan;
} {
  const ref = useRef<HTMLDivElement | null>(null);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const checked = useRef(false);
  const plan = tree.heightPlan;

  const { needsMeasure, cssHeight, cssMaxHeight } = plan;
  useIsomorphicLayoutEffect(() => {
    if (!needsMeasure) {
      tree.setMeasuredHeight(null);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const height = contentBoxHeight(el);
      /* Only the first measurement of a laid-out tree says anything about the
         setup. A 0 after that is a viewport or parent passing through 0, and a
         tree under display: none measures 0 until it's shown. */
      const first = !checked.current && isLaidOut(el);
      if (first) checked.current = true;
      if (first && height === 0 && typeof cssHeight === "string" && cssHeight.includes("%")) {
        console.warn(
          `react-arborist: the tree measured 0px tall with height=${JSON.stringify(
            tree.props.height,
          )}, so it renders no rows. A percentage height needs a parent with a definite height; in a flex column, give the parent flex: 1 and min-height: 0.`,
        );
      }
      if (tree.setMeasuredHeight(height)) rerender();
    };
    /* Measure in a layout effect so the corrected height paints in the same
       frame the tree mounts in; the observer only reports later changes. */
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tree, needsMeasure, cssHeight, cssMaxHeight]);

  /* A tree sized by its rows has to re-render when the row heights change out
     from under it, which is what redrawList() announces. Nothing else does:
     redrawList only force-updates the list itself. Rows' layout effects run
     before this one, so a redraw from a row's mount is caught by comparing
     against the count this render saw. */
  const redrawsSeen = tree.redrawCount;
  useIsomorphicLayoutEffect(() => {
    if (!plan.sizedByContent) return;
    if (tree.redrawCount !== redrawsSeen) rerender();
    return tree.onRedraw(rerender);
  }, [tree, plan.sizedByContent]);

  return { ref, plan };
}

/* The height of the element's content box, which is what the list fills.
   Computed style keeps the fraction that clientHeight rounds away, so a
   333.5px element gets a 333px list rather than a 334px one that overflows. */
function contentBoxHeight(el: HTMLElement): number {
  const style = getComputedStyle(el);
  let height = parseFloat(style.height);
  if (Number.isNaN(height)) return el.clientHeight;
  if (style.boxSizing === "border-box") {
    height -= ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce(
      (sum, key) => sum + (parseFloat(style[key as any]) || 0),
      0,
    );
  }
  return Math.max(0, Math.floor(height));
}

/* An element under display: none measures 0 as well, but that's a hidden tab,
   not a mistake. */
function isLaidOut(el: HTMLElement) {
  return el.getClientRects().length > 0;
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
 * string. "400" is not valid CSS — the browser drops it, leaving the tree with
 * no height at all — but it is what a config value, a query param or String(n)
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
