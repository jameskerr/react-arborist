---
type: feature
---
A custom `renderContainer` can now be built from the public API (issue #52). It receives the tree as a `tree` prop and re-renders when the visible nodes change, and `DefaultContainer`, `RowContainer`, `handleTreeKeyDown` and `useTreeApi` are exported to build one with. The README documents what a custom container is responsible for.
