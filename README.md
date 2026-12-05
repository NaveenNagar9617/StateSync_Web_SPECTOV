# StateSync Web

> **"Don't just save data. Resume the work."**
> An offline-first, real-time collaborative dashboard builder that captures and resumes exact working state—route, wizard step, widget selection, unapplied configuration drafts, and publish checklist progress—across devices.

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["React + Vite PWA (Laptop / Tablet)"]
    UI["4-Step Wizard + Resume Card + Conflict Dialog"]
    Store["Zustand Store"]
    Dexie["Per-User IndexedDB (Dexie): fields, outbox, conflicts, sessions, meta"]
    Engine["Sync Engine (navigator.locks + backoff) + Session Debounce (1s) + Heartbeat (10s)"]
    WSClient["WebSocket Client (/ws?ticket=...)"]
    UI --> Store --> Dexie
    Store --> Engine
    Engine --> Dexie
    WSClient --> Engine
  end

  subgraph Backend["Spring Boot 4.1.3 (Java 21)"]
    Auth["Auth & Devices (/api/auth, /api/devices)"]
    Sync["Sync & Conflicts (/api/workspaces/*/sync, /conflicts/*/resolve)"]
    Session["Session Snapshots (/api/workspaces/*/sessions)"]
    Members["Workspaces, Publish & Members"]
    Realtime["Single-Use WS Ticket & Member-Scoped /ws Broadcaster"]
    PG[("PostgreSQL 17 (Flyway V1)")]
    Auth --> PG
    Sync --> PG
    Session --> PG
    Members --> PG
    Sync -. "afterCommit()" .-> Realtime
    Session -. "afterCommit()" .-> Realtime
    Members -. "afterCommit()" .-> Realtime
  end

  Engine -- "HTTPS REST + JWT" --> Sync
  Engine -- "HTTPS REST + JWT" --> Session
  Engine -- "HTTPS REST + JWT" --> Auth
  WSClient -- "WSS / WS" --> Realtime
