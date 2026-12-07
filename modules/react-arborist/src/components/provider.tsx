import {
  Component,
  ReactNode,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { FixedSizeList, VariableSizeList } from "react-window";
import { createStore, Store } from "redux";
import {
  DndContext as DndKitContext,
  DragCancelEvent,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  MouseSensor,
  SensorDescriptor,
  SensorOptions,
  TouchSensor,
  useDndContext,
  useDndMonitor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { UniqueIdentifier } from "@dnd-kit/core";
import { DataUpdatesContext, DndContext, NodesContext, TreeApiContext } from "../context.js";

import { TreeApi } from "../interfaces/tree-api.js";
import { initialState } from "../state/initial.js";
import { Actions, rootReducer, RootState } from "../state/root-reducer.js";
import { actions as visibility } from "../state/open-slice.js";
import { TreeProps } from "../types/tree-props.js";
import { treeCollisionDetection } from "./collision-detection.js";
import { isOuterDropId, parseNodeDndId } from "../dnd/dnd-ids.js";
import { useDragHandlers } from "../dnd/use-drag-handlers.js";
import { createObservableRef } from "../dnd/outer-drop-hook.js";

type Props<T> = {
  treeProps: TreeProps<T>;
  imperativeHandle: React.Ref<TreeApi<T> | undefined>;
  children: ReactNode;
};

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

/* dnd-kit's defaults announce Space-bar instructions and read raw ids, neither
   of which fits a pointer-only tree. Use the node's data.name (what the default
   renderer shows) and fall back to the id for custom data shapes. */
function nodeName<T>(tree: TreeApi<T>, id: UniqueIdentifier): string {
  if (isOuterDropId(tree.dndId, id, tree.usesExternalDndContext)) return "the end of the list";
  const key = parseNodeDndId(tree.dndId, id, tree.usesExternalDndContext) ?? String(id);
  const data = tree.get(key)?.data;
  if (data && typeof data === "object" && "name" in data) {
    const name = data.name;
    if (typeof name === "string" || typeof name === "number") {
      return String(name);
    }
  }
  return key;
}

function defaultAccessibility<T>(tree: TreeApi<T>): NonNullable<TreeProps<T>["accessibility"]> {
  const name = (id: UniqueIdentifier) => nodeName(tree, id);
  return {
    screenReaderInstructions: {
      draggable: "To pick up a node, press the mouse button and drag it. Press Escape to cancel.",
    },
    announcements: {
      onDragStart: ({ active }) => `Picked up ${name(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over
          ? `${name(active.id)} moved over ${name(over.id)}.`
          : `${name(active.id)} is no longer over a row.`,
      onDragEnd: ({ active, over }) =>
        over ? `Dropped ${name(active.id)} at ${name(over.id)}.` : `Dropped ${name(active.id)}.`,
      onDragCancel: ({ active }) => `Cancelled dragging ${name(active.id)}.`,
    },
  };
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
    () => treeProps.accessibility ?? defaultAccessibility(tree),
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

function useStableSensors(
  sensors: SensorDescriptor<SensorOptions>[] | undefined,
): SensorDescriptor<SensorOptions>[] | undefined {
  const ref = useRef(sensors);
  if (!areSensorsEqual(ref.current, sensors)) {
    ref.current = sensors;
  }
  return ref.current;
}

function areShallowPropsEqual<T>(a: TreeProps<T>, b: TreeProps<T>): boolean {
  const keysA = Object.keys(a) as (keyof TreeProps<T>)[];
  const keysB = Object.keys(b) as (keyof TreeProps<T>)[];
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key]),
  );
}

export function TreeProvider<T>({ treeProps, imperativeHandle, children }: Props<T>) {
  const list = useRef<FixedSizeList | VariableSizeList | null>(null);
  const listEl = useMemo(() => createObservableRef<HTMLDivElement>(), []);
  const stableSensors = useStableSensors(treeProps.sensors);
  const stableTreeProps = useMemo(
    () =>
      stableSensors === treeProps.sensors ? treeProps : { ...treeProps, sensors: stableSensors },
    [treeProps, stableSensors],
  );
  const store = useRef<Store<RootState, Actions>>(
    // @ts-expect-error Redux 5 tightened createStore's PreloadedState generic; rootReducer is typed without it (v4-style).
    createStore(rootReducer, initialState(stableTreeProps)), // Migrate to configureStore to remove this.
  );
  const state = useSyncExternalStore<RootState>(
    store.current.subscribe,
    store.current.getState,
    store.current.getState,
  );

  const reactId = useId();
  const dndId = useRef(stableTreeProps.dndId || reactId).current;

  /* The tree api object is stable. */
  const api = useMemo(() => {
    return new TreeApi<T>(store.current, stableTreeProps, list, listEl, dndId);
  }, []);

  /* Make sure the tree instance stays in sync without a variable-length useMemo dependency array. */
  const updateCount = useRef(0);
  const prevTreePropsRef = useRef<TreeProps<T> | null>(null);
  if (
    !prevTreePropsRef.current ||
    !areShallowPropsEqual(prevTreePropsRef.current, stableTreeProps)
  ) {
    prevTreePropsRef.current = stableTreeProps;
    updateCount.current += 1;
    api.update(stableTreeProps);
  }

  /* Rebuild visible nodes when open state changes, without clobbering
     props set imperatively via api.update(). Bumping updateCount keeps
     DataUpdates consumers (e.g. DefaultContainer) in sync. */
  useMemo(() => {
    updateCount.current += 1;
    api.update(api.props);
  }, [state.nodes.open]);

  /* Drop any hover still waiting for an animation frame. */
  useEffect(
    () => () => {
      api.cancelHover();
      api.clearTypeahead();
    },
    [api],
  );

  /* Expose the tree api */
  useImperativeHandle(imperativeHandle, () => api);

  /* Change selection based on props */
  useEffect(() => {
    if (api.props.selection) {
      api.select(api.props.selection, { focus: false });
    } else {
      api.deselectAll();
    }
  }, [api.props.selection]);

  /* Clear visability for filtered nodes */
  useEffect(() => {
    if (!api.props.searchTerm) {
      store.current.dispatch(visibility.clear(true));
    }
  }, [api.props.searchTerm]);

  const { onDragStart, onDragMove, onDragOver, onDragEnd, onDragCancel } = useDragHandlers(
    api,
    store.current,
  );

  return (
    <TreeApiContext.Provider value={api}>
      <DataUpdatesContext.Provider value={updateCount.current}>
        <NodesContext.Provider value={state.nodes}>
          <DndContext.Provider value={state.dnd}>
            {api.usesExternalDndContext ? (
              <MissingDndContextBoundary>
                <ExternalDndMonitor
                  dndId={api.dndId}
                  onDragStart={onDragStart}
                  onDragMove={onDragMove}
                  onDragOver={onDragOver}
                  onDragEnd={onDragEnd}
                  onDragCancel={onDragCancel}
                >
                  {children}
                </ExternalDndMonitor>
              </MissingDndContextBoundary>
            ) : (
              <StandaloneDndContext
                tree={api}
                treeProps={stableTreeProps}
                onDragStart={onDragStart}
                onDragMove={onDragMove}
                onDragOver={onDragOver}
                onDragEnd={onDragEnd}
                onDragCancel={onDragCancel}
              >
                {children}
              </StandaloneDndContext>
            )}
          </DndContext.Provider>
        </NodesContext.Provider>
      </DataUpdatesContext.Provider>
    </TreeApiContext.Provider>
  );
}
