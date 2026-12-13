import type { NodeApi } from "./interfaces/node-api.js";
import type { TreeApi } from "./interfaces/tree-api.js";

export function bound(n: number, min: number, max: number) {
  return Math.max(Math.min(n, max), min);
}

export function isItem(node: NodeApi<any> | null) {
  return node && node.isLeaf;
}

export function isClosed(node: NodeApi<any> | null) {
  return node && node.isInternal && !node.isOpen;
}

export function isOpenWithEmptyChildren(node: NodeApi<any> | null) {
  return node && node.isOpen && !node.children?.length;
}

/**
 * Is first param a descendant of the second param
 */
export const isDescendant = (a: NodeApi<any>, b: NodeApi<any>) => {
  let n: NodeApi<any> | null = a;
  while (n) {
    if (n.id === b.id) return true;
    n = n.parent;
  }
  return false;
};

export const indexOf = (node: NodeApi<any>) => {
  if (!node.parent) throw Error("Node does not have a parent");
  return node.parent.children!.findIndex((c) => c.id === node.id);
};

export function noop() {}

/* Ignores inherited keys, so an id like "toString" doesn't resolve to an Object.prototype method. */
export function getOwn<V>(map: { [key: string]: V }, key: string): V | undefined {
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined;
}

/* Assigning "__proto__" would set the prototype instead of adding a key. */
export function setOwn<V>(map: { [key: string]: V }, key: string, value: V) {
  if (key === "__proto__") {
    Object.defineProperty(map, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    map[key] = value;
  }
}

export function dfs<T>(node: NodeApi<T>, id: string): NodeApi<T> | null {
  if (!node) return null;
  if (node.id === id) return node;
  if (node.children) {
    for (let child of node.children) {
      const result = dfs(child, id);
      if (result) return result;
    }
  }
  return null;
}

export function walk(node: NodeApi<any>, fn: (node: NodeApi<any>) => void): void {
  fn(node);
  if (node.children) {
    for (let child of node.children) {
      walk(child, fn);
    }
  }
}

export function focusNextElement(target: HTMLElement) {
  const elements = getFocusable(target);

  let next: HTMLElement;
  for (let i = 0; i < elements.length; ++i) {
    const item = elements[i];
    if (item === target) {
      next = nextItem(elements, i);
      break;
    }
  }

  // @ts-ignore ??
  next?.focus();
}

export function focusPrevElement(target: HTMLElement) {
  const elements = getFocusable(target);
  let next: HTMLElement;
  for (let i = 0; i < elements.length; ++i) {
    const item = elements[i];
    if (item === target) {
      next = prevItem(elements, i);
      break;
    }
  }
  // @ts-ignore
  next?.focus();
}

function nextItem(list: HTMLElement[], index: number) {
  if (index + 1 < list.length) {
    return list[index + 1] as HTMLElement;
  } else {
    return list[0] as HTMLElement;
  }
}

function prevItem(list: HTMLElement[], index: number) {
  if (index - 1 >= 0) {
    return list[index - 1];
  } else {
    return list[list.length - 1];
  }
}

function getFocusable(target: HTMLElement) {
  return Array.from(
    document.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled]), details:not([disabled]), summary:not(:disabled)',
    ),
  ).filter((e) => e === target || !target.contains(e)) as HTMLElement[];
}

export function access<T = boolean>(obj: any, accessor: string | boolean | Function): T {
  if (typeof accessor === "boolean") return accessor as unknown as T;
  if (typeof accessor === "string") return obj[accessor] as T;
  return accessor(obj) as T;
}

export function mergeRefs(...refs: any) {
  return (instance: any) => {
    refs.forEach((ref: any) => {
      if (typeof ref === "function") {
        ref(instance);
      } else if (ref != null) {
        ref.current = instance;
      }
    });
  };
}

export function safeRun<T extends (...args: any[]) => any>(
  fn: T | undefined,
  ...args: Parameters<T>
) {
  if (fn) return fn(...args);
}

export const WAIT_FOR_TRIES = 100;
export const WAIT_FOR_INTERVAL_MS = 10;

export function waitFor(fn: () => boolean) {
  return new Promise<void>((resolve, reject) => {
    let tries = 0;
    function check() {
      if (fn()) return resolve();
      if (++tries >= WAIT_FOR_TRIES) return reject();
      setTimeout(check, WAIT_FOR_INTERVAL_MS);
    }
    check();
  });
}

export function getInsertIndex(tree: TreeApi<any>) {
  const focus = tree.focusedNode;
  if (!focus) return tree.root.children?.length ?? 0;
  if (focus.isOpen) return 0;
  if (focus.parent) return focus.childIndex + 1;
  return 0;
}

export type TreeLineChars = {
  last: string;
  middle: string;
  pipe: string;
  blank: string;
};

const defaultTreeLineChars: TreeLineChars = {
  last: "└ ",
  middle: "├ ",
  pipe: "│ ",
  blank: "\u3000 ",
};

/**
 * Generate a tree-line prefix string for a node.
 *
 * Returns characters like `├ `, `└ `, `│` that visually connect
 * parent and child nodes, similar to the Unix `tree` command.
 *
 * **Styling note:** The prefix uses Box Drawing characters (`│`, `├`, `└`)
 * which require a monospace font for correct alignment. Wrap the prefix
 * in a `<span>` with `fontFamily: "monospace"` and use a consistent
 * `fontSize` (e.g. 14–16px). Inherited `line-height` or `font-size`
 * from parent elements can cause misalignment.
 *
 * @example Basic usage
 * ```tsx
 * function MyNode({ node, style }: NodeRendererProps<MyData>) {
 *   return (
 *     <div style={style}>
 *       <span style={{ fontFamily: "monospace", fontSize: 14 }}>
 *         {getTreeLinePrefix(node)}
 *       </span>
 *       {node.data.name}
 *     </div>
 *   );
 * }
 * ```
 *
 * @example With folder/file icons
 * ```tsx
 * function MyNode({ node, style }: NodeRendererProps<MyData>) {
 *   const icon = node.isLeaf ? "📄" : node.isOpen ? "📂" : "📁";
 *   return (
 *     <div style={style}>
 *       <span style={{ fontFamily: "monospace", fontSize: 16 }}>
 *         {getTreeLinePrefix(node)}
 *       </span>
 *       {icon} {node.data.name}
 *     </div>
 *   );
 * }
 * ```
 *
 * @example Custom characters
 * ```tsx
 * // ASCII-only style
 * getTreeLinePrefix(node, { last: "`- ", middle: "|- ", pipe: "|", blank: "  " })
 * ```
 */
export function getTreeLinePrefix(node: NodeApi<any>, chars: Partial<TreeLineChars> = {}): string {
  const c = { ...defaultTreeLineChars, ...chars };
  if (node.level === 0) return "";

  const isLast = node.nextSibling === null;
  let prefix = isLast ? c.last : c.middle;

  let ancestor = node.parent;
  while (ancestor && ancestor.level > 0) {
    const isAncestorLast = ancestor.nextSibling === null;
    prefix = (isAncestorLast ? c.blank : c.pipe) + prefix;
    ancestor = ancestor.parent;
  }

  return prefix;
}

export function getInsertParentId(tree: TreeApi<any>) {
  const focus = tree.focusedNode;
  if (!focus) return null;
  if (focus.isOpen) return focus.id;
  if (focus.parent && !focus.parent.isRoot) return focus.parent.id;
  return null;
}
