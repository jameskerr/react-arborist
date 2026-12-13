import { MutableRefObject, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { HeightPlan, TreeLayout } from "../layout/tree-layout.js";

/* Layout effects don't run on the server, where React warns about them. */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Resolve the tree's height, measuring the element when the height prop is a
 * CSS value. Returns the ref to attach to the tree element along with the plan
 * for rendering it. The measurement is stored on the layout, where tree.height
 * reads it.
 */
export function useTreeHeight<T>(layout: TreeLayout<T>): {
  ref: MutableRefObject<HTMLDivElement | null>;
  plan: HeightPlan;
} {
  const ref = useRef<HTMLDivElement | null>(null);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const checked = useRef(false);
  const plan = layout.heightPlan;

  const { needsMeasure, cssHeight, cssMaxHeight } = plan;
  useIsomorphicLayoutEffect(() => {
    if (!needsMeasure) {
      layout.setMeasuredHeight(null);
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
            layout.heightProp,
          )}, so it renders no rows. A percentage height needs a parent with a definite height; in a flex column, give the parent flex: 1 and min-height: 0.`,
        );
      }
      if (layout.setMeasuredHeight(height)) rerender();
    };
    /* Measure in a layout effect so the corrected height paints in the same
       frame the tree mounts in; the observer only reports later changes. */
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, [layout, needsMeasure, cssHeight, cssMaxHeight]);

  /* A tree sized by its rows has to re-render when the row heights change out
     from under it, which is what redrawList() announces. Nothing else does:
     redrawList only force-updates the list itself. Rows' layout effects run
     before this one, so a redraw from a row's mount is caught by comparing
     against the count this render saw. */
  const redrawsSeen = layout.redrawCount;
  useIsomorphicLayoutEffect(() => {
    if (!plan.sizedByContent) return;
    if (layout.redrawCount !== redrawsSeen) rerender();
    return layout.onRedraw(rerender);
  }, [layout, plan.sizedByContent]);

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
