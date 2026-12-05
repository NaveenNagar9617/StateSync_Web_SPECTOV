# StateSync Web — 3-Minute Live Demo & Judge Q&A

---

## 3-Minute Demo Script

### Setup (Before Timer Starts)
- Start Postgres + Backend (`local` profile) + Frontend (or single-origin Docker container).
- Open **Browser Window A ("Laptop A")** and **Browser Window B ("Tablet B", e.g. Incognito / second profile)** resized to a tablet viewport (`768px` width).

### Minute 0:00 – 0:45 — Build on Laptop A & Go Offline
1. In **Laptop A**, sign in as `owner@statesync.dev` / `password123` (Device Name: `Owner Laptop`) and open `"Executive Revenue Overview"`.
2. In **Step 1 (Data)**, verify `Global Sales Telemetry` (`sales`) is selected, then advance to **Step 2 (Widgets)**.
3. Add a **Line Chart** widget and move it up using the touch-friendly Up/Down buttons. Notice the Sync badge shows `Synced`.
4. Click **Go Offline** in the top header. The amber banner appears: `"Offline. Changes are safe on this device."`
5. While offline, change the dashboard title in Step 1 to `"Q4 Offline Forecast"` and add a **Table** widget in Step 2. Refresh the browser (`F5`) — **all offline edits persist immediately from IndexedDB (`Offline (n pending)`).**

### Minute 0:45 – 1:45 — Cross-Device Resume on Tablet B
1. Click **Go Online** on **Laptop A** so its offline edits sync (`Synced`).
2. Go to **Step 3 (Configure)** on **Laptop A**, select `"Total Pipeline Revenue"`, and type `"Global Pipeline (Draft)"` + change color to Amber **without clicking Apply**.
3. Switch to **Tablet B**, sign in as `owner@statesync.dev` / `password123` (Device Name: `Tablet B`), and open `"Executive Revenue Overview"`.
4. **Tablet B** immediately displays the **Resume Card**:
   > *"On Owner Laptop you were configuring Total Pipeline Revenue, step 3 of 4 — 1 unapplied draft field"*
5. Click **Resume** on **Tablet B**: Tablet B jumps straight to **Step 3**, selects `"Total Pipeline Revenue"`, pre-fills `"Global Pipeline (Draft)"` & Amber color, and scrolls directly to the widget!

### Minute 1:45 – 2:30 — Conflicting Title, Reconnect & Resolve
1. On **Tablet B**, click **Apply Changes** on `"Total Pipeline Revenue"` -> syncs to `"Global Pipeline (Draft)"` (`v2`).
2. Now on **Laptop A**, click **Go Offline**, edit `"Total Pipeline Revenue"` title to `"Laptop Forecast Title"`, click **Apply Changes** (queued with `baseVersion: 1`), then click **Go Online**.
3. The server detects `baseVersion (1) != currentVersion (2)` and returns `CONFLICT`. The badge turns red (`Conflicts (1)`) and the conflicted title input locks.
4. Click **Review & Resolve** -> **ConflictDialog** shows **Mine (`"Laptop Forecast Title"`)** vs **Theirs (`"Global Pipeline (Draft)"`, v2)** plus a **Custom** field. Enter `"Global & Laptop Merged"` and click **Apply Custom**.
5. Notice **Tablet B** updates automatically via WebSocket `{type: "changed"}` in real time without refreshing!

### Minute 2:30 – 3:00 — Publish & Audit Timeline
1. On **Step 4 (Publish)**, review the live Recharts preview and readiness checklist, then click **Publish Dashboard** (`PUBLISHED`).
2. Open **History** to show the complete, paginated server-verified `op_log` timeline (who edited what, on which device, sequence number, version transition, and conflict resolution).

---

## Judge Questions & Honest Engineering Answers

### 1. Why didn't you use CRDTs?
Dashboards have structured fields (`title`, `metric`, `groupBy`, `color`, `order`) rather than continuous freeform prose. A CRDT (like Yjs/Automerge) adds payload overhead and **silently** picks a winner on scalar values like widget titles or metrics—which is dangerous in business analytics where silent overwrites corrupt meaning. Instead, we use **per-field optimistic versioning** (`baseVersion`) for meaningful fields (surfacing explicit user-resolved conflicts), **midpoint numeric ordering with LWW** for widget `order`, and **tombstones** (`_exists=false`) for delete-vs-edit safety.

### 2. How do you handle duplicate requests or flaky mobile networks?
Every client mutation gets a UUID `opId` persisted in IndexedDB (`outbox`) **before** any network call. While pushing, ops move to `INFLIGHT` and are never modified; if the tab closes or the network drops mid-response, startup resends `INFLIGHT` ops with the exact same `opId`. On the server, `SyncService` checks `op_log` by `opId` primary key first—if already processed, it returns the stored `status` and `newVersion` without re-applying or bumping `seq`.

### 3. How do you prevent race conditions during concurrent syncs?
Every `POST /api/workspaces/{id}/sync` request runs in a single database transaction that acquires a PostgreSQL row-level pessimistic lock (`SELECT ... FROM workspace WHERE id = :id FOR UPDATE`) before checking versions or incrementing `last_seq`. Even 20 concurrent sync threads serialize cleanly at the database level, producing strictly monotonic, gap-free `seq` numbers with zero lost updates.

### 4. What if a device's system clock is wrong by hours or days?
Sync correctness and conflict detection **never** inspect client clocks (`Date.now()` is only used for local IndexedDB insertion ordering and UI relative timestamps). Conflicts depend strictly on server-assigned integer field `version`s and workspace `seq` numbers. The only place wall-clock time appears in UX is the server-computed `lastSeenAt` heartbeat age (`> 30 s`), which uses the server's own clock for both storage and comparison.

### 5. Can Tablet B see changes Laptop A made while Laptop A is still offline?
**No—physically impossible without connectivity.** Any unsent edits live exclusively in Laptop A's IndexedDB outbox until Laptop A comes online. We are honest about this in the UI: when Laptop A's server heartbeat `lastSeenAt` is older than 30 seconds (or reports `pendingCount > 0`), the Resume card warns: *"Owner Laptop was last seen Xs ago — it may be offline and may hold changes not shown here."*

### 6. How does this scale?
Locking is scoped per-workspace (`SELECT ... FOR UPDATE` on a single `workspace` row), so unrelated workspaces never contend. Incremental pulls (`updated_seq > sinceSeq` backed by `idx_field_state_seq`) transfer only changed fields rather than full documents. The current limitation is our in-memory WebSocket session registry, which assumes one backend instance; horizontal scaling across multiple Spring Boot instances simply swaps `StateSyncWebSocketHandler`'s local fan-out for a Redis Pub/Sub channel.

### 7. How is security enforced?
- **Authentication**: Stateless HMAC-SHA256 JWTs (`Authorization: Bearer ...`) with BCrypt-hashed passwords.
- **Authorization on every request**: The backend checks workspace `membership`, `role` (`OWNER` / `EDITOR` / `VIEWER`), and `device.user_id == jwt.sub` on every endpoint—disabling UI controls for `VIEWER` is purely UX, while the server rejects unauthorized ops (`REJECTED`) and blocks unauthorized endpoints (`403`).
- **WebSockets**: Browser JS cannot attach custom `Authorization` headers to `new WebSocket(...)`, so `/api/ws-ticket` issues a 30-second single-use opaque ticket (never putting the long-lived JWT in a URL query string), and broadcasts check current workspace `membership` in PostgreSQL before delivering every message.
