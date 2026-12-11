# AI Usage Disclosure

## 1. Tools Used
- **Google AI Assistant:** Used as a technical assistant for initial database schema brainstorming, TypeScript type definitions, and boilerplate scaffolding.

## 2. What I Built, Configured, and Drove Myself
- **System Architecture & Monorepo Setup:** Designed and configured the end-to-end project structure (`client/` and `server/`), TypeScript compiler rules (`tsconfig.json`), Vite + Tailwind CSS v4 pipeline, and environment setup.
- **Product UX & Feature Refinement:** Drove all key UI/UX decisions based on real user workflows—including adding a custom Light/Dark theme toggle, password visibility & reset flows, a collapsible Activity History drawer to prevent horizontal overflow, inline Board/List rename and archive controls, and custom branding (`SyncBoard`).
- **Database Schema Migration & Seeding:** Diagnosed SQLite schema mismatches during iterative development, implemented backward-compatible schema updates, and designed the pre-seeded multi-role dataset (`Owner`, `Admin`, `Member`, `Viewer`).
- **End-to-End Verification & Load Testing:** Manually tested multi-tab real-time synchronization, offline queueing, conflict popups, and RBAC permission boundaries, and executed the automated security suite and 50-concurrent-user WebSocket load test to verify 100% final board consistency.

## 3. Where AI Assisted
- Generating initial boilerplate templates for Express REST routes, Socket.io event listeners, and the concurrent load-testing harness, which I then reviewed, debugged, and adapted to fit the application's exact requirements.

## 4. Concrete Examples of Fixing & Rejecting AI-Generated Outputs
- **Bug 1 — Duplicate Presence Avatars (`R R R R R`):**
  - *AI Output Issue:* The initial Socket.io presence handler tracked active users strictly by `socket.id`, and the React `useEffect` hook re-initialized the socket connection whenever `currentBoardId` or `currentWorkspace` changed.
  - *My Fix:* I refactored `server/src/socket/socketHandler.ts` to deduplicate presence entries by `userId` before emitting `presence-update`, and narrowed the React socket lifecycle hook dependency in `client/src/useBoardSync.ts` strictly to `[user?.id]`.
- **Bug 2 — Cross-Session State Leakage & Express v5 Type Mismatches:**
  - *AI Output Issue:* Switching between user accounts left stale workspace/board state visible in the UI, and Express v5 `req.params` caused TypeScript compilation errors (`string | string[]`).
  - *My Fix:* I added explicit state resets on user session changes in `useBoardSync.ts`, normalized route parameters across all backend controllers, and fixed JSX layout wrappers to eliminate rendering issues.
