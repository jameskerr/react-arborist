import { Component, MutableRefObject, ReactNode, useEffect, useId, useMemo, useRef } from "react";
import {
  DndContext as DndKitContext,
  DragCancelEvent,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  MouseSensor,
  SensorDescriptor,
  SensorOptions,
  TouchSensor,
  useDndContext,
  useDndMonitor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useNodesContext } from "../context.js";
import type { TreeApi } from "../interfaces/tree-api.js";
import type { TreeProps } from "../types/tree-props.js";
import { treeCollisionDetection } from "../components/collision-detection.js";
import { DefaultDragPreview } from "../components/default-drag-preview.js";
import { createOuterDroppable, createTreeAccessibility, parseNodeDndId } from "./dnd-protocol.js";
import { useDragHandlers } from "./use-drag-handlers.js";

const MOUSE_SENSOR_OPTIONS = {
  activationConstraint: {
    distance: 5,
  },
};

/* Touch needs a delay rather than a distance: a distance constraint would
   start dragging as soon as the finger moves, which fights the list scrolling.
   Holding still for a moment drags, swiping scrolls. */
const TOUCH_SENSOR_OPTIONS = {
  activationConstraint: {
    delay: 250,
    tolerance: 5,
  },
};

type Listener<T> = (value: T | null) => void;
const refListeners = new WeakMap<MutableRefObject<unknown>, Set<Listener<unknown>>>();

/** Creates a MutableRefObject whose `.current` writes notify subscribers synchronously. */
export function createObservableRef<T>(initialValue: T | null = null): MutableRefObject<T | null> {
  let current = initialValue;
  const listeners = new Set<Listener<T>>();
  const ref = {} as MutableRefObject<T | null>;

  Object.defineProperty(ref, "current", {
    enumerable: true,
    configurable: true,
    get: () => current,
    set: (next: T | null) => {
      if (next === current) return;
      current = next;
      for (const listener of listeners) {
        listener(next);
      }
    },
  });

  refListeners.set(ref, listeners as Set<Listener<unknown>>);
  return ref;
}

function subscribeRef<T>(ref: MutableRefObject<T | null>, listener: Listener<T>): () => void {
  const listeners = refListeners.get(ref) as Set<Listener<T>> | undefined;
  if (!listeners) return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function areOptionsEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => areOptionsEqual(item, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(
      (key) => Object.prototype.hasOwnProperty.call(b, key) && areOptionsEqual(a[key], b[key]),
    );
  }
  return false;
}

function areSensorsEqual(
  prev: SensorDescriptor<SensorOptions>[] | undefined,
  next: SensorDescriptor<SensorOptions>[] | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next || prev.length !== next.length) return false;
  return prev.every(
    (desc, i) => desc.sensor === next[i].sensor && areOptionsEqual(desc.options, next[i].options),
  );
}

/** Stabilize inline sensor descriptors across parent re-renders unless their
 * sensor constructors or options structurally change. */
export function useStableSensors(
  sensors: SensorDescriptor<SensorOptions>[] | undefined,
): SensorDescriptor<SensorOptions>[] | undefined {
  const ref = useRef(sensors);
  if (!areSensorsEqual(ref.current, sensors)) {
    ref.current = sensors;
  }
  return ref.current;
}

function OuterDropBinding<T>({ tree }: { tree: TreeApi<T> }) {
  const { setNodeRef } = useDroppable(createOuterDroppable(tree));

  /* Subscribe to tree.listEl writes so default Fixed/Variable lists, late-mounted
     containers, and custom renderContainers that swap tree.listEl internally all
     keep the outer droppable registered on the live DOM node. */
  useEffect(() => {
    const ref = tree.listEl;
    setNodeRef(ref.current);
    const unsubscribe = subscribeRef(ref, setNodeRef);
    return () => {
      unsubscribe();
      setNodeRef(null);
    };
  }, [tree, setNodeRef]);

  return null;
}

function DragOverlayHost<T>({ tree }: { tree: TreeApi<T> }) {
  const nodes = useNodesContext();
  const { active } = useDndContext();
  const id = active ? parseNodeDndId(tree, active.id) : null;
  const selected = nodes.drag.selectedIds;
  const dragIds = useMemo(() => (selected.length > 0 ? selected : id ? [id] : []), [selected, id]);

  const DragPreview = tree.props.renderDragPreview || DefaultDragPreview;
  /* useDndContext() returns a new collisions array on every pointer move, so
     this component re-renders continuously during a drag. Memoising the
     element keeps the preview (and a consumer's renderDragPreview) from doing
     the same. */
  const preview = useMemo(
    () => (id ? <DragPreview id={id} dragIds={dragIds} isDragging={true} /> : null),
    [DragPreview, id, dragIds],
  );

  /* Mount DragOverlay only when this tree owns the active drag so sibling
     trees or external draggables in a shared DndContext never mirror it. */
  if (!id) return null;
  return <DragOverlay dropAnimation={null}>{preview}</DragOverlay>;
}

