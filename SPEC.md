# Build StateSync Web

## 1. Problem and product
Hackathon problem: reconstruct a user's exact working state across devices (UI position, unsaved work, workflow stage, selected component, temporary calculations, navigation, permissions, partially completed actions), covering state capture, synchronization, conflict resolution, cross-device recovery and offline/online transition.

Product: a dashboard builder where unfinished work resumes on any device. Pitch: "Don't just save data. Resume the work." One workspace = one dashboard.

Roles: OWNER (view, edit, publish, manage members), EDITOR (view, edit), VIEWER (view only).

4-step wizard:
1. Data: choose one of two built-in sample datasets (sales, signups).
2. Widgets: add KPI card, bar chart, line chart or table; reorder with up/down buttons; delete.
3. Configure: title, metric, group by, color. Values are a draft until "Apply".
4. Publish: preview, checklist, publish.

Other screens: Login/Register (includes device name), dashboard list, Resume card, conflict dialog, history timeline, members page.

Out of scope: live cursors, rich-text co-editing, external data sources, AI features, native apps.

## 2. Stack and structure
- `backend/`: Java 21, Spring Boot 4.1.x, Maven wrapper. Web, Security, OAuth2 Resource Server (JWT), Data JPA, Validation, WebSocket, Flyway, PostgreSQL, Testcontainers. Generate it from start.spring.io. Package `com.statesync` with `auth`, `workspace`, `sync`, `session`, `realtime`, `common`.
- `frontend/`: React, TypeScript, Vite, Zustand, Dexie, React Router, Recharts, Tailwind, vite-plugin-pwa, Vitest. Folders `api`, `db`, `sync`, `store`, `pages`, `components`.
- Root: `docker-compose.yml` with `postgres:17` (database and user `statesync`, local password from `DB_PASSWORD` with a dev default, named volume, healthcheck).
- Vite proxies `/api` and `/ws` to port 8080. Production: one origin, Spring Boot serves the React build.
- Secrets from environment variables (`DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`); dev defaults only in a local profile.

## 3. Rules that must never break
1. UI state = server-confirmed fields + unsent outbox ops + open conflicts ("mine" value).
2. Conflicts are decided by versions, never by client clocks.
3. Every op has a unique `opId`; a retry returns the stored result.
4. The server checks membership, role and device ownership on every request.
5. One sync request is one transaction with the workspace row locked (`SELECT ... FOR UPDATE`).
6. WebSocket notices are sent only after commit.
7. Never silently drop an unsynced, conflicting or rejected change.

## 4. Database (Flyway `V1__init.sql`)
- `app_user(id uuid pk, email unique, password_hash)`
- `device(id uuid pk, user_id fk, name, last_seen_at, pending_count)`
- `workspace(id uuid pk, name, last_seq bigint default 0, created_at)`
- `membership(workspace_id, user_id, role)` pk(workspace_id, user_id)
- `field_state(workspace_id, path, value jsonb, version int, updated_seq bigint, updated_by_device uuid)` pk(workspace_id, path); index(workspace_id, updated_seq)
- `op_log(op_id uuid pk, workspace_id, seq, user_id, device_id, type, path, value jsonb, base_version, base_seq, status, new_version, reason, created_at)`
- `conflict(id uuid pk, workspace_id, device_id, op_id, type, path, mine jsonb, theirs jsonb, theirs_version, resolved_at)`; one open conflict per (workspace, device, path)
- `session_snapshot(workspace_id, device_id, state jsonb, client_rev bigint, updated_at)` pk(workspace_id, device_id)

Field paths: `dashboard/title`, `dashboard/dataSource`, `dashboard/status`, `widgets/{uuid}/_exists|type|title|metric|groupBy|color|order`. `order` is a number; place between neighbours using the midpoint. A field that does not exist has version 0.

