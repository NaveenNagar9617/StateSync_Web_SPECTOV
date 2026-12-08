# StateSync Web — 5-Minute Demo Video Guide & Teleprompter Script

---

## 1. What StateSync Web Is (Quick Summary)
**StateSync Web** (*"Don't just save data. Resume the work."*) is an offline-first, real-time collaborative **Dashboard Builder** built with **Spring Boot 4.1.3 (Java 21)**, **PostgreSQL 17 (Flyway)**, and **React + TypeScript + Dexie (IndexedDB) + WebSockets + Vite PWA**.

Instead of saving only final submitted data, it captures and synchronizes:
- **Dashboard data & widgets** across a 4-step wizard (`Data`, `Widgets`, `Configure`, `Publish`)
- **Offline edits** queued in per-user IndexedDB (`outbox`) with unique `opId`s
- **Live cross-device working state** (`route`, `step`, `selectedWidgetId`, `unapplied drafts`, `publish checklist`)
- **Version-based conflicts** (`VALUE` and `EDIT_VS_DELETE` in both orders) without relying on client clocks
- **Strict RBAC** (`OWNER`, `EDITOR`, `VIEWER`) and **Rejected Drafts** preservation so nothing is ever silently dropped

---

## 2. How to Run & Test

- **Start Postgres & App (Single-Origin Docker on `http://localhost:8080`):**
  ```powershell
  cd d:\spectov
  docker compose up -d --wait
  docker run --rm -p 8080:8080 --network spectov_default `
    -e DB_URL=jdbc:postgresql://statesync-postgres:5432/statesync `
    -e DB_USER=statesync `
    -e DB_PASSWORD=statesync_dev_password `
    -e JWT_SECRET=statesync-local-dev-jwt-secret-change-in-production-32bytes `
    -e SPRING_PROFILES_ACTIVE=local `
    statesync:prod
  ```
- **Run Automated Tests (Docker Desktop running):**
  - Backend (13 JUnit + Testcontainers tests): `cd d:\spectov\backend; .\mvnw.cmd test`
  - Frontend (13 Vitest tests + build): `cd d:\spectov\frontend; npm test; npm run build`

---

## 3. Pre-Recording Setup (30 Seconds)
1. Place **two Chrome windows side-by-side (50% | 50%)** at **90% zoom** (`Ctrl` + `-`):
   - **Left Window (`Owner Laptop`)**: Regular Chrome at `http://localhost:8080` -> click **`Owner`** -> **`Sign In & Register Device`** -> click **`+ New Dashboard`** -> create **`Q4 Revenue Dashboard`** -> leave it on **Step 1**.
   - **Right Window (`Tablet B`)**: Incognito Chrome (`Ctrl + Shift + N`) at `http://localhost:8080` -> click **`Owner`** -> set **Device Name** to **`Tablet B`** -> click **`Sign In & Register Device`** -> stay on the **Dashboards List**.

---

## 4. 5-Minute Teleprompter Script (Actions + Exact Spoken Words)

### Scene 1: Problem & Pitch (0:00 – 0:35)
- **[ACTION]** Show Left Window (`Q4 Revenue Dashboard`, Step 1) and Right Window (Dashboards List).
- **[SPEAK]**
  > "Hello everyone. Most web applications only save your work when you click a final Save button. In reality, if you are halfway through a multi-step wizard, have half-filled configuration fields, lose internet access, or switch from a laptop to a tablet, your working context is lost.
  >
  > To solve this, we built **StateSync Web** — *'Don't just save data. Resume the work.'* It is an offline-first, real-time collaborative dashboard builder that captures, synchronizes, and resumes your exact working state across devices."

---

### Scene 2: 4-Step Wizard & Live Charts (0:35 – 1:25)
- **[ACTION]** In **Left Window (`Owner Laptop`)**:
  1. Select **`Global Sales Telemetry`** -> click **`Continue to Widgets ->`**.
  2. Click **`Add KPI Card`**, **`Add Bar Chart`**, and **`Add Line Chart`**.
  3. Move one widget using the **Up (`↑`)** arrow.
  4. Click **`Continue to Configure ->`**, edit a widget title to show **`Unapplied Draft`**, then click **`Apply Changes`**.
- **[SPEAK]**
  > "Every workspace is one dashboard built through a 4-step wizard. In Step 1, we choose a dataset—Sales Telemetry or Product Signups. In Step 2, we add KPI cards, Bar charts, Line charts, or Tables and reorder them with touch-friendly Up and Down buttons. Ordering uses numeric midpoints with last-write-wins semantics so layout moves never block each other.
  >
  > In Step 3, we configure a widget's title, metric, grouping, and color. Changes remain an Unapplied Draft until you click Apply, while Recharts recalculates the live preview directly on the client."

---

### Scene 3: Offline Mode, Refresh Survival & Real-Time Sync (1:25 – 2:15)
- **[ACTION]**
  1. In **Right Window (`Tablet B`)**, open **`Q4 Revenue Dashboard`**.
  2. In **Left Window**, click **`Go Offline`** -> go to **`1. Data`** and change the title to **`Q4 Revenue (Offline)`** -> go to **`2. Widgets`** and click **`Add Table`**.
  3. Press **`F5` (Refresh)** in Left Window — show it stays offline with edits preserved.
  4. Click **`Go Online`** in Left Window — watch it become **`Synced`** and watch **Right Window** update automatically.
