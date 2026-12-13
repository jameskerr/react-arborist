import {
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
import { DataUpdatesContext, DndContext, NodesContext, TreeApiContext } from "../context.js";

import { TreeApi } from "../interfaces/tree-api.js";
import { initialState } from "../state/initial.js";
import { Actions, rootReducer, RootState } from "../state/root-reducer.js";
import { actions as visibility } from "../state/open-slice.js";
import { TreeProps } from "../types/tree-props.js";
import { createObservableRef, TreeDndHost, useStableSensors } from "../dnd/tree-dnd-host.js";

type Props<T> = {
  treeProps: TreeProps<T>;
  imperativeHandle: React.Ref<TreeApi<T> | undefined>;
  children: ReactNode;
};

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

  return (
    <TreeApiContext.Provider value={api}>
      <DataUpdatesContext.Provider value={updateCount.current}>
        <NodesContext.Provider value={state.nodes}>
          <DndContext.Provider value={state.dnd}>
            <TreeDndHost tree={api} treeProps={stableTreeProps}>
              {children}
            </TreeDndHost>
          </DndContext.Provider>
        </NodesContext.Provider>
      </DataUpdatesContext.Provider>
    </TreeApiContext.Provider>
  );
}
