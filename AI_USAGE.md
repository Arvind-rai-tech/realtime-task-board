# AI Usage Disclosure

## 1. Tools Used
- **Google AI Assistant:** Used as a technical assistant for initial schema brainstorming, TypeScript boilerplate scaffolding, and test script structuring.

## 2. What I Built, Configured, and Drove Myself
- **System Architecture & Monorepo Setup:** Configured the end-to-end project structure (`client/` and `server/`), TypeScript compiler rules (`tsconfig.json`), Vite + Tailwind CSS v4 pipeline, and environment configuration (`DB_PATH`, `JWT_SECRET`, `CLIENT_ORIGIN`).
- **Product UX & Feature Refinement:** Designed and refined user workflows including Light/Dark theme toggling, password visibility & reset flows, a collapsible Activity History drawer, inline Board/List rename and archive controls, drag-and-drop card reordering, and custom branding (`SyncBoard`).
- **Security Hardening & Verification:** Enforced server-side RBAC checks across REST routes and Socket.IO events, implemented single-use expiring invite links and immediate socket room eviction, and executed the integration and 50-user load test suites.

## 3. Where AI Assisted
- Generating initial boilerplate templates for Express REST controllers, Socket.IO room handlers, and the concurrent load-testing script, which I reviewed, debugged, and adapted.

## 4. Concrete Examples of Fixing & Rejecting AI-Generated Outputs
- **Bug 1 — Duplicate Presence Avatars (`R R R R R`):**
  - *AI Output Issue:* The initial Socket.IO presence handler tracked active users strictly by `socket.id`, and the React `useEffect` hook re-initialized the socket whenever `currentBoardId` or `currentWorkspace` changed, duplicating the logged-in user's avatar in the header.
  - *My Fix:* Refactored `server/src/socket/socketHandler.ts` to deduplicate presence entries by `userId` before emitting `presence-update`, and narrowed the React socket lifecycle dependency in `client/src/useBoardSync.ts` strictly to `[user?.id]`.
- **Bug 2 — Cross-Session State Leakage & Express v5 Type Mismatches:**
  - *AI Output Issue:* Switching user accounts left stale workspace/board state visible in the UI, and Express v5 `req.params` caused TypeScript compilation errors (`string | string[]`).
  - *My Fix:* Added explicit state resets on user session changes in `useBoardSync.ts`, normalized route parameters across backend controllers, and fixed offline queue item removal so failed network requests are not discarded.
