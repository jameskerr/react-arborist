![Logo](https://user-images.githubusercontent.com/3460638/161630636-3512fe81-41c2-4ee5-8f7e-adaad07033b6.svg)

<h1>React Arborist</h1>

[See the Demos](https://react-arborist.netlify.app/)

The tree view is ubiquitous in software applications. This library provides the React ecosystem with a complete solution to build the equivalent of a VSCode sidebar, Mac Finder, Windows Explorer, or Sketch/Figma layers panel.

Here is a Gmail sidebar clone built with react-arborist.

<img src="https://user-images.githubusercontent.com/3460638/197306119-59fe59e6-50ae-4bc2-8cb9-3faa2bc52cd2.gif" width="270px" alt="Gmail sidebar clone built with react-arborist" />

## Features

- Drag and drop sorting
- Open/close folders
- Inline renaming
- Virtualized rendering
- Custom styling
- Keyboard navigation
- Aria attributes
- Tree filtering
- Selection synchronization
- Callbacks (onScroll, onActivate, onSelect)
- Controlled or uncontrolled trees

## Installation

```bash
npm install react-arborist @dnd-kit/core
```

```bash
yarn add react-arborist @dnd-kit/core
```

```bash
pnpm add react-arborist react-dnd react-dnd-html5-backend
```

## Examples

Assume our data is this:

```js
const data = [
  { id: "1", name: "Unread" },
  { id: "2", name: "Threads" },
  {
    id: "3",
    name: "Chat Rooms",
    children: [
      { id: "c1", name: "General" },
      { id: "c2", name: "Random" },
      { id: "c3", name: "Open Source Projects" },
    ],
  },
  {
    id: "4",
    name: "Direct Messages",
    children: [
      { id: "d1", name: "Alice" },
      { id: "d2", name: "Bob" },
      { id: "d3", name: "Charlie" },
    ],
  },
];
```

### The Simplest Tree

Use all the defaults. The _initialData_ prop makes the tree an uncontrolled component. Create, move, rename, and delete will be handled internally.

```jsx
import { Tree } from 'react-arborist';

function App() {
  return <Tree initialData={data} />;
}
```

<img width="214" alt="image" src="https://user-images.githubusercontent.com/3460638/198098015-d7dc6400-6391-4094-9f66-0f56a99433e9.png">

[Demo](https://codesandbox.io/s/the-simplest-tree-7tbedw)

### Customize the Appearance

We provide our own dimensions and our own `Node` component.

```jsx
function App() {
  return (
    <Tree
      initialData={data}
      openByDefault={false}
      width={600}
      height={1000}
      indent={24}
      rowHeight={36}
      overscanCount={1}
      paddingTop={30}
      paddingBottom={10}
      padding={25 /* sets both */}
    >
      {Node}
    </Tree>
  );
}

function Node({ node, style, dragHandle }) {
  /* This node instance can do many things. See the API reference. */
  return (
    <div style={style} ref={dragHandle}>
      {node.isLeaf ? "🍁" : "🗀"}
      {node.data.name}
    </div>
  );
}
```

<img width="166" alt="image" src="https://user-images.githubusercontent.com/3460638/198100281-594a492d-2ea0-4ff0-883d-1dd79dbb5acd.png">

[Demo](https://codesandbox.io/s/customize-appearance-f4g15v?file=/src/App.tsx)

### Control the Tree data

Here we use the _data_ prop to make the tree a controlled component. We must handle all the data modifications ourselves using the props below.

```jsx
function App() {
  /* Handle the data modifications outside the tree component */
  const onCreate = ({ parentId, index, type }) => {};
  const onRename = ({ id, name }) => {};
  const onMove = ({ dragIds, parentId, index }) => {};
  const onDelete = ({ ids }) => {};

  return (
    <Tree
      data={data}
      onCreate={onCreate}
      onRename={onRename}
      onMove={onMove}
      onDelete={onDelete}
    />
  );
}
```

#### The `onMove` index

`onMove`'s `index` is a **pre-removal slot**: it counts positions in the destination parent's child list _as shown on screen_, with the dragged rows still in place. If your handler removes the dragged rows before inserting them — the natural way to reorder an array — every dragged row that started before the drop slot shifts your target one place to the left, so dragging a row to just below itself would jump it past its neighbor (issue [#247](https://github.com/jameskerr/react-arborist/issues/247)).

`SimpleTree` / `useSimpleTree` insert before removing, so they need no adjustment. If you manage the data yourself, use the exported `adjustMoveIndex` helper:

```jsx
import { adjustMoveIndex } from "react-arborist";

const onMove = ({ dragIds, index }) => {
  const to = adjustMoveIndex({ index, dragIds, siblingIds: data.map((d) => d.id) });
  const dragged = data.filter((d) => dragIds.includes(d.id));
  const rest = data.filter((d) => !dragIds.includes(d.id));
  rest.splice(to, 0, ...dragged);
  setData(rest);
};
```

Pass the destination parent's current child ids in display order (for a root-level move, that's your top-level data's ids). Ids that aren't among them — rows moving in from another parent — don't shift anything.

### Let the Tree Manage Data, and Save Changes Yourself

`<Tree initialData>` handles create, move, rename, and delete for you but doesn't tell you when the data changes. To keep that built-in behavior and still persist edits, call `useSimpleTree` yourself (it's what `initialData` uses internally) and pass its data and handlers to the controlled `data` prop:

```jsx
import { Tree, useSimpleTree } from "react-arborist";

function App() {
  const [data, handlers] = useSimpleTree(initialData, {
    onChange: (next) => saveTree(next),
  });
  return <Tree data={data} {...handlers} />;
}
```

`handlers` is `{ onCreate, onMove, onRename, onDelete }`. `onChange` receives the whole updated data array after each of those changes (not on mount or re-render), which suits saving the tree as one document. `useSimpleTree` also accepts `idAccessor` and `childrenAccessor` (see [Data with Different Property Names](#data-with-different-property-names)). Like `initialData`, the first argument is only read on mount.

To react to a single kind of change instead, such as sending each move to an API, wrap that handler and call the original:

```jsx
const [data, handlers] = useSimpleTree(initialData);

const onMove = (args) => {
  handlers.onMove(args);
  api.moveNodes(args.dragIds, args.parentId, args.index);
};

return <Tree data={data} {...handlers} onMove={onMove} />;
```

If you wrap `onCreate`, return the original's result: it's the new node's data, which the tree uses to find the row and start editing it.

### Load Children on Demand

To fetch a folder's children when it first opens, control the tree with the _data_ prop. Give each unfetched folder `children: []` so it renders as openable rather than as a leaf, then fetch in `onToggle`, which fires after a node opens or closes by click or keyboard. Open state is kept by id, so the folder stays open when its children arrive.

```jsx
function App() {
  const [data, setData] = useState(initialData); // folders start with children: []
  const tree = useRef();

  const onToggle = async (id) => {
    const node = tree.current.get(id);
    if (!node.isOpen || node.data.loaded) return;
    const children = await fetchChildren(id);
    setData((data) => replaceNode(data, id, { ...node.data, children, loaded: true }));
  };

  return <Tree ref={tree} data={data} openByDefault={false} onToggle={onToggle} />;
}
```

The `loaded` flag tells an unfetched folder apart from one that was fetched and is empty. The [showcase demo](modules/showcase/pages/lazy-load.tsx) adds a loading indicator and guards against fetching twice.

### Tree Filtering

Providing a non-empty _searchTerm_ will only show nodes that match. If a child matches, all its parents are shown too, so the tree keeps its structure. Internal nodes are opened when filtering. You can provide your own _searchMatch_ function, or use the default, which searches a node's own data, excluding its children. The default is deliberately loose: it JSON-stringifies the data's values and looks for the term anywhere in the result, so a term can also hit the keys of a nested object. Pass _searchMatch_ when you want to match specific fields.

```jsx
function App() {
  const term = useSearchTermString()
  <Tree
    data={data}
    searchTerm={term}
    searchMatch={
      (node, term) => node.data.name.toLowerCase().includes(term.toLowerCase())
    }
  />
}
```

### Sync the Selection

It's common to open something elsewhere in the app, but have the tree reflect the new selection.

Passing an id to the _selection_ prop will select and scroll to that node whenever that id changes.

```jsx
function App() {
  const chatId = useCurrentChatId();

  /* 
    Whenever the currentChatRoomId changes, 
    the tree will automatically select it and scroll to it. 
  */

  return <Tree initialData={data} selection={chatId} />;
}
```

### Use the Tree Api Instance

You can access the Tree Api in the parent component by giving a ref to the tree.

```jsx
function App() {
  const treeRef = useRef();

  useEffect(() => {
    const tree = treeRef.current;
    tree.selectAll();
    /* See the Tree API reference for all you can do with it. */
  }, []);

  return <Tree initialData={data} ref={treeRef} />;
}
```

### Data with Different Property Names

The _idAccessor_ and _childrenAccessor_ props allow you to specify the children and id fields in your data.

```jsx
function App() {
  const data = [
    {
      category: "Food",
      subCategories: [{ category: "Restaurants" }, { category: "Groceries" }],
    },
  ];
  return (
    <Tree
      data={data}
      /* An accessor can provide a string property name */
      idAccessor="category"
      /* or a function with the data as the argument */
      childrenAccessor={(d) => d.subCategories}
    />
  );
}
```

### Custom Rendering

Render every single piece of the tree yourself. See the API reference for the props passed to each renderer.

```jsx
function App() {
  return (
    <Tree
      data={data}
      /* The outer most element in the list */
      renderRow={MyRow}
      /* The "ghost" element that follows the mouse as you drag */
      renderDragPreview={MyDragPreview}
      /* The line that shows where an element will be dropped */
      renderCursor={MyCursor}
      /* The element that holds the rows (see "Container Component Props") */
      renderContainer={MyContainer}
    >
      {/* The inner element that shows the indentation and data */}
      {MyNode}
    </Tree>
  );
}
```

### Dynamic sizing

The _height_ prop takes a number of pixels, any CSS value, or `"auto"`. Pass a CSS
value and the tree sizes itself with CSS, measures the result, and hands the
pixels to the virtualized list — so a tree can fill its parent without a resize
observer of your own.

```jsx
/* Fills the parent, and follows it when it resizes. */
<div className="parent" style={{ height: 400 }}>
  <Tree height="100%" width="100%" />
</div>
```

A percentage height only resolves when the parent has a definite height. Inside a
flex column, that means giving the parent `flex: 1; min-height: 0`. If a tree
renders nothing and logs a warning that it measured 0px, that's the reason. Any CSS value works,
so `height="50vh"` or `height="calc(100% - 2rem)"` are fine too — as is a bare
number in a string, `height="400"`, which is read as pixels.

Pass `"auto"` to grow the tree to fit its rows, letting the page scroll instead
of the tree. Every visible row renders in this mode, so keep it for small trees —
or add _maxHeight_, which caps the growth and keeps the list virtualized:

```jsx
/* As tall as its rows, up to 400px. */
<Tree height="auto" maxHeight={400} />

/* As tall as its rows, or its parent, whichever is shorter. */
<Tree height="auto" maxHeight="100%" />
```

_maxHeight_ takes pixels or a CSS value as well, and implies `height="auto"` when
_height_ is left out. A numeric _height_ is used as-is: those trees measure
nothing, exactly as before.

In `"auto"` mode the list is exactly as tall as its rows, so if the rows are
wider than the tree, the horizontal scrollbar covers the last row. Give the tree
a width its rows fit in, or set a _maxHeight_.

Measuring is the default container's job. With a custom _renderContainer_,
`tree.height` still resolves numbers, `"auto"` and numeric caps, but a CSS value
reads as 500.

## API Reference

- Components
  - [Tree Component Props](#tree-component-props)
  - [Row Component Props](#row-component-props)
  - [Node Component Props](#node-component-props)
  - [DragPreview Component Props](#dragpreview-component-props)
  - [Cursor Component Props](#cursor-component-props)
  - [Container Component Props](#container-component-props)
- Interfaces
  - [Node API](#node-api-reference)
  - [Tree API](#tree-api-reference)
- Utilities
  - [getTreeLinePrefix](#gettreelineprefix)

## Tree Component Props

These are all the props you can pass to the Tree component.

```ts
interface TreeProps<T> {
  /* Data Options */
  data?: readonly T[];
  initialData?: readonly T[];

  /* Data Handlers */
  onCreate?: handlers.CreateHandler<T>;
  onMove?: handlers.MoveHandler<T>;
  onRename?: handlers.RenameHandler<T>;
  onDelete?: handlers.DeleteHandler<T>;

  /* Renderers*/
  children?: ElementType<renderers.NodeRendererProps<T>>;
  renderRow?: ElementType<renderers.RowRendererProps<T>>;
  renderDragPreview?: ElementType<renderers.DragPreviewProps>;
  renderCursor?: ElementType<renderers.CursorProps>;
  renderContainer?: ElementType<renderers.ContainerProps<T>>;

  /* Sizes */
  rowHeight?: number | RowHeightAccessor<T>;
  overscanCount?: number;
  width?: number | string;
  height?: number | string;
  maxHeight?: number | string;
  indent?: number;
  paddingTop?: number;
  paddingBottom?: number;
  padding?: number;

  /* Config */
  childrenAccessor?: string | ((d: T) => readonly T[] | null);
  idAccessor?: string | ((d: T) => string);
  openByDefault?: boolean;
  selectionFollowsFocus?: boolean;
  disableMultiSelection?: boolean;
  disableDeselectOnClick?: boolean;
  disableSelect?: string | boolean | BoolFunc<T>;
  disableEdit?: string | boolean | BoolFunc<T>;
  disableDrag?: string | boolean | BoolFunc<T>;
  disableDrop?:
    | string
    | boolean
    | ((args: {
        parentNode: NodeApi<T>;
        dragNodes: NodeApi<T>[];
        index: number;
      }) => boolean);

  /* Event Handlers */
  onActivate?: (node: NodeApi<T>) => void;
  onSelect?: (nodes: NodeApi<T>[]) => void;
  onScroll?: (props: ListOnScrollProps) => void;
  onToggle?: (id: string) => void;
  onFocus?: (node: NodeApi<T>) => void;

  /* Selection */
  selection?: string;

  /* Open State */
  initialOpenState?: OpenMap;

  /* Search */
  searchTerm?: string;
  searchMatch?: (node: NodeApi<T>, searchTerm: string) => boolean;

  /* Extra */
  className?: string | undefined;
  rowClassName?: string | undefined;

  /* Tree container mouse events — fire for clicks / right-clicks anywhere in
     the tree (see "Handling Clicks on the Tree Container" below). */
  onClick?: MouseEventHandler;
  onContextMenu?: MouseEventHandler;

  /* Drag and drop (@dnd-kit) */
  sensors?: SensorDescriptor<SensorOptions>[];
  accessibility?: DndContextProps["accessibility"];
  externalDndContext?: boolean;
  dndId?: string;
}
```

### Handling Clicks on the Tree Container

`onClick` and `onContextMenu` are attached to the tree's outer container, so they fire for mouse events anywhere in the tree — clicks that bubble up from a row, as well as clicks on the empty space below the last row. Use them for interactions that aren't tied to a single node, such as clearing the selection or opening your own context menu for the tree as a whole.

To act only when the empty area was clicked (and not a row), check whether the event started inside a row — rows carry `role="treeitem"`:

```tsx
<Tree
  data={data}
  onClick={(e) => {
    const onRow = (e.target as Element).closest('[role="treeitem"]');
    if (!onRow) {
      // clicked the empty area, not a row
    }
  }}
  onContextMenu={(e) => {
    e.preventDefault(); // suppress the native menu
    // open a custom context menu for the tree
  }}
/>
```

Clicking empty space already clears the selection by default; pass the [`disableDeselectOnClick`](#tree-component-props) prop to keep the selection instead.

## Drag and Drop (@dnd-kit)

react-arborist uses `@dnd-kit` for drag and drop:

- **Peer dependency**: `@dnd-kit/core` (^6.3.1) is a peer dependency alongside `react` and `react-dom`.
- **Mouse & touch support**: Mouse drags start after a short move. Touch drags start on a press and hold, so swiping a row still scrolls the list; with the default sensors, the drag handle gets `touch-action: manipulation` unless it already sets a non-`auto` `touch-action`.
- **Sensors prop**: Pass custom pointer-based sensors via the `sensors` prop (`useSensors(...)`, e.g. `MouseSensor`, `TouchSensor`, `PointerSensor`, or custom pointer/mouse/touch sensors) to customize activation constraints (such as distance or delay thresholds). Non-pointer sensors like `@dnd-kit`'s `KeyboardSensor` are not supported because hover targeting and collision detection measure live pointer coordinates. The prop is typed with `@dnd-kit/core`'s `SensorDescriptor<SensorOptions>[]` (which `useSensors()` returns, erasing sensor-specific generics), so the public API tracks the 6.x line and a future major may change that type.
- **Screen readers**: Instructions are pointer-only (no Space-bar prompt), and announcements use each node's `data.name`, falling back to its id. Pass an `accessibility` prop to replace the instructions or announcements, or to suppress them.

### Drag context

By default, each `<Tree>` creates and owns its own `<DndContext>`, so multiple standalone trees work side by side without conflicts.

To coordinate several trees together, or drag tree items onto external `@dnd-kit` droppables inside one parent `<DndContext>`, pass `externalDndContext` (and an optional `dndId` for readable tree identifiers) to each `<Tree>`, and pass `treeCollisionDetection` and `treeAccessibility` to the parent `<DndContext>`. Each tree namespaces its draggable and droppable IDs internally and filters events and drag overlays to its own nodes, while exposing `{ id, dragIds, node, data, treeId }` on `active.data.current` (`treeId` matches `dndId`, or `treeRef.current.dndId` when `dndId` is omitted; `dragIds` is every id being dragged: the whole selection when the grabbed row is selected, otherwise `[id]`):

```tsx
import { DndContext, MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { Tree, treeAccessibility, treeCollisionDetection } from "react-arborist";

function App() {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  return (
    <DndContext
      sensors={sensors}
      accessibility={treeAccessibility}
      collisionDetection={treeCollisionDetection}
      onDragEnd={({ active, over }) => {
        if (over?.id === "archive") {
          const { treeId, id, dragIds, data } = active.data.current ?? {};
          console.log(treeId, id, dragIds, data); // e.g. "backlog", "1", ["1", "2"], {...}
        }
      }}
    >
      <Tree dndId="backlog" data={treeA} externalDndContext>
        {Node}
      </Tree>
      <Tree dndId="sprint" data={treeB} externalDndContext>
        {Node}
      </Tree>
    </DndContext>
  );
}
```

When `externalDndContext` is enabled, the parent `<DndContext>` owns `sensors`, `accessibility`, `collisionDetection`, and drag-handle `touch-action` styles (`manipulation` for `TouchSensor`, `none` for `PointerSensor`). Passing `accessibility={treeAccessibility}` keeps screen-reader announcements reading node names (`data.name` or `node.id`) instead of internal prefixed IDs; if you write custom parent announcements, read `active.data.current` (`id`, `data`, `node`). `externalDndContext` and `dndId` are read on mount and changing them later has no effect (pass a different React `key` if you need to switch modes). `dndId` must be unique among the trees that share one `<DndContext>` (a warning is logged otherwise), and a tree must be rendered inside that `<DndContext>`. Every tree droppable, including its rows, is ranked ahead of external droppables, so an external droppable drawn inside a row (such as a small badge in a node renderer) can never be the `over` target; place external droppables outside the trees. Custom `renderContainer` components must attach `tree.listEl` to the scrollable list container so `treeCollisionDetection` can clip overscan rows and register the outer drop area. Dropping items from one `<Tree>` into another `<Tree>` is handled by your parent `onDragEnd`; each tree's own `onMove` fires only for reorders within that tree. In monorepos or linked-package setups, ensure both your app and react-arborist resolve a single copy of `@dnd-kit/core` so they share one React context.

Drag and drop is pointer-only. The default sensors deliberately exclude `@dnd-kit`'s `KeyboardSensor`, since it starts a drag on Space or Enter, which the tree uses to select, toggle, and rename; passing `KeyboardSensor` or other non-pointer sensors via `sensors` is not supported because drop targeting requires live pointer coordinates (`useSensors()` erases sensor types, so TypeScript does not flag `KeyboardSensor` at compile time).

### Custom sensors

Configure pointer-based sensors (`MouseSensor`, `TouchSensor`, `PointerSensor`, or custom pointer/mouse/touch sensors) on the tree using `@dnd-kit/core`. When you pass `sensors`, react-arborist does not set `touch-action` on the drag handle, so set it yourself on your handle element (`touch-action: manipulation` for `TouchSensor`, or `touch-action: none` for `PointerSensor`). Keep sensor options and descriptors referentially stable across renders (for example, hoist options constants outside the component or memoize `sensors`) to avoid unnecessary re-renders:

```tsx
import { useSensor, useSensors, MouseSensor, TouchSensor } from "@dnd-kit/core";

const MOUSE_SENSOR_OPTIONS = {
  activationConstraint: { distance: 5 },
};

const TOUCH_SENSOR_OPTIONS = {
  activationConstraint: { delay: 250, tolerance: 5 },
};

function MyTree() {
  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE_SENSOR_OPTIONS),
    useSensor(TouchSensor, TOUCH_SENSOR_OPTIONS),
  );

  return <Tree data={data} sensors={sensors}>{Node}</Tree>;
}
```

### Node, TypeScript, and ESM

react-arborist requires **React 18+** and **@dnd-kit/core ^6.3.1**.

react-arborist ships a single ESM build. `import` and `require` both resolve to it, so an app never loads two copies of react-arborist with separate React contexts. `require("react-arborist")` from CommonJS relies on `require(esm)`, unflagged from **Node.js 22.12**, which is what `engines.node` declares. Only the `require` path actually needs that Node version, but `engines` is checked at install time: package managers that enforce it (Yarn Classic by default, pnpm with `engine-strict`) will refuse to install on older Node even for bundler and browser consumers.

CommonJS TypeScript projects that use Node module resolution need a `module` setting that understands `require(esm)`: `"nodenext"` (**TypeScript ≥ 5.8**) or `"node20"` (**TypeScript ≥ 5.9**). `"node16"` and `"node18"` report error TS1479 on `import ... from "react-arborist"`. Projects using `moduleResolution: "bundler"` or `"node10"` are unaffected.

### Jest and Testing

react-arborist and its dependencies ship ESM builds. Jest's default CJS runtime can't load them directly. Add a `transformIgnorePatterns` entry so ts-jest (or babel-jest) transpiles them to CJS. Transpile-only mode is required — ts-jest's type-checking path won't emit for files outside your TS program. Set `isolatedModules: true` in the transformer's `tsconfig` block. Jest stopped bundling `jest-environment-jsdom` in v28, so install it too:

```bash
yarn add -D jest-environment-jsdom
```

```js
// jest.config.js
module.exports = {
  transform: {
    "^.+\\.[jt]sx?$": ["ts-jest", { tsconfig: { allowJs: true, isolatedModules: true } }],
  },
  transformIgnorePatterns: [
    "/node_modules/(?!.*(react-arborist|@dnd-kit)/)",
  ],
  testEnvironment: "jsdom",
  testEnvironmentOptions: {
    customExportConditions: ["browser", "require", "default"],
  },
};
```

Three details in that config are easy to get wrong:

- `testEnvironment: "jsdom"` is required, not optional, once you restate `customExportConditions`. Jest's default environment is `jest-environment-node`, whose own conditions are `["node"]` — and `customExportConditions` *replaces* rather than extends them. Drop `jsdom` while keeping `["browser", "require", "default"]` and dependencies still resolve their **browser** builds, but now run them in plain Node without the DOM globals those builds expect. A browser build that touches `window` or `document` then fails with errors like `ReferenceError: window is not defined`.
- The lookahead scans the rest of the path (`.*`) instead of just the next segment. Under pnpm these packages live at `node_modules/.pnpm/react-arborist@.../node_modules/react-arborist/...`; a next-segment-only pattern sees `.pnpm`, excludes them from transformation, and you get back the exact `SyntaxError` this is meant to prevent.
- `customExportConditions` **replaces** the test environment's conditions rather than adding to them, so `"browser"` has to be restated — without it, a dependency whose exports map lists `"browser"` before `"node"` resolves its Node build under jsdom, and your tests pass while exercising code that never ships. Do not add `"node"`: `exports` maps match in the package's own key order, so including `"node"` makes a package that lists `"node"` first resolve its Node build.

> **Why not `--experimental-vm-modules`?** Node 22.12+ supports `require()` of ESM modules natively at the runtime level, but Jest intercepts `require` with its own CJS module system regardless of Node version. The `transformIgnorePatterns` approach works on all Jest versions without experimental flags.

### Migrating from v4

In v4, `react-dnd` and `react-dnd-html5-backend` were required peer dependencies. In v5, react-arborist has migrated to `@dnd-kit`:

```bash
# Before (v4) — required react-dnd peer dependencies
npm install react-arborist react-dnd react-dnd-html5-backend

# After (v5) — react-dnd is no longer required
npm install react-arborist @dnd-kit/core
```

`dndBackend`, `dndManager`, and `dndRootElement` are removed in v5; TypeScript flags existing uses. For custom pointer sensors, pass the `sensors` prop instead (non-pointer sensors like `KeyboardSensor` are not supported).

Custom `renderRow` components receive drag-activation event listeners on `attrs`: spread `{...attrs}` in full onto the row element and compose (rather than replace) `attrs.onMouseDown`, `attrs.onTouchStart`, `attrs.onPointerDown`, or any custom sensor activator handler. Node renderers that only attach `ref={dragHandle}` keep working unchanged when using the default row renderer or a custom `renderRow` that spreads `attrs`.

Drag previews are positioned by `@dnd-kit`'s `<DragOverlay>`, so `DragPreviewProps` no longer carries `offset` or `mouse` (neither prop is passed). A custom `renderDragPreview` that positioned itself with `offset` should stop. `id` and `dragIds` are unchanged; `isDragging` is still passed, but the preview now mounts only while a drag is active and always receives `true` (so a preview that previously animated out on `isDragging === false` will not get that render).

v5 also drops the native HTML5 drag-and-drop capabilities that depended on `react-dnd`:

- dragging rows onto the host app's `react-dnd` targets, and dropping the app's `react-dnd` items into the tree
- OS file drops, dragging out to other apps or windows, and iframe setups via `dndRootElement`
- `dragType`: with each tree owning a private `DndContext`, no external target needed a react-dnd type string, so `dragType` was removed. Use `externalDndContext` and inspect `active.data.current` (`id`, `dragIds`, `node`, `data`, `treeId`) inside a parent `<DndContext>` instead.

To coordinate several trees or external droppables inside one `<DndContext>`, see [Drag context](#drag-context).

## Row Component Props

The _\<RowRenderer\>_ is responsible for attaching `innerRef`, spreading `attrs` (row style, `role="treeitem"`, aria-attributes, and drag-activation event listeners), and rendering `children`. Always spread `{...attrs}` in full onto the row element; if you add your own `onMouseDown`, `onTouchStart`, `onPointerDown`, or custom sensor activator handler, call the matching handler from `attrs` as well so drag activation still fires. The default should work fine for most use cases, but it can be replaced by your own component if you need. See the _renderRow_ prop in the _\<Tree\>_ component.

```ts
type RowRendererProps<T> = {
  node: NodeApi<T>;
  innerRef: (el: HTMLDivElement | null) => void;
  attrs: HTMLAttributes<any>;
  children: ReactElement;
};
```

## Node Component Props

The _\<NodeRenderer\>_ is responsible for attaching the drag ref, the node style (padding for indentation), the visual look of the node, the edit input of the node, and anything else you can dream up.

There is a default renderer, but it's only there as a placeholder to get started. You'll want to create your own component for this. It is passed as the _\<Tree\>_ components only child.

```ts
export type NodeRendererProps<T> = {
  style: CSSProperties;
  node: NodeApi<T>;
  tree: TreeApi<T>;
  dragHandle?: (el: HTMLDivElement | null) => void;
  preview?: boolean;
};
```

## DragPreview Component Props

The _\<DragPreview\>_ is responsible for showing a "ghost" version of the node being dragged. The default is a semi-transparent version of the NodeRenderer and should work fine for most people. To customize it, pass your new component to the _renderDragPreview_ prop.

```ts
type DragPreviewProps = {
  id: string | null;
  dragIds: string[];
  isDragging: boolean;
};
```

`@dnd-kit`'s `<DragOverlay>` positions the preview, so preview components are no longer passed `offset` or `mouse`. A custom preview that positioned itself with `offset` should stop doing so and let the overlay place it. The preview mounts only during an active drag and always receives `isDragging: true`.

## Cursor Component Props

The _\<Cursor\>_ is responsible for showing a line that indicates where the node will move to when it's dropped. The default is a blue line with circle on the left side. You may want to customize this. Pass your own component to the _renderCursor_ prop.

```ts
export type CursorProps = {
  top: number;
  left: number;
  indent: number;
};
```

## Container Component Props

The _\<Container\>_ is the element that holds the rows. The default renders a focusable `role="tree"` element with the keyboard shortcuts, wrapping a [react-window](https://github.com/bvaughn/react-window) list. Pass your own component to the _renderContainer_ prop to change that, for example to wrap the tree in extra markup or to lay out the rows with a different virtualizer.

```ts
export type ContainerProps<T> = {
  tree: TreeApi<T>;
};
```

The container re-renders whenever the data or the open state changes, so it can read `tree.visibleNodes` directly. The `tree` prop is the same object on every render, so don't wrap the container in `React.memo`: memo would skip those updates. Calling `tree.redrawList()` (for example, when a `rowHeight` function's result changes) doesn't re-render a custom container. If your container lays rows out from `rowHeightAt()` / `rowTopPosition()`, re-render it yourself when row heights change.

These exports are building blocks for a custom container:

| Export              | Use                                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `DefaultContainer`  | The built-in container. Render it inside your own component to wrap it.                                                       |
| `RowContainer`      | Renders the row at `index`, with selection, drag and drop, and your `renderRow` and node renderer. Takes `index` and `style`. |
| `handleTreeKeyDown` | The built-in keyboard shortcuts. Call `handleTreeKeyDown(event, tree)` from your `onKeyDown`.                                 |
| `useTreeApi`        | Reads the `TreeApi` from context, for components nested inside the container.                                                 |

A container that replaces the list itself takes on what the default does:

- Render a `RowContainer` for each entry in `tree.visibleNodes`, positioned with the `style` you pass. `tree.rowTopPosition(index)` and `tree.rowHeightAt(index)` give a row's offset and height. `RowContainer` adds the `padding` / `paddingTop` prop to `top` itself. Make the scrolling content tall enough to include `padding` / `paddingTop` / `paddingBottom` as well.
- Attach `tree.listEl` to the scrolling element. Drops below the last row and `tree.scrollOffset` read from it.
- Render `<DropContainer />` inside the scrolling element. It draws the line that shows where a dragged row will land. Without it, drops still work but show no line.
- To clear the selection when empty space is clicked, call `tree.deselectAll()` when a click lands on the scrolling element itself, unless `tree.props.disableDeselectOnClick` is set.
- Give the element `role="tree"`, forward `tree.props["aria-label"]` and `tree.props["aria-labelledby"]`, and set `aria-multiselectable` unless `tree.props.disableMultiSelection` is set, so assistive technology gets the tree's name and knows it allows multiple selection.
- For keyboard support, make the element focusable, call `handleTreeKeyDown(e, tree)` on key down, and call `tree.onFocus()` / `tree.onBlur()` when focus enters or leaves it.
- Vertical scrolling goes through a react-window list. If you render one, pass it `ref={tree.list}`. Without it, `tree.scrollTo()` still opens the node's ancestors and scrolls horizontally through `tree.listEl`, but doesn't scroll vertically, and `tree.scrollToOffset()` does nothing.
- PageUp and PageDown page by the range of visible rows. Report that range by calling `tree.onItemsRendered()` with `visibleStartIndex` and `visibleStopIndex` (plus `overscanStartIndex` and `overscanStopIndex`, which the type requires). A react-window list can take `onItemsRendered={tree.onItemsRendered.bind(tree)}` directly; any other virtualizer can call it too. Without a range, PageUp moves focus to the first row and PageDown does nothing.

```tsx
import { ContainerProps, DropContainer, RowContainer, handleTreeKeyDown } from "react-arborist";

function SimpleContainer({ tree }: ContainerProps<Data>) {
  const paddingTop = tree.props.padding ?? tree.props.paddingTop ?? 0;
  const paddingBottom = tree.props.padding ?? tree.props.paddingBottom ?? 0;
  const contentHeight = tree.rowTopPosition(tree.visibleNodes.length) + paddingTop + paddingBottom;
  return (
    <div
      role="tree"
      aria-label={tree.props["aria-label"]}
      aria-labelledby={tree.props["aria-labelledby"]}
      aria-multiselectable={!tree.props.disableMultiSelection || undefined}
      tabIndex={0}
      ref={tree.listEl}
      style={{ position: "relative", height: tree.height, overflow: "auto" }}
      onKeyDown={(e) => handleTreeKeyDown(e, tree)}
      onClick={(e) => {
        if (e.currentTarget === e.target && !tree.props.disableDeselectOnClick) tree.deselectAll();
      }}
      onFocus={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) tree.onFocus();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) tree.onBlur();
      }}
    >
      <DropContainer />
      <div style={{ height: contentHeight }}>
        {tree.visibleNodes.map((node, index) => (
          <RowContainer
            key={node.id}
            index={index}
            style={{ position: "absolute", top: tree.rowTopPosition(index), height: tree.rowHeightAt(index) }}
          />
        ))}
      </div>
    </div>
  );
}
```

## Node API Reference

### State Properties

All these properties on the node instance return booleans related to the state of the node.

_node_.**isRoot**

Returns true if this is the root node. The root node is added internally by react-arborist and not shown in the UI.

_node_.**isLeaf**

Returns true if the children property is not an array.

_node_.**isInternal**

Returns true if the children property is an array.

_node_.**isOpen**

Returns true if node is internal and in an open state.

_node_.**isEditing**

Returns true if this node is currently being edited. Use this property in the NodeRenderer to render the rename form.

_node_.**isSelected**

Returns true if node is selected.

_node_.**isSelectedStart**

Returns true if node is the first of a contiguous group of selected nodes. Useful for styling.

_node_.**isSelectedEnd**

Returns true if node is the last of a contiguous group of selected nodes. Useful for styling.

_node_.**isOnlySelection**

Returns true if node is the only node selected in the tree.

_node_.**isFocused**

Returns true if node is focused.

_node_.**isDragging**

Returns true if node is being dragged.

_node_.**willReceiveDrop**

Returns true if node is internal and the user is hovering a dragged node over it.

_node_.**state**

Returns an object with all the above properties as keys and boolean values. Useful for adding class names to an element with a library like [clsx](https://github.com/lukeed/clsx) or [classnames](https://github.com/JedWatson/classnames).

```ts
type NodeState = {
  isEditing: boolean;
  isDragging: boolean;
  isSelected: boolean;
  isSelectedStart: boolean;
  isSelectedEnd: boolean;
  isFocused: boolean;
  isOpen: boolean;
  isClosed: boolean;
  isLeaf: boolean;
  isInternal: boolean;
  willReceiveDrop: boolean;
};
```

### Accessors

_node_.**childIndex**

Returns the node's index in relation to its siblings.

_node_.**next**

Returns the next visible node. The node directly under this node in the tree component. Returns null if none exist.

_node_.**prev**

Returns the previous visible node. The node directly above this node in the tree component. Returns null if none exist.

_node_.**nextSibling**

Returns the next sibling in the data of this node. Returns null if none exist.

### Selection Methods

_node_.**select**()

Select only this node.

_node_.**deselect**()

Deselect this node. Other nodes may still be selected.

_node_.**selectMulti**()

Select this node while maintaining all other selections.

_node_.**selectContiguous**()

Deselect all nodes from the anchor node to the last selected node, the select all nodes from the anchor node to this node. The anchor changes to the focused node after calling _select()_ or _selectMulti()_.

### Activation Methods

_node_.**activate**()

Runs the Tree props' onActivate callback passing in this node.

_node_.**focus**()

Focus this node.

### Open/Close Methods

_node_.**open**()

Opens the node if it is an internal node.

_node_.**close**()

Closes the node if it is an internal node.

_node_.**toggle**()

Toggles the open/closed state of the node if it is an internal node.

_node_.**openParents**()

Opens all the parents of this node.

_node_.**edit**()

Moves this node into the editing state. Calling node._isEditing_ will return true.

_node_.**submit**(_newName_)

Submits _newName_ string to the _onRename_ handler. Moves this node out of the editing state.

_node_.**reset**()

Moves this node out of the editing state without submitting a new name.

### Event Handlers

_node_.**handleClick**(_event_)

Useful for using the standard selection methods when a node is clicked. If the meta key is down, call _multiSelect()_. If the shift key is down, call _selectContiguous()_. Otherwise, call _select()_ and _activate()_.

## Tree API Reference

The tree api reference is stable across re-renders. It always has the most recent state and props.

### Node Accessors

_tree_.**get**(_id_) : _NodeApi | null_

Get node by id from the _visibleNodes_ array.

_tree_.**at**(_index_) : _NodeApi | null_

Get node by index from the _visibleNodes_ array.

_tree_.**visibleNodes** : _NodeApi[]_

Returns an array of the visible nodes.

_tree_.**firstNode** : _NodeApi | null_

The first node in the _visibleNodes_ array.

_tree_.**lastNode** : _NodeApi | null_

The last node in the _visibleNodes_ array.

_tree_.**focusedNode** : _NodeApi | null_

The currently focused node.

_tree_.**mostRecentNode** : _NodeApi | null_

The most recently selected node.

_tree_.**nextNode** : _NodeApi | null_

The node directly after the _focusedNode_ in the _visibleNodes_ array.

_tree_.**prevNode** : _NodeApi | null_

The node directly before the _focusedNode_ in the _visibleNodes_ array.

### Focus Methods

_tree_.**hasFocus** : _boolean_

Returns true if the the tree has focus somewhere within it.

_tree_.**focus**(_id_)

Focus on the node with _id_.

_tree_.**isFocused**(_id_) : _boolean_

Check if the node with _id_ is focused.

_tree_.**pageUp**()

Move focus up one page.

_tree_.**pageDown**()

Move focus down one page.

### Selection Methods

_tree_.**selectedIds** : _Set\<string\>_

Returns a set of ids that are selected.

_tree_.**selectedNodes** : _NodeApi[]_

Returns an array of nodes that are selected.

_tree_.**hasNoSelection** : boolean

Returns true if nothing is selected in the tree.

_tree_.**hasSingleSelection** : boolean

Returns true if there is only one selection.

_tree_.**hasMultipleSelections** : boolean

Returns true if there is more than one selection.

_tree_.**isSelected**(_id_) : _boolean_

Returns true if the node with _id_ is selected.

_tree_.**select**(_id_, _[opts]_)

Select only the node with _id_. Accepts an optional options object: `{ align?: "auto" | "smart" | "center" | "end" | "start"; focus?: boolean }`. `align` is forwarded to the scroll behavior; passing `focus: false` suppresses the focus change and the `onFocus` callback.

_tree_.**deselect**(_id_)

Deselect the node with _id_.

_tree_.**selectMulti**(_id_, _[opts]_)

Add to the selection the node with _id_. Accepts the same options object as `select`.

_tree_.**selectContiguous**(_id_)

Deselected nodes between the anchor and the last selected node, then select the nodes between the anchor and the node with _id_.

_tree_.**deselectAll**()

Deselect all nodes.

_tree_.**selectAll**()

Select all nodes.

### Visibility

_tree_.**open**(_id_)

Open the node with _id_.

_tree_.**close**(_id_)

Close the node with _id_.

_tree_.**toggle**(_id_)

Toggle the open state of the node with _id_.

_tree_.**openParents**(_id_)

Open all parents of the node with _id_.

_tree_.**openSiblings**(_id_)

Open all siblings of the node with _id_.

_tree_.**openAll**()

Open all internal nodes.

_tree_.**closeAll**()

Close all internal nodes.

_tree_.**isOpen**(_id_) : _boolean_

Returns true if the node with _id_ is open.

### Data Methods

These call the matching _onCreate_, _onDelete_, and _onRename_ handlers (or, with _initialData_, the built-in ones). _create_ and _delete_ change nothing if their handler isn't set.

_tree_.**create**(_[{ type, parentId, index }]_)

Calls _onCreate_ to add a node. _type_ is _"leaf"_ (the default) or _"internal"_. _parentId_ and _index_ give the position, with _parentId: null_ meaning the top level. When omitted, the position follows the focused node: inside it as the first child if it's an open folder, otherwise just after it among its siblings, or at the end of the top level when nothing is focused. If _onCreate_ returns the new node's data, the tree focuses that node and starts editing it, then selects and activates it once the edit is submitted or cancelled. Returns a promise that resolves after _onCreate_ does.

For example, a "+" button in a node renderer can add a child to its row: `node.tree.create({ parentId: node.id, index: 0 })`.

_tree_.**createLeaf**()

Same as _create({ type: "leaf" })_, at the focused position. Bound to the `a` key.

_tree_.**createInternal**()

Same as _create({ type: "internal" })_, at the focused position. Bound to `Shift+A`.

_tree_.**delete**(_id | id[]_)

Calls _onDelete_ with the given nodes. Accepts an id, a data object, or an array of either.

_tree_.**edit**(_id_) : _Promise\<EditResult\>_

Puts the node with _id_ into the editing state, scrolling it into view. The promise resolves with `{ cancelled: false, value }` when the edit is submitted, or `{ cancelled: true }` when it is reset or another edit starts.

_tree_.**submit**(_id_, _value_)

Calls _onRename_ with _value_ as the new name, then ends editing and returns focus to the tree.

_tree_.**reset**()

Ends editing without renaming and returns focus to the tree.

### Drag and Drop

_tree_.**isDragging**(_id_) : _boolean_

Returns true if the node with _id_ is being dragged.

_tree_.**willReceiveDrop**(_id_) : _boolean_

Returns true if the node with _id_ is internal and is under the dragged node.

### Scrolling

_tree_.**scrollTo**(_id_, _[align]_)

Scroll to the node with _id_. If this node is not visible, this method will open all its parents. The align argument can be _"auto" | "smart" | "center" | "end" | "start"_. Returns a promise. It resolves once the node is scrolled into view, when a newer _scrollTo_ call replaces this one, or after about a second if no node with _id_ appears. It rejects if scrolling itself throws.

_tree_.**scrollToOffset**(_offset_)

Scroll the list vertically to an exact pixel _offset_ from the top — the offset-based counterpart to _scrollTo_, useful for saving and restoring a scroll position. Negative or non-finite values are clamped to the top, and react-window clamps the upper bound to the scrollable range.

_tree_.**scrollOffset** : _number_

Returns the list's current vertical scroll offset, in pixels from the top. Pairs with _scrollToOffset_ to persist and restore the scroll position.

### Properties

_tree_.**isEditing** : _boolean_

Returns true if the tree is editing a node.

_tree_.**editingId** : _string | null_

The id of the node being edited, or null.

_tree_.**isFiltered** : _boolean_

Returns true if the _searchTerm_ prop is not an empty string when trimmed.

_tree_.**filteredCount** : _number_

Returns how many nodes match the current _searchTerm_, counted across the whole tree regardless of which folders are open. Returns 0 when there is no active search. Useful for rendering a match count or a "no results" message (`isFiltered && filteredCount === 0`). Ancestors that appear in the filtered list only to keep the tree's structure intact are not counted. Matches are determined by the same predicate as filtering, so a _searchMatch_ prop changes what counts.

_tree_.**props** : _TreeProps_

Returns all the props that were passed to the _\<Tree\>_ component.

_tree_.**root** : _NodeApi_

Returns the root _NodeApi_ instance. Its children are the Node representations of the _data_ prop array.

## Utilities

### getTreeLinePrefix

Generates a tree-line prefix string (using Unix `tree`-style box-drawing characters like `├`, `└`, `│`) for a given node. Useful when you want ASCII/Unicode connector lines in a custom node renderer.

```ts
function getTreeLinePrefix(
  node: NodeApi<any>,
  chars?: Partial<TreeLineChars>
): string;

type TreeLineChars = {
  last: string;   // default: "└ "
  middle: string; // default: "├ "
  pipe: string;   // default: "│ "
  blank: string;  // default: "\u3000 "
};
```

Wrap the prefix in a monospace span so the connectors line up:

```tsx
import { Tree, getTreeLinePrefix } from "react-arborist";

function Node({ node, style }) {
  return (
    <div style={style}>
      <span style={{ fontFamily: "monospace" }}>{getTreeLinePrefix(node)}</span>
      {node.data.name}
    </div>
  );
}
```

Pass a partial `chars` object to override any of the default characters (e.g. for an ASCII-only style).

## Contributing

The package ships with Jest tests under `modules/react-arborist/src/**/*.test.ts?(x)`.
From the package directory you can run:

```bash
cd modules/react-arborist
yarn test
```

Good starting points:

- `src/interfaces/tree-api.test.ts` for pure API behavior
- `src/components/provider.test.tsx` for rendered tree behavior
- `src/dnd/drag-hook.test.ts` for drag-and-drop behavior

## Author

[James Kerr](https://twitter.com/specialCaseDev) at [Brim Data](https://brimdata.io) for the [Zui desktop app](https://www.youtube.com/watch?v=I2y663n8d2A).
