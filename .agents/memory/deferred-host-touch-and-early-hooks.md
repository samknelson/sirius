---
name: Deferred host stamps and hooks in core storage
description: Two traps when stamping a parent record from a sub-record delete, or adding an alter hook to a core storage write
---
- A host subrecord touch runs after commit. If the host was deleted in the same transaction, the touch re-creates its entity_metadata row. **How to apply:** for delete paths, have the host-id resolver return nothing when the host row no longer exists (it is resolved after commit).
- `alterHooks.run` throws until registration closes, and scripts and boot work write through core storage before (or without) that. **How to apply:** a hook added to a widely used storage write must be guarded with `alterHooks.isClosed()`.