```

### Key Guarantees
- **Projection Rule**: `UI state = server-confirmed fields + unsent outbox ops + open conflicts ("mine")` (rejected ops are surfaced in a visible Rejected Drafts panel and never silently dropped).
- **Version-Based Conflict Resolution**: Conflicts use integer field versions and server `seq` numbers, never client clocks.
- **Idempotency & Serialization**: Every op carries a UUID `opId` stored in `op_log`; each sync executes inside one transaction locking the `workspace` row with `SELECT ... FOR UPDATE`.
- **Post-Commit Real-Time Notices**: WebSocket notices (`changed`, `session_changed`, `membership_changed`) fire strictly via `TransactionSynchronization.afterCommit()` and only to current workspace members.

---

## Local Development Setup

### Prerequisites
- Java 21 LTS
- Node.js LTS (v22+)
- Docker & Docker Compose

### 1. Start PostgreSQL 17
```bash
docker compose up -d --wait
```
> Note: `docker-compose.yml` maps `${DB_PORT:-5433}:5432` by default (matching `application-local.yml`). Override `DB_PORT=5432` if port `5432` is free and preferred.

### 2. Start Backend (`local` profile with demo seed accounts)
```bash
cd backend
# Windows PowerShell
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local"
# Linux / macOS
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```
Seeded demo users (only active in `local` profile, password `password123`):
- `owner@statesync.dev` (`OWNER`)
- `editor@statesync.dev` (`EDITOR`)
- `viewer@statesync.dev` (`VIEWER`)

### 3. Start Frontend (Vite dev server with `/api` & `/ws` proxy to `:8080`)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

---

## Testing
- **Backend (JUnit 5 + Testcontainers Postgres 17)**:
  ```bash
  cd backend
  .\mvnw.cmd test    # Windows
  ./mvnw test        # Linux/macOS
  ```
- **Frontend (Vitest + fake-indexeddb & TypeScript build)**:
  ```bash
  cd frontend
  npm test
  npm run build
  ```

---

## API Reference (all under `/api`)

| Method & Path | Auth / Role | Description |
|---|---|---|
| `GET /api/health` | Public | Health + DB connectivity check |
| `POST /api/auth/register` | Public | Register user (+ optional `deviceName`) and issue JWT |
| `POST /api/auth/login` | Public | Authenticate user (+ reuse or register device) |
| `GET /api/auth/me` | JWT | Current user summary |
| `POST /api/devices` | JWT | Register or update a user device |
| `POST /api/devices/{id}/heartbeat` | JWT + Device owner | Report `lastSeenAt` and `pendingCount` |
| `GET /api/workspaces` | JWT | List workspaces the user belongs to |
| `POST /api/workspaces` | JWT | Create workspace (caller becomes `OWNER`) |
| `GET /api/workspaces/{id}` | Member | Workspace metadata, role, and field snapshot |
| `POST /api/workspaces/{id}/sync` | Member (`VIEWER` ops rejected) | Transactional batch push/pull with `SELECT FOR UPDATE` |
| `GET /api/workspaces/{id}/sessions` | Member | List this user's devices + latest session snapshots |
| `PUT /api/workspaces/{id}/sessions/{deviceId}` | Member + Device owner | Save session state (ignores older `clientRev`) |
| `GET /api/workspaces/{id}/conflicts` | Member | List open conflicts |
| `POST /api/conflicts/{id}/resolve` | Member + Device owner (`MINE`/`CUSTOM` need `EDITOR`/`OWNER`) | Resolve conflict (`MINE`, `THEIRS`, `CUSTOM`); `409` if stale |
| `GET /api/workspaces/{id}/history` | Member | Paginated `op_log` audit timeline |
| `POST /api/workspaces/{id}/publish` | `OWNER` | Publish workspace (`409` if stale `lastSeq` or open conflicts) |
| `GET /api/workspaces/{id}/members` | `OWNER` | List workspace members |
| `PUT /api/workspaces/{id}/members` | `OWNER` | Add/update member role (blocks last-owner downgrade/removal) |
| `DELETE /api/workspaces/{id}/members/{userId}` | `OWNER` | Remove member (blocks last-owner removal) |
| `POST /api/ws-ticket` | JWT | Issue single-use 30-second WebSocket auth ticket |
| `WS /ws?ticket=...` | Single-use ticket | Real-time workspace notices (`changed`, `session_changed`, `membership_changed`) |

---

## Single-Origin Production Deployment

Build and run the multi-stage container image (bundles Vite `dist/` inside Spring Boot):
```bash
docker build -t statesync:prod .
docker run -p 8080:8080 \
  -e DB_URL=jdbc:postgresql://host.docker.internal:5433/statesync \
  -e DB_USER=statesync \
  -e DB_PASSWORD=your_strong_password \
  -e JWT_SECRET=your_at_least_32_byte_random_jwt_secret_key \
  statesync:prod
```

> **HTTPS Requirement for PWA / Service Worker**: Browsers only register and activate Service Workers (`sw.js`) on `https://` origins (or `localhost` during local development). Behind a reverse proxy (Caddy, Nginx, ALB), terminate TLS (`https://` + `wss://`) and forward `/api` and `/ws` to port `8080`.

---

## Known Limitations
- **Single-node WebSocket registry**: Active WebSocket sessions are kept in memory per backend instance; scaling beyond one backend pod requires a shared pub/sub broker (e.g. Redis) for cross-pod notice fan-out.
- **Unpushed offline edits stay local**: Offline edits and drafts written while disconnected cannot physically reach another device until the originating device reconnects and pushes them (mitigated via the 30-second device staleness warning on the Resume card).
- **Coarse per-field granularity**: Concurrent edits to the same widget field (`title`) produce an explicit conflict dialog; live character-by-character rich-text co-editing and live cursors are intentionally out of scope.