function StandaloneDndContext<T>({
  tree,
  treeProps,
  children,
  onDragStart,
  onDragMove,
  onDragOver,
  onDragEnd,
  onDragCancel,
}: {
  tree: TreeApi<T>;
  treeProps: TreeProps<T>;
  children: ReactNode;
  onDragStart: (e: DragStartEvent) => void;
  onDragMove: (e: DragMoveEvent) => void;
  onDragOver: (e: DragOverEvent) => void;
  onDragEnd: (e: DragEndEvent) => void;
  onDragCancel: (e: DragCancelEvent) => void;
}) {
  /* Mouse drags start after a short move; touch drags start on a press and
     hold. dnd-kit's KeyboardSensor is deliberately excluded: it would start a
     drag on Space or Enter, which the tree already uses to toggle, select, and
     rename nodes. */
  const defaultSensors = useSensors(
    useSensor(MouseSensor, MOUSE_SENSOR_OPTIONS),
    useSensor(TouchSensor, TOUCH_SENSOR_OPTIONS),
  );

  /* dnd-kit derives DOM ids (aria-describedby, the live region) from this id, so
     it has to be unique per rendered context. dndId only has to be unique within a
     shared context, and may contain characters that are invalid in an id. */
  const contextId = useId();
  const sensors = treeProps.sensors ?? defaultSensors;
  const accessibility = useMemo(
    () => treeProps.accessibility ?? createTreeAccessibility(tree),
    [treeProps.accessibility, tree],
  );

  return (
    <DndKitContext
      id={contextId}
      sensors={sensors}
      accessibility={accessibility}
      collisionDetection={treeCollisionDetection}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      {children}
    </DndKitContext>
  );
}

/* Trees registered per shared <DndContext>, keyed by that context's (stable)
   draggableNodes map, so the same dndId in two separate contexts is fine. */
const dndIdsByContext = new WeakMap<object, Map<string, number>>();

/* dnd-kit's useDndMonitor throws a generic message from an effect when there is
   no <DndContext>, which never mentions the prop that caused it. */
class MissingDndContextBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (/useDndMonitor must be used/.test(error.message)) {
      throw new Error(
        "react-arborist: <Tree externalDndContext> must be rendered inside a @dnd-kit <DndContext>. Wrap the tree in a <DndContext>, or remove the externalDndContext prop.",
      );
    }
    throw error;
  }
}

function ExternalDndMonitor({
  dndId,
  children,
  onDragStart,
  onDragMove,
  onDragOver,
  onDragEnd,
  onDragCancel,
}: {
  dndId: string;
  children: ReactNode;
  onDragStart: (e: DragStartEvent) => void;
  onDragMove: (e: DragMoveEvent) => void;
  onDragOver: (e: DragOverEvent) => void;
  onDragEnd: (e: DragEndEvent) => void;
  onDragCancel: (e: DragCancelEvent) => void;
}) {
  const { draggableNodes } = useDndContext();
  useEffect(() => {
    const ids = dndIdsByContext.get(draggableNodes) ?? new Map<string, number>();
    dndIdsByContext.set(draggableNodes, ids);
    const count = (ids.get(dndId) ?? 0) + 1;
    ids.set(dndId, count);
    if (count > 1) {
      console.warn(
        `react-arborist: more than one <Tree externalDndContext> in this <DndContext> uses dndId=${JSON.stringify(dndId)}. Their draggable and droppable ids collide, so give each tree a unique dndId.`,
      );
    }
    return () => {
      ids.set(dndId, (ids.get(dndId) ?? 1) - 1);
    };
  }, [draggableNodes, dndId]);
  const monitor = useMemo(
    () => ({ onDragStart, onDragMove, onDragOver, onDragEnd, onDragCancel }),
    [onDragStart, onDragMove, onDragOver, onDragEnd, onDragCancel],
  );
  useDndMonitor(monitor);
  return <>{children}</>;
}

/** Host all tree-level @dnd-kit wiring (standalone context vs external monitor,
 * outer list droppable binding, drag lifecycle handlers, and DragOverlay). */
export function TreeDndHost<T>({
  tree,
  treeProps,
  children,
}: {
  tree: TreeApi<T>;
  treeProps: TreeProps<T>;
  children: ReactNode;
}) {
  const { onDragStart, onDragMove, onDragOver, onDragEnd, onDragCancel } = useDragHandlers(tree);
  const content = (
    <>
      <OuterDropBinding tree={tree} />
      {children}
      <DragOverlayHost tree={tree} />
    </>
  );

  return tree.usesExternalDndContext ? (
    <MissingDndContextBoundary>
      <ExternalDndMonitor
        dndId={tree.dndId}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        {content}
      </ExternalDndMonitor>
    </MissingDndContextBoundary>
  ) : (
    <StandaloneDndContext
      tree={tree}
      treeProps={treeProps}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      {content}
    </StandaloneDndContext>
  );
}
