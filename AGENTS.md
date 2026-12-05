# AGENTS.md

**Read the full project specification (`Build StateSync Web` / `SPEC.md`) before any change.**

## Stack
- **Backend (`backend/`)**: Java 21, Spring Boot 4.1.x (Spring Security 7, Jackson 3, modular starters), Maven Wrapper (`mvnw.cmd` / `./mvnw`), Spring Web, Security, OAuth2 Resource Server (JWT), Data JPA, Validation, WebSocket, Flyway, PostgreSQL, Testcontainers. Root package `com.statesync` with modules `auth`, `workspace`, `sync`, `session`, `realtime`, `common`.
- **Frontend (`frontend/`)**: React, TypeScript, Vite, Zustand, Dexie, React Router, Recharts, Tailwind CSS, `vite-plugin-pwa`, Vitest. Folders: `api`, `db`, `sync`, `store`, `pages`, `components`.
- **Infrastructure**: `docker-compose.yml` with `postgres:17`; Vite dev proxy for `/api` and `/ws` -> `:8080`; single-origin production build where Spring Boot serves the React bundle.

## Rules That Must Never Break
1. **UI state** = server-confirmed fields + unsent outbox ops + open conflicts (`"mine"` value).
2. **Version-based conflict resolution**: Conflicts are decided by field versions and sequence numbers, never by client clocks.
3. **Idempotent ops**: Every op has a unique `opId`; a retry returns the stored result from `op_log`.
4. **Strict authorization on every request**: The server checks workspace membership, role (`OWNER`, `EDITOR`, `VIEWER`), and device ownership on every request.
5. **Serialized sync transactions**: One sync request executes in one database transaction with the `workspace` row locked (`SELECT ... FOR UPDATE`).
6. **Post-commit realtime notices**: WebSocket notices are sent only after the database transaction commits.
7. **Zero silent data loss**: Never silently drop an unsynced, conflicting, or rejected change.

## Test & Verification Commands
- **Backend (from `backend/`)**:
  - Windows: `.\mvnw.cmd test`
  - Linux/macOS: `./mvnw test`
- **Frontend (from `frontend/`)**:
  - Run unit tests: `npm test` (or `npx vitest run`)
  - Typecheck & build: `npm run build`

## Engineering Rules
- Verify actual library versions (especially Spring Boot 4.1.x modular starters, Spring Security 7, Jackson 3) before writing code; do not assume Spring Boot 3 APIs.
- Never delete or weaken a test to make it pass.
- Do not claim something works unless you ran and verified it.
- Commit after each completed and verified phase (Phases 0 to 6).
