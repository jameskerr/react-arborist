import { useRef, useState } from "react";
import { NodeRendererProps, Tree, TreeApi } from "react-arborist";
import Link from "next/link";

/* A folder whose children haven't been fetched yet has `children: []`, so the
   tree renders it as openable rather than as a leaf. `loaded` tells an
   unfetched folder apart from one that was fetched and turned out empty. */
type Item = { id: string; name: string; children?: Item[]; loading?: boolean; loaded?: boolean };

type RemoteItem = { id: string; name: string; children?: RemoteItem[] };

/* Stands in for a backend. The client only ever sees one level of it at a time. */
const REMOTE: RemoteItem[] = [
  {
    id: "projects",
    name: "Projects",
    children: [
      {
        id: "projects/arborist",
        name: "arborist",
        children: [
          { id: "projects/arborist/readme", name: "README.md" },
          {
            id: "projects/arborist/src",
            name: "src",
            children: [
              { id: "projects/arborist/src/index", name: "index.ts" },
              { id: "projects/arborist/src/tree", name: "tree.tsx" },
            ],
          },
        ],
      },
      { id: "projects/notes", name: "notes.txt" },
    ],
  },
  {
    id: "photos",
    name: "Photos",
    children: [
      { id: "photos/beach", name: "beach.jpg" },
      { id: "photos/mountain", name: "mountain.jpg" },
      { id: "photos/city", name: "city.jpg" },
    ],
  },
  { id: "empty", name: "Empty Folder", children: [] },
  { id: "todo", name: "todo.txt" },
];

const LATENCY_MS = 1000;

function toClient(item: RemoteItem): Item {
  return item.children ? { id: item.id, name: item.name, children: [] } : item;
}

function findRemote(items: RemoteItem[], id: string): RemoteItem | undefined {
  for (const item of items) {
    if (item.id === id) return item;
    const found = item.children && findRemote(item.children, id);
    if (found) return found;
  }
}

function fetchChildren(id: string): Promise<Item[]> {
  const children = findRemote(REMOTE, id)?.children ?? [];
  return new Promise((resolve) => setTimeout(() => resolve(children.map(toClient)), LATENCY_MS));
}

function update(items: Item[], id: string, changes: Partial<Item>): Item[] {
  return items.map((item) => {
    if (item.id === id) return { ...item, ...changes };
    if (item.children) return { ...item, children: update(item.children, id, changes) };
    return item;
  });
}

export default function LazyLoad() {
  const [data, setData] = useState<Item[]>(() => REMOTE.map(toClient));
  const tree = useRef<TreeApi<Item>>(null);

  async function load(id: string) {
    setData((items) => update(items, id, { loading: true }));
    const children = await fetchChildren(id);
    setData((items) => update(items, id, { children, loading: false, loaded: true }));
  }

  /* onToggle fires for clicks and for keyboard opens (arrow right, space)
     alike, after the open state has changed. */
  function onToggle(id: string) {
    const node = tree.current?.get(id);
    if (!node || !node.isOpen || node.data.loaded || node.data.loading) return;
    load(id);
  }

  return (
    <div style={{ padding: 24, fontFamily: "sans-serif", maxWidth: 720 }}>
      <h1>Load Children on Demand</h1>
      <p>
        Each folder fetches its children the first time it opens, from a fake server with a{" "}
        {LATENCY_MS / 1000}-second delay. Open a folder, close it, and open it again: the second
        time there&apos;s no fetch.
      </p>
      <p>
        The tree is controlled through the <code>data</code> prop. A folder that hasn&apos;t loaded
        has <code>children: []</code>, so it can be opened. Its <code>onToggle</code> handler
        fetches the children and writes them into <code>data</code>. Open state is kept by id, so
        the folder stays open when the new data arrives.
      </p>
      <div data-cy="lazy-tree" style={box}>
        <Tree
          ref={tree}
          data={data}
          openByDefault={false}
          disableDrag
          disableEdit
          width="100%"
          height={360}
          rowHeight={ROW_HEIGHT}
          indent={20}
          onToggle={onToggle}
        >
          {Node}
        </Tree>
      </div>

      <p style={{ marginTop: 24 }}>
        <Link href="/">Back to Demos</Link>
      </p>
    </div>
  );
}

const ROW_HEIGHT = 28;

const box = {
  width: 360,
  outline: "1px solid #ccc",
  borderRadius: 4,
};

function Node({ node, style }: NodeRendererProps<Item>) {
  const isEmpty = node.isOpen && node.data.loaded && node.children?.length === 0;
  return (
    <div
      style={{
        ...style,
        height: "100%",
        display: "flex",
        alignItems: "center",
        paddingLeft: Number(style.paddingLeft ?? 0) + 8,
        fontSize: 14,
        background: node.isSelected ? "#e0ecff" : undefined,
        color: node.isSelected ? "#111" : undefined,
        cursor: "pointer",
      }}
      onClick={() => node.isInternal && node.toggle()}
    >
      {node.isInternal ? (node.isOpen ? "📂" : "📁") : "📄"}
      <span style={{ marginLeft: 6 }}>{node.data.name}</span>
      {node.data.loading && (
        <span data-cy="loading" style={{ marginLeft: 8, opacity: 0.7 }}>
          Loading…
        </span>
      )}
      {isEmpty && <span style={{ marginLeft: 8, opacity: 0.7 }}>(empty)</span>}
    </div>
  );
}
