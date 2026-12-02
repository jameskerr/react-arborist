---
type: fix
---
Node ids that match `Object.prototype` keys, such as `toString`, `constructor` or `__proto__`, no longer misbehave: `tree.indexOf()`, `tree.scrollTo()` and Backspace don't treat them as present when no visible node has that id, a search no longer shows such nodes when they don't match, folders with such ids follow `openByDefault` instead of always rendering expanded, and a node with id `__proto__` is now found by `tree.get()`, `tree.indexOf()` and `tree.scrollTo()`, selected by `tree.selectAll()`, and can be opened. `tree.indexOf()` now returns `null`, as its type says, for an id that isn't among the visible nodes; it used to return `undefined`.
