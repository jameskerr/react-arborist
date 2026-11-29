---
type: feature
---
`tree.indexOf()` is now typed `number | null | undefined`. It has always returned `undefined` for an id that isn't among the visible nodes, and the type now says so, so TypeScript flags a check like `if (index !== null)` that misses that case. Check `index == null` to cover both.