## 5. API (all under `/api`, JWT except register and login)
- `POST /auth/register`, `POST /auth/login`
- `POST /devices`; `POST /devices/{id}/heartbeat` `{pendingCount}`
- `GET|POST /workspaces`
- `POST /workspaces/{id}/sync` (any member; ops need EDITOR or OWNER)
- `GET /workspaces/{id}/sessions` (this user's devices, with device name, lastSeenAt, pendingCount); `PUT /workspaces/{id}/sessions/{deviceId}` `{clientRev, state}`
- `GET /workspaces/{id}/conflicts`; `POST /conflicts/{id}/resolve` `{choice: MINE|THEIRS|CUSTOM, value, theirsVersion}`
- `GET /workspaces/{id}/history` (paginated)
- `POST /workspaces/{id}/publish` `{lastSeq}` (OWNER)
- `GET|PUT /workspaces/{id}/members` (OWNER; add by email, change role; the last owner cannot be removed)
- `POST /ws-ticket` (single use, 30 seconds); WebSocket `/ws?ticket=...`, message `{type:"changed", workspaceId, latestSeq}`, only to members

Sync request: `{deviceId, sinceSeq, ops:[{opId, type:"SET"|"DELETE", path, value, baseVersion, baseSeq}]}`
Sync response: `{results:[{opId, status:"APPLIED"|"CONFLICT"|"REJECTED", newVersion, reason}], changes:[{path, value, version, seq}], latestSeq, role}`
Errors: consistent JSON body; 400 validation, 401, 403, 404, 409 stale.

## 6. Server sync logic
For each op in order:
- `opId` already logged: return the stored result.
- Caller is VIEWER, or path/value fails the allow-list and type validation: REJECTED. Clients may not SET `dashboard/status`.
- Edit on a deleted widget: CONFLICT. Delete of an already deleted widget: APPLIED, no change.
- DELETE (path `widgets/{id}`): if another device changed any field of that widget after `baseSeq`, CONFLICT; otherwise set `_exists=false` (tombstone).
- SET: `baseVersion` equals current version: apply. Same value as current: APPLIED, no change. Path ends in `/order`: last write wins. Otherwise: CONFLICT.
- Apply = increment `last_seq`, increment field version, set `updated_seq` and `updated_by_device`. Any applied edit sets a published dashboard back to DRAFT.
- Log every op.
Return `changes` = fields with `updated_seq > sinceSeq`.

Resolve: if the field changed since `theirsVersion`, return 409 with the new value. MINE/CUSTOM applies a new versioned value; THEIRS only closes the conflict. Edit-versus-delete offers "Keep widget" (restore and apply my value) or "Delete".

Publish: lock the workspace; if `lastSeq` is stale or there are open conflicts, return 409; otherwise set status PUBLISHED with a new seq.

## 7. Client sync and offline
- One Dexie database per user: `fields`, `outbox` (PENDING, INFLIGHT, REJECTED), `conflicts`, `sessions`, `meta` (lastSeq, role).
- On edit: create op with `baseVersion` from `fields`, store it, update UI. Merge into an existing PENDING op for the same path, keeping its original `baseVersion`. Never modify an INFLIGHT op.
- While a conflict is open on a field, show it and disable editing of that field.
- Sync triggers: 500 ms after an edit, `online` event, WebSocket notice, tab visible, every 15 s. Backoff 1 s up to 30 s. Use `navigator.locks` so one tab syncs at a time.
- On APPLIED: update `fields`, remove op, and set `baseVersion` of any pending op on the same path to `newVersion`. Never update a pending op's `baseVersion` from another device's changes.
- On CONFLICT: remove from outbox and show it. On REJECTED: keep as a visible draft.
- On app start, resend INFLIGHT ops with the same `opId`.
- On 401, ask to log in again and keep the outbox. Warn before logout with pending ops.
- Service worker caches the app shell, never `/api`.
- Offline toggle in the UI that blocks both HTTP sync and the WebSocket (for the demo).
- Publish and conflict resolution are online only.

## 8. Session capture and resume
Session state per device:
`{route, step, selectedWidgetId, openPanel, drafts:{widgetId:{values, baseVersions}}, pendingAction:{type:"PUBLISH", checked:[]}}`
- Save locally at once; upload debounced 1 s. The server ignores an older `clientRev`.
- Applying a draft uses its stored `baseVersions`, so stale drafts raise conflicts.
- On opening a dashboard, show a Resume card from the latest other device: "On Laptop A you were configuring <widget>, step 3 of 4", with unapplied changes, "Resume" and "Start fresh".
- Resume restores route, step, selection, drafts and pending action, then scrolls to the widget. Handle a deleted widget with a clear message.
- Heartbeat every 10 s. If the source device was not seen for 30 s, say it may be offline and may hold changes not shown here.
- Previews and totals are recalculated, never synced. Permissions always come from the server.

## 9. UI quality
Clean, distinctive, responsive for laptop and tablet. Loading, empty and error states everywhere. Sync badge: Synced, Syncing, Offline (n pending), Conflicts (n). Offline banner: "Offline. Changes are safe on this device." Touch-friendly buttons. Disabled controls for VIEWER (server still enforces).

## 10. Phases
- Phase 0, setup: repo, `.gitignore`, Docker Postgres, backend, frontend, proxy. Done when: React shows the backend health response.
- Phase 1, auth and builder: migration, entities, auth, devices, workspaces, permissions, wizard, widgets, sample data. Done when: a user logs in and builds a dashboard.
- Phase 2, sync backend: sync API and tests. Done when: all sync tests pass.
- Phase 3, offline client: Dexie, outbox, engine, PWA, badge, offline toggle, WebSocket. Done when: edits made offline survive a refresh and reach a second browser after reconnecting.
- Phase 4, resume: sessions, heartbeat, drafts, Resume card. Done when: a second device opens the same step, widget and half-filled form.
- Phase 5, conflicts and permissions: conflict UI, publish, members, rejected drafts. Done when: both conflict types and a role revocation work.
- Phase 6, finish: timeline, tablet layout, seed data (owner, editor, viewer demo users, local profile only), multi-stage Dockerfile, SPA fallback, README.

## 11. Required tests
Same `opId` twice applies once; different fields both survive; same title gives one conflict; delete versus edit in both orders conflicts; five offline edits to one field give one op and no false conflict; editing during a push gives no false conflict; viewer op rejected; non-member 403; 20 parallel syncs give unique `seq` and no lost update; offline edit survives closing the tab.
Use JUnit with Testcontainers for the backend and Vitest for outbox and projection logic.

## 12. Final deliverables
- README: run steps, architecture diagram, API list, deployment (HTTPS is required for the service worker), known limitations.
- `DEMO.md`: a 3-minute script (build on laptop, go offline, edit, resume on tablet, conflicting title, reconnect, resolve, timeline) and judge questions with honest answers: why not CRDT, duplicate requests, concurrent syncs, wrong clocks, unsent offline data cannot reach another device, scaling, security.
- A final report: what works and was tested, what I must verify by hand, what is not done.
