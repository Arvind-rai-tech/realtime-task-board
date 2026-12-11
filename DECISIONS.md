# Architectural Decisions & Trade-offs

## 1. Database Choice: SQLite (`better-sqlite3`)
- **Decision:** Used synchronous SQLite (`better-sqlite3`) with foreign key constraints and atomic transactions (`db.transaction`).
- **Trade-off:** Enables zero-dependency local setup and strict ACID consistency during concurrent card and workspace updates. For horizontal scaling across multiple server instances, this would migrate to PostgreSQL paired with Redis Pub/Sub for Socket.io.

## 2. Card Ordering: Fractional Indexing (`position REAL`)
- **Decision:** Stored list and card positions as floating-point numbers (`1000, 2000, 3000...`) instead of sequential integers.
- **Trade-off:** Reordering or moving a card updates only a single database row rather than re-indexing an entire column, preventing race conditions under concurrent drag-and-drop operations.

## 3. Conflict Detection: Optimistic Concurrency Control (`version`)
- **Decision:** Every card tracks an integer `version` incremented on each update. Clients submit `expectedVersion`; if the server version has advanced, the server returns `409 Conflict` with the latest `serverCard`.
- **Trade-off:** Prevents silent data loss during offline reconnection or simultaneous edits while keeping the sync protocol lightweight compared to full CRDT/OT engines.

## 4. Real-Time Transport & Presence: Socket.io Rooms
- **Decision:** Authenticated Socket.io connections join `board:<boardId>` and `user:<userId>` rooms, deduplicating presence by `userId` and revoking access immediately when a member is removed.
- **Trade-off:** Delivers sub-second updates and instant permission revocation with minimal memory overhead.
