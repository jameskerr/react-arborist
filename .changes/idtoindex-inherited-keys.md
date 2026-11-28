---
type: fix
---
Node ids that match `Object.prototype` keys, such as `toString` or `constructor`, no longer misbehave: `tree.indexOf()` and `tree.scrollTo()` don't treat them as present when no node has that id, a search no longer shows such nodes when they don't match, and folders with such ids follow `openByDefault` instead of always rendering expanded.