- **[SPEAK]**
  > "Now let's test offline-to-online transitions. Clicking Go Offline blocks both HTTP sync and WebSockets. While offline, I rename the dashboard and add a Table widget. Every edit is saved in a per-user Dexie IndexedDB outbox with a unique `opId`, and multiple edits to the same field automatically merge into one operation.
  >
  > When I refresh the browser, nothing is lost because UI state is always projected as: server-confirmed fields plus unsent outbox ops plus open conflicts. Once I click Go Online, Spring Boot executes the sync in a single `SELECT ... FOR UPDATE` transaction and emits a post-commit WebSocket notice, updating Tablet B in real time with no refresh."

---

### Scene 4: Cross-Device Session Capture & Resume (2:15 – 3:05)
- **[ACTION]**
  1. In **Right Window (`Tablet B`)**, click the back arrow (`<-`) to return to Dashboards List.
  2. In **Left Window (`Owner Laptop`)**, open **`3. Configure`**, select the **Bar Chart**, type **`EMEA Pipeline (Draft)`**, and click the **Amber** color — **do NOT click `Apply Changes`**. Wait 2 seconds.
  3. In **Right Window (`Tablet B`)**, reopen **`Q4 Revenue (Offline)`** -> point to the **`Resume Across Devices`** card -> click **`Resume`**.
- **[SPEAK]**
  > "Here is the core highlight: cross-device resume. On the laptop, I am halfway through configuring the Bar Chart and haven't clicked Apply yet. StateSync saves my route, step, selected widget, unapplied drafts with their `baseVersions`, and checklist state locally at once, uploads after a 1-second debounce using monotonic `clientRev` numbers, and sends a device heartbeat every 10 seconds.
  >
  > When I open the dashboard on Tablet B, the Resume card tells me what I was doing on Owner Laptop. One click on Resume brings me directly to Step 3 with the same widget and my half-filled form intact. And if a source device goes unseen for over 30 seconds, the UI warns that it may be offline and hold unsent edits."

---

### Scene 5: Version-Based Conflict Resolution (3:05 – 3:55)
- **[ACTION]**
  1. In **Left Window**, click **`Go Offline`**, change the Bar Chart title to **`Laptop Forecast`**, and click **`Apply Changes`**.
  2. In **Right Window (online)**, change the same Bar Chart title to **`Tablet Forecast`** and click **`Apply Changes`**.
  3. In **Left Window**, click **`Go Online`** -> click **`Review & Resolve`** -> enter **`Global Merged Forecast`** under Custom Value -> click **`Apply Custom`** -> watch Right Window update live.
- **[SPEAK]**
  > "For conflicts, we never rely on client clocks because device times can be wrong. Conflicts are decided strictly by server field versions and sequence numbers. When the laptop reconnects with a stale `baseVersion`, the server prevents silent overwriting, records a conflict, and locks the conflicted field.
  >
  > Users can choose Keep Mine, Use Theirs, or Custom—and delete-versus-edit conflicts are handled cleanly in both orders. If the server changes again while you decide, the server returns HTTP 409 with the latest value. Once resolved, WebSockets broadcast the update to all connected devices."

---

### Scene 6: Publish, RBAC, Rejected Drafts & Audit History (3:55 – 4:35)
- **[ACTION]**
  1. In **Left Window**, go to **`4. Publish`**, check the **Reviewer Sign-Off** boxes, and click **`Publish Dashboard`**.
  2. Click **`Members`** in the header to show `OWNER`, `EDITOR`, and `VIEWER` roles (and last-owner protection).
  3. Go back and click **`History`** to scroll through the paginated `op_log` timeline.
- **[SPEAK]**
  > "Publishing is restricted to `OWNER` and blocked with HTTP 409 if the workspace sequence is stale or any conflict is open, and any subsequent edit automatically reverts the dashboard back to DRAFT.
  >
  > Every endpoint validates workspace membership, role, and device ownership. If an Editor is downgraded to VIEWER while offline, their rejected edits remain visible in a Rejected Drafts panel rather than being silently dropped. Finally, the History timeline provides a full server-verified audit log across users and devices."

---

### Scene 7: Architecture, Tests & Closing (4:35 – 5:00)
- **[ACTION]** Briefly show [README.md](README.md) architecture diagram in VS Code (or stay on the live dashboard).
- **[SPEAK]**
  > "Under the hood, the backend uses Java 21, Spring Boot 4.1.3, Spring Security 7 with HS256 JWTs and 30-second single-use WebSocket tickets, Flyway, and PostgreSQL 17. The frontend uses React, TypeScript, Zustand, Dexie, Recharts, Tailwind CSS, and Vite PWA, deployed as a single-origin multi-stage Docker container.
  >
  > The system is verified by 13 Testcontainers PostgreSQL integration tests—including 20 concurrent parallel syncs—and 13 Vitest client outbox and projection tests. That is **StateSync Web**: *Don't just save data. Resume the work.* Thank you!"
