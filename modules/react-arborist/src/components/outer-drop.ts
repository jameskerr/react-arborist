import { createElement, ReactElement } from "react";
import { OuterDropRefContext, useOuterDrop } from "../dnd/outer-drop-hook.js";

export function OuterDrop(props: { children: ReactElement }) {
  const outerRef = useOuterDrop();
  return createElement(OuterDropRefContext.Provider, { value: outerRef }, props.children);
}
