---
type: fix
---
Node ids that match `Object.prototype` keys, such as `toString`, `constructor` or `__proto__`, no longer misbehave: `tree.indexOf()` and `tree.scrollTo()` don't treat them as present when no node has that id, a search no longer shows such nodes when they don't match, folders with such ids follow `openByDefault` instead of always rendering expanded, and a node with id `__proto__` is now found by `tree.get()`, `tree.indexOf()` and `tree.scrollTo()` and selected by `tree.selectAll()`. To get there, `tree.idToIndex` and `tree.openState` are now objects without a prototype, so check their keys with `id in map` or `Object.hasOwn(map, id)` rather than `map.hasOwnProperty(id)`.
