# Architectural Decisions & Trade-offs

## 1. Database Choice: SQLite (`better-sqlite3`)
- **Decision:** Used synchronous SQLite (`better-sqlite3`) configured via `DB_PATH` (defaulting to `taskboard.db`) with foreign key constraints and atomic transactions (`db.transaction`).
- **Trade-off:** Enables zero-dependency local setup and strict ACID consistency during workspace creation, card updates, and activity logging on a single Node.js instance. For horizontal multi-instance scaling, this would migrate to PostgreSQL paired with Redis Pub/Sub for Socket.IO.

## 2. Card & List Ordering: Fractional Indexing (`position REAL`)
- **Decision:** Stored list and card positions as floating-point numbers (`1000, 2000, 3000...`), computing midpoints during drag-and-drop reordering and querying deterministically via `ORDER BY position ASC, id ASC` (lists) and `ORDER BY position ASC, updated_at ASC, id ASC` (cards).
- **Trade-off:** Reordering or moving a card updates only a single database row rather than re-indexing an entire column, minimizing write contention during concurrent moves. Repeated midpoint splits eventually require periodic position normalization.

## 3. Conflict Detection: Optimistic Concurrency Control (`version`)
- **Decision:** Every card tracks an integer `version` incremented on each update (`version + 1`). All `PATCH /api/boards/cards/:cardId` requests require an `expectedVersion`. If `forceOverwrite` is false and `expectedVersion` does not match `card.version`, the server returns HTTP `409 Conflict` with the latest `serverCard`.
- **Trade-off:** Prevents silent data loss during concurrent edits or offline reconnection while keeping the sync protocol lightweight compared to full CRDT or Operational Transformation engines. Explicit user-triggered overwrites (`forceOverwrite: true`) intentionally bypass the version mismatch after user confirmation.

## 4. Real-Time Transport, Room Isolation & Access Revocation: Socket.IO
- **Decision:** Authenticated Socket.IO connections join `user:<userId>` and `board:<boardId>` rooms. Switching boards leaves any previous `board:*` room and updates presence; presence is deduplicated by `userId`. When a member is removed (`DELETE /api/workspaces/:workspaceId/members/:userId`), `revokeUserWorkspaceSockets` immediately evicts all active sockets of that user from workspace board rooms.
- **Trade-off:** Delivers sub-second `board-synced` broadcasts and immediate permission revocation with minimal memory overhead on a single server instance.

## 5. Offline Synchronization & Multi-Conflict Queue
- **Decision:** Pending mutations are persisted in browser `localStorage` (`offline_queue`) while offline and replayed sequentially upon reconnection (`syncOfflineQueue`, guarded against overlapping runs via `isSyncingRef`). Each item is removed (`removeOfflineAction`) only after confirmed persistence; `409 Conflict` responses append to a `conflicts` array surfaced sequentially to the user.
- **Trade-off:** Works without service-worker complexity and preserves unsynced changes across transient network drops while avoiding lost conflict prompts when multiple offline edits collide.

## 6. Authentication & Password Reset Security
- **Decision:** Uses bcrypt password hashing, JWT bearer tokens signed with a required `JWT_SECRET` environment variable (minimum 32 characters), and IP/email rate limiting (`429 Too Many Requests`) on login. Optional password resets generate single-use, 15-minute expiring tokens stored in `password_resets` without exposing tokens in API responses.
- **Trade-off:** Keeps stateless API authentication simple while protecting credentials and preventing token leakage; production deployment would pair this with `HttpOnly` cookies and a configured SMTP provider.
