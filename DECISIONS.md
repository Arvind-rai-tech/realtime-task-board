# Architectural Decisions & Trade-offs

## 1. Database Choice: SQLite (`better-sqlite3`)
- **Decision:** Used synchronous SQLite (`better-sqlite3`) with foreign key constraints and atomic transactions (`db.transaction`).
- **Trade-off:** Enables zero-dependency local setup and strict ACID consistency during concurrent card, workspace, and activity log mutations. For horizontal multi-instance scaling, this would migrate to PostgreSQL paired with Redis Pub/Sub for Socket.IO.

## 2. Card Ordering: Fractional Indexing (`position REAL`)
- **Decision:** Stored list and card positions as floating-point numbers (`1000, 2000, 3000...`), computing midpoints during drag-and-drop reordering and querying deterministically via `ORDER BY position ASC, updated_at ASC, id ASC`.
- **Trade-off:** Reordering or moving a card updates only a single database row rather than re-indexing an entire column, reducing contention under concurrent moves. Repeated midpoint splits eventually require periodic position normalization.

## 3. Conflict Detection: Optimistic Concurrency Control (`version`)
- **Decision:** Every card tracks an integer `version` incremented on each update. Clients submit `expectedVersion`; if the server version has advanced, the server rejects silent overwrites with HTTP `409 Conflict` and returns the latest `serverCard`.
- **Trade-off:** Prevents silent data loss during simultaneous edits or offline reconnection while keeping the protocol lightweight compared to full CRDT or Operational Transformation engines.

## 4. Real-Time Transport & Access Revocation: Socket.IO Rooms
- **Decision:** Authenticated Socket.IO connections join `board:<boardId>` and `user:<userId>` rooms. Presence is deduplicated by `userId`, and member removal invokes `revokeUserWorkspaceSockets` to immediately evict active sockets from workspace board rooms.
- **Trade-off:** Delivers sub-second broadcast updates and immediate permission revocation with minimal memory overhead on a single Node instance.

## 5. Offline Synchronization Strategy
- **Decision:** Pending mutations are queued in browser `localStorage` while offline and replayed sequentially upon reconnection, removing each item only after confirmed server persistence.
- **Trade-off:** Works without service-worker complexity and preserves unsynced changes across transient network drops, while surfacing version conflicts (`409`) directly to the user.
