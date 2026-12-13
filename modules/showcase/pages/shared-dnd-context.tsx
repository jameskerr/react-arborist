import { useState } from "react";
import {
  DndContext,
  DragEndEvent,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import Link from "next/link";
import {
  adjustMoveIndex,
  MoveHandler,
  NodeRendererProps,
  Tree,
  treeAccessibility,
  treeCollisionDetection,
} from "react-arborist";
import styles from "../styles/shared-dnd-context.module.css";

type TaskItem = { id: string; name: string; children?: TaskItem[] };
type ArchivedItem = { source: string; id: string; name: string };

const MOUSE_SENSOR_OPTIONS = {
  activationConstraint: { distance: 5 },
};

const TOUCH_SENSOR_OPTIONS = {
  activationConstraint: { delay: 250, tolerance: 5 },
};

/* Both trees intentionally share IDs "1", "2", and "3" to verify per-tree
   ID namespacing and event isolation inside one shared <DndContext>. */
const initialBacklog: TaskItem[] = [
  { id: "1", name: "Audit keyboard focus" },
  { id: "2", name: "Publish release notes" },
  { id: "3", name: "Triage bug reports" },
];

const initialSprint: TaskItem[] = [
  { id: "1", name: "External DndContext support" },
  { id: "2", name: "Docs polish" },
  { id: "3", name: "Release candidate QA" },
];

export default function SharedDndContextDemo() {
  const [backlog, setBacklog] = useState(initialBacklog);
  const [sprint, setSprint] = useState(initialSprint);
  const [archived, setArchived] = useState<ArchivedItem[]>([]);

  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE_SENSOR_OPTIONS),
    useSensor(TouchSensor, TOUCH_SENSOR_OPTIONS),
  );

  const onMoveBacklog: MoveHandler<TaskItem> = ({ dragIds, parentId, index }) => {
    setBacklog((prev) => moveItems(prev, dragIds, parentId, index));
  };

  const onMoveSprint: MoveHandler<TaskItem> = ({ dragIds, parentId, index }) => {
    setSprint((prev) => moveItems(prev, dragIds, parentId, index));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (event.over?.id !== "archive") return;
    const activeData = event.active.data.current as
      | { treeId?: string; id?: string; dragIds?: string[]; data?: TaskItem }
      | undefined;
    if (!activeData?.id) return;

    /* dragIds is the whole selection when the grabbed row is selected, so every
       dragged row is archived, not just the one under the pointer. */
    const { treeId, id, dragIds = [id] } = activeData;
    const archive = (
      items: TaskItem[],
      setItems: (update: (prev: TaskItem[]) => TaskItem[]) => void,
      source: string,
    ) => {
      const picked = dragIds.flatMap((dragId) => find(items, dragId) ?? []);
      setItems((prev) => dragIds.reduce((rest, dragId) => removeItem(rest, dragId), prev));
      setArchived((prev) => [
        ...prev,
        ...picked.map((item) => ({ source, id: item.id, name: item.name })),
      ]);
    };
    if (treeId === "backlog") archive(backlog, setBacklog, "Backlog");
    else if (treeId === "sprint") archive(sprint, setSprint, "Sprint");
  };

  return (
    <div className={styles.page}>
      <h1>Shared DndContext</h1>
      <p>
        Two independent trees with overlapping node IDs (<code>&quot;1&quot;</code>,{" "}
        <code>&quot;2&quot;</code>, <code>&quot;3&quot;</code>) and an external droppable zone share
        a single parent{" "}
        <code>
          &lt;DndContext collisionDetection=&#123;treeCollisionDetection&#125;
          accessibility=&#123;treeAccessibility&#125;&gt;
        </code>
        . Each tree sets <code>externalDndContext</code> and a readable <code>dndId</code>.
      </p>

      <DndContext
        sensors={sensors}
        accessibility={treeAccessibility}
        collisionDetection={treeCollisionDetection}
        onDragEnd={handleDragEnd}
      >
        <div className={styles.layout}>
          <div className={styles.panel} data-testid="backlog-panel">
            <h2>Backlog</h2>
            <Tree
              dndId="backlog"
              data={backlog}
              onMove={onMoveBacklog}
              externalDndContext
              width={280}
              height={220}
              indent={20}
              rowHeight={32}
              className={styles.tree}
            >
              {TaskNode}
            </Tree>
          </div>

          <div className={styles.panel} data-testid="sprint-panel">
            <h2>Sprint</h2>
            <Tree
              dndId="sprint"
              data={sprint}
              onMove={onMoveSprint}
              externalDndContext
              width={280}
              height={220}
              indent={20}
              rowHeight={32}
              className={styles.tree}
            >
              {TaskNode}
            </Tree>
          </div>

          <ArchiveDropZone items={archived} />
        </div>
      </DndContext>

      <p>
        <Link href="/">Back to Demos</Link>
      </p>
    </div>
  );
}

function TaskNode({ node, style, dragHandle }: NodeRendererProps<TaskItem>) {
  return (
    <div
      ref={dragHandle}
      style={style}
      className={styles.node}
      data-selected={node.isSelected || undefined}
    >
      <span className={styles.icon}>📋</span>
      <span>{node.data.name}</span>
      <span className={styles.idBadge}>#{node.id}</span>
    </div>
  );
}

function ArchiveDropZone({ items }: { items: ArchivedItem[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: "archive" });
  return (
    <div ref={setNodeRef} className={styles.archive} data-over={isOver} data-testid="archive-zone">
      <h2>Archive</h2>
      {items.length === 0 ? (
        <p className={styles.hint}>Drop a tree item here</p>
      ) : (
        <ul className={styles.archiveList} data-testid="archive-list">
          {items.map((item, i) => (
            <li key={`${item.source}:${item.id}:${i}`}>
              {item.name} ({item.source} #{item.id})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function removeItem(items: TaskItem[], targetId: string): TaskItem[] {
  const next: TaskItem[] = [];
  for (const item of items) {
    if (item.id === targetId) continue;
    next.push(item.children ? { ...item, children: removeItem(item.children, targetId) } : item);
  }
  return next;
}

function moveItems(
  data: TaskItem[],
  dragIds: string[],
  parentId: string | null,
  index: number,
): TaskItem[] {
  const siblings = parentId ? (find(data, parentId)?.children ?? []) : data;
  const to = adjustMoveIndex({ index, dragIds, siblingIds: siblings.map((s) => s.id) });

  const dragged: TaskItem[] = [];
  const remove = (items: TaskItem[]): TaskItem[] => {
    const kept: TaskItem[] = [];
    for (const item of items) {
      if (dragIds.includes(item.id)) dragged.push(item);
      else kept.push(item.children ? { ...item, children: remove(item.children) } : item);
    }
    return kept;
  };

  const insert = (items: TaskItem[]): TaskItem[] =>
    items.map((item) => {
      if (!item.children) return item;
      const children = insert(item.children);
      if (item.id === parentId) children.splice(to, 0, ...dragged);
      return { ...item, children };
    });

  const rest = remove(data);
  if (parentId === null) {
    rest.splice(to, 0, ...dragged);
    return rest;
  }
  return insert(rest);
}

function find(items: TaskItem[], id: string): TaskItem | undefined {
  for (const item of items) {
    if (item.id === id) return item;
    const found = item.children && find(item.children, id);
    if (found) return found;
  }
}
