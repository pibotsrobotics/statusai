# Machine — Complete Product & Technical Reference

> A full-stack project management system built for agencies and freelancers who manage multiple clients and projects. Includes an admin workspace and a separate client-facing portal — both living in the same application.

---

## Table of Contents

1. [What Is Machine?](#1-what-is-machine)
2. [Architecture Overview](#2-architecture-overview)
3. [Running the App Locally](#3-running-the-app-locally)
4. [User Roles & Authentication](#4-user-roles--authentication)
5. [Admin Workspace — Feature by Feature](#5-admin-workspace--feature-by-feature)
   - [Dashboard](#51-dashboard)
   - [Projects](#52-projects)
   - [Tasks](#53-tasks)
   - [Clients](#54-clients)
   - [Reports](#55-reports)
   - [Meetings](#56-meetings)
   - [Client Requests](#57-client-requests)
   - [Archived](#58-archived)
   - [Recently Deleted](#59-recently-deleted)
   - [Settings](#510-settings)
6. [Client Portal — Feature by Feature](#6-client-portal--feature-by-feature)
7. [Keyboard Shortcuts — Complete Reference](#7-keyboard-shortcuts--complete-reference)
8. [Command Palette](#8-command-palette)
9. [Quick Create Modal (⌘=)](#9-quick-create-modal-)
10. [Database Schema](#10-database-schema)
11. [API Reference](#11-api-reference)
12. [Frontend Architecture](#12-frontend-architecture)
13. [Component Library](#13-component-library)
14. [Audit Log System](#14-audit-log-system)
15. [Design System & Theming](#15-design-system--theming)
16. [File & Folder Structure](#16-file--folder-structure)

---

## 1. What Is Machine?

Machine is a private, self-hosted project management tool designed around the idea that an agency or freelancer has **clients**, **projects**, **tasks**, **meetings**, and **reports** — and needs both an internal workspace to manage all of it and a clean portal where clients can see what's happening and raise requests.

The core design principles:

- **Keyboard-first**: almost every action has a shortcut; power users never need to touch the mouse.
- **Two audiences, one app**: admins and clients use separate URL prefixes (`/` vs `/portal`) with separate auth, but they share the same database.
- **Full audit trail**: every create, update, and delete is recorded in an immutable audit log — visible in Settings.
- **Hierarchical projects**: a MainProject can contain multiple SubProjects. Tasks, reports, and meetings can belong to either level.
- **Soft deletes everywhere**: nothing is permanently gone until you explicitly purge it from the Recently Deleted page.

---

## 2. Architecture Overview

```
machine-v2/
├── apps/
│   ├── api/          ← Fastify v4 REST API (Node.js / TypeScript)
│   └── web/          ← React + Vite SPA (TypeScript)
├── packages/
│   └── db/           ← Prisma schema + migrations (SQLite)
└── data.db           ← SQLite database file (gitignored)
```

**Tech stack at a glance:**

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 |
| Package manager | pnpm 9 (workspaces) |
| API framework | Fastify v4 |
| ORM | Prisma 5 |
| Database | SQLite (`data.db` at repo root) |
| Frontend framework | React 18 |
| Build tool | Vite 5 |
| Routing | React Router v6 |
| Data fetching | TanStack Query v5 |
| Styling | Tailwind CSS v3 |
| Component primitives | cmdk (command palette), Radix-based |
| Icons | Lucide React |
| Notifications | Sonner |
| Markdown rendering | react-markdown + remark-gfm |

**Request flow:**

```
Browser → Vite dev server (port 5173)
              ↓ /api/* proxy
         Fastify API (port 3099)
              ↓
         Prisma ORM
              ↓
         SQLite (data.db)
```

> **Important:** `VITE_API_URL` must **not** be set in `.env`. All API calls go through Vite's proxy (`/api → localhost:3099`). Setting `VITE_API_URL` bypasses the proxy, breaks cookie-based auth, and causes CORS errors.

Authentication is **session-cookie based** (not JWT). A `session_token` HTTP-only cookie is set on login and validated by the `requireAdmin` / `requireClientAuth` middleware on every protected route.

---

## 3. Running the App Locally

### Prerequisites

- Node.js 20+
- pnpm 9+

### First-time setup

```bash
cd "machine-v2"
pnpm install

# Generate the Prisma client
cd packages/db
npx prisma generate
npx prisma migrate deploy    # or `migrate dev` to run new migrations interactively

# Seed the admin user (if starting fresh)
# Create manually via prisma studio or the /api/v1/auth/register endpoint
```

### Start the API

```bash
cd apps/api
DATABASE_URL="file:/Users/<you>/Desktop/side projects/machine-v2/data.db" \
SESSION_SECRET="machine-secret-key-for-development-only-32chars" \
PORT=3099 \
node_modules/.bin/tsx src/index.ts
```

### Start the web app

```bash
cd apps/web
pnpm dev        # starts on http://localhost:5173
```

### Default credentials

| Role | Email | Password |
|---|---|---|
| Admin | `admin@machine.local` | `machine123` |
| Client | *(set per client)* | `client123` |

---

## 4. User Roles & Authentication

There are two completely separate auth flows:

### Admin (`/login`)

- Standard email + password login
- Session stored in `sessions` table with a 30-day expiry
- CSRF token validated on mutating requests
- Role stored in `users.role = "admin"`
- Access to the full admin workspace at `/`

### Client (`/portal` — same login page, different redirect)

- Clients log in via their email + password at `/login`
- On successful login, if the user has a `ClientUser` record, they are redirected to `/portal`
- Clients only see projects they have been explicitly linked to
- Role stored in `users.role = "client"`

### How client accounts are created

1. Admin creates a **Client** record (name, email, company, etc.)
2. Admin goes to the Client detail page and generates portal credentials — this creates a `User` with `role = "client"` and a `ClientUser` link record
3. Admin links the client to one or more projects (MainProject or SubProject)
4. Client can now log in at `/login` and will land on `/portal`

---

## 5. Admin Workspace — Feature by Feature

### 5.1 Dashboard

**Route:** `/`  
**Shortcut:** `g d`

The dashboard is a real-time operational overview. It is split into two sections:

**Stats row** — four cards:
- Open tasks
- Overdue tasks (red highlight when > 0)
- Active projects
- Completed tasks (last 30 days)

**Focus board** — three collapsible sections that surface the most urgent items:

| Section | What it shows |
|---|---|
| **Follow-ups due** | Tasks with a `followUpDate` that has passed — tasks where you left a note saying "check back on this date" |
| **Monitoring due** | Tasks in `monitoring` status whose `monitoringNextCheck` date has passed. You can "All clear" them directly from the dashboard without opening the task |
| **In Progress** | All tasks currently in `in_progress` status with quick-action buttons to mark done or move to monitoring |

Each task row shows: title, project color dot, priority dot, status badge, and quick-action buttons. Clicking a task title navigates to the task detail page.

---

### 5.2 Projects

**Route:** `/projects`  
**Shortcut:** `g p`

Projects have two levels:

#### Main Projects

The top-level container. Each has:
- **Name** — free text
- **Color tag** — one of: `zinc`, `slate`, `rose`, `amber`, `emerald`, `sky`, `violet`, `fuchsia`, `teal` — displayed as a colored dot everywhere in the app
- **Status** — `active` | `on_hold` | `completed` | `archived`
- **Notes** — markdown-supported free-text field

The project list page shows all non-archived, non-deleted main projects with their color, status, sub-project count, and task summary.

Clicking a project opens the **Main Project Detail Page** which shows:
- Project header (edit inline)
- List of sub-projects (with create button)
- Linked clients (with role: owner / stakeholder / viewer)
- Tasks belonging to this project (filterable by status)
- Reports written for this project
- Meetings logged for this project

#### Sub-Projects

Sub-projects live inside a main project. They add:
- **Start date** and **Target date** — useful for sprints or phases
- Their own task, report, and meeting lists
- Can also have clients linked directly to them

**Route pattern:** `/projects/:mainId/sub/:subId`

#### Creating projects

- Full-page form at `/projects/new` (`⌘N` shortcut available from the new task form; for projects use the Quick Create modal `⌘=` → `4`)
- Quick Create modal: `⌘=` → press `4` → fill name + pick color → Create

---

### 5.3 Tasks

**Route:** `/tasks`  
**Shortcut:** `g t`

Tasks are the core work unit. Every task belongs to either a MainProject or a SubProject (never both).

#### Task fields

| Field | Type | Notes |
|---|---|---|
| Title | string | Required |
| Description | markdown | Full markdown editor |
| Status | enum | `open`, `in_progress`, `done`, `closed`, `monitoring`, `linked_out` |
| Priority | enum | `low`, `medium`, `high`, `urgent` |
| Assigned client | relation | Optional — assigns a client to this task |
| Due date | date | Optional |
| Close reason | string | Required when closing a task |
| Monitoring interval | integer (days) | When status = `monitoring`, sets how often to check |

#### Task statuses explained

- **open** — not yet started
- **in_progress** — actively being worked on
- **done** — completed, still tracked
- **closed** — resolved with a close reason; excluded from active views
- **monitoring** — periodically checked; `monitoringNextCheck` auto-calculated from interval
- **linked_out** — task exists as a result of a client request linking

#### Task updates (activity thread)

Each task has an append-only updates thread. Each update can have:
- A markdown body (notes, progress updates, decisions)
- An optional **follow-up date** — surfaces the task in the dashboard's "Follow-ups due" section on that date

#### Task links (vertical timeline)

Tasks can be linked to other tasks with a relationship type:

| Type | Meaning |
|---|---|
| `related` | Loosely related work |
| `blocks` | This task blocks another |
| `blocked_by` | This task is blocked by another |
| `duplicate` | Duplicate of another task |

Linked tasks are shown in the task detail page as a **vertical scrollable timeline** — each item shows the task title (strikethrough if done/closed), status badge, priority dot, project name, and due date. Clicking any item navigates directly to that task.

#### Creating tasks

Three ways:
1. **`c` key** anywhere — opens a quick-add floating dialog (pre-selects project if you're on a project page)
2. **`⌘N`** — opens the full new task page `/tasks/new`
3. **`⌘=` → `1`** — Quick Create modal → task form

---

### 5.4 Clients

**Route:** `/clients`  
**Shortcut:** `g c`

Clients are the people or companies you work for. Each client record holds:
- Name, company, email, phone, notes
- Portal login credentials (generate from the detail page)
- List of projects they are linked to (with their role)
- List of requests they have submitted through the portal

The client detail page shows all of this in one place, with the ability to:
- Edit client info
- Generate or reset portal password
- Link/unlink projects
- See all their past requests

---

### 5.5 Reports

**Route:** `/reports`  
**Shortcut:** `g r`

Reports are markdown documents attached to a project. They're typically used for progress reports, meeting summaries, or any written deliverable.

Each report has:
- **Title**
- **Body** — full markdown with live preview (rendered with `react-markdown` + GFM tables/checkboxes)
- **Period start / end** — optional date range the report covers
- **Project** — attached to a MainProject or SubProject

The report detail page is a full-screen editor. The list page shows all reports sorted by most recent, with their project color dot and creation date.

**Quick create:** `⌘=` → `2` — opens a lightweight form (title + optional notes + project selection) right inside the modal without navigating away.

---

### 5.6 Meetings

**Route:** `/meetings`  
**Shortcut:** `g m`

Meetings log scheduled or completed calls, syncs, and reviews. Each meeting has:
- **Title**
- **Meeting date**
- **Attendees** — free-form text (comma-separated names or emails)
- **Content** — full markdown notes/minutes
- **Project** — optionally attached to a MainProject or SubProject

The list page shows meetings sorted by date (most recent first). Meeting detail is a full editor page similar to reports.

**Quick create:** `⌘=` → `3` — uses the full `MeetingCreateEditDialog` component inside the modal.

---

### 5.7 Client Requests

**Route:** `/client-requests`  
**Shortcut:** none (navigate via sidebar)

This is the admin inbox for everything clients have submitted through the portal. Each request row shows:

- Client name + project name
- Request type (task / meeting / report / question / other)
- Title and description
- Current status badge
- **Linked entity** — if the admin accepted the request and created a task/meeting/report from it, that link is shown
- **Client's referenced entity** — if the client referenced an existing task/meeting/report when submitting, that is shown too

Expanding a row reveals:
- Full description
- Admin notes (editable)
- The client's reference link (e.g. "they linked this to Meeting: Q3 Review")
- Status change controls (accept, reject, mark in progress, complete)

When an admin **accepts** a request, they can:
- Create a new task directly from the request (auto-linked)
- Manually link an existing task, meeting, or report

---

### 5.8 Archived

**Route:** `/archived`  
**Shortcut:** `g a`

Shows all projects and clients that have been archived (soft-archived, not deleted). From here you can:
- View archived items
- Restore them to active
- Permanently delete them (moves to Recently Deleted)

---

### 5.9 Recently Deleted

**Route:** `/recently-deleted`  
**Shortcut:** `g /`

All soft-deleted tasks, projects, and meetings appear here. Items can be:
- **Restored** — moved back to their original location
- **Permanently deleted** — removed from the database forever

Soft deletes are tracked via `deletedAt` timestamps on each model.

---

### 5.10 Settings

**Route:** `/settings`

Settings has three tabs, navigable by clicking or from the command palette:

#### General tab

- **Account info** — display name, email (read-only)
- **Theme** — Light / Dark / System toggle (persisted in `localStorage`)
- **Password change** — current password + new password + confirm

#### System Logs tab (`/settings?tab=logs`)

A full audit log viewer. Every create, update, archive, delete, restore, and password-change in the system is recorded and viewable here.

Features:
- **Search** — filter by entity name (debounced)
- **Entity type filter** — Task, Project, Client, Meeting, Report, etc.
- **Action filter** — created, updated, deleted, archived, restored, etc.
- **Pagination** — 50 entries per page with next/prev controls
- **Expandable diff rows** — click any log entry to see the full before/after JSON diff
- **Actor column** — who made the change (admin name + email)
- **Timestamp** — formatted date + time

Color-coded action badges:
- Green — `created`
- Blue — `updated`
- Amber — `archived`, `restored`
- Red — `deleted`

#### Shortcuts tab (`/settings?tab=shortcuts`)

A formatted reference of every keyboard shortcut in the system, organized into groups: Navigation, Quick Create, Actions, Back Navigation. Rendered from the same `SHORTCUTS` constant used by the `?` overlay, so it's always in sync.

---

## 6. Client Portal — Feature by Feature

**URL prefix:** `/portal`

The portal is a completely separate, read-only-ish experience for clients. It shares the same database but has its own auth and its own UI.

### Portal Projects page (`/portal`)

Shows all projects the client has been linked to (MainProject or SubProject level). Each card shows project name, color, status, and sub-project count.

### Portal Project Detail (`/portal/projects/:id`)

Shows everything the client is allowed to see for a project:
- Project description and status
- **Tasks** — list of tasks in the project with status badges
- **Reports** — list of reports written for the project, with links to read them
- **Meetings** — upcoming and past meetings for the project

### Portal Requests (`/portal/requests`)

The client's own request history — all requests they've submitted with status tracking.

### New Request (`/portal/requests/new`)

Clients submit new requests here. The form includes:

- **Project selection** — dropdown of their accessible projects
- **Request type** — Task / Meeting / Report / Question / Other
- **Title** — required
- **Description** — optional detail
- **Reference an existing entity** (optional) — once a project is selected, the client can pick an existing task, meeting, or report from that project to reference in their request. This lets them say "I have a question about [specific task]" or "Can we schedule a follow-up to [specific meeting]?"

This context appears on the admin's Client Requests page when they expand the row.

---

## 7. Keyboard Shortcuts — Complete Reference

Press `?` anywhere to open the shortcuts overlay. These are also shown in **Settings → Shortcuts tab**.

### Navigation (from anywhere, not inside a text field)

| Shortcut | Action |
|---|---|
| `g` then `t` | Go to Tasks |
| `g` then `p` | Go to Projects |
| `g` then `c` | Go to Clients |
| `g` then `r` | Go to Reports |
| `g` then `m` | Go to Meetings |
| `g` then `a` | Go to Archived |
| `g` then `d` | Go to Dashboard |
| `g` then `/` | Go to Recently Deleted |

**How sequence shortcuts work:** After pressing `g`, you have 1 second to press the second key. If you press a non-matching key, the buffer resets. These shortcuts are blocked when focus is inside a text input, textarea, or contenteditable element.

### Quick Create

| Shortcut | Action |
|---|---|
| `⌘=` | Open the Quick Create launcher |
| `⌘=` then `1` | Jump straight to quick-create Task |
| `⌘=` then `2` | Jump straight to quick-create Report |
| `⌘=` then `3` | Jump straight to quick-create Meeting |
| `⌘=` then `4` | Jump straight to quick-create Project |

### Actions

| Shortcut | Action |
|---|---|
| `c` | Open quick-add task dialog (FAB) |
| `⌘N` | Open full new task page |
| `⌘K` | Open / close command palette (search) |
| `?` | Open / close shortcuts reference overlay |
| `Esc` | Close any open dialog, sheet, or overlay |

### Back Navigation

| Shortcut | Action |
|---|---|
| `alt ←` | Go back (works on all detail pages) |

### Notes on shortcut behaviour

- **Toggle behaviour:** every shortcut that opens a modal also closes it. Press `⌘K` to open search, press `⌘K` again (or `Esc`) to close it.
- **Modifier shortcuts work inside inputs:** `⌘K`, `⌘N`, `⌘=` fire even when a text field has focus. Pure letter shortcuts (`c`, `?`, `g t`) are blocked inside inputs.
- **Sequence timeout:** the `g` sequences expire after 1 second of inactivity.

---

## 8. Command Palette

**Shortcut:** `⌘K` (also `Ctrl+K`)

The command palette is a full-text, real-time search + navigation launcher. It searches both your actual data and the app's navigation structure.

### How it works

**Static navigation items** (always visible, filtered by your query):

| Group | Items |
|---|---|
| Pages | Dashboard, Tasks, Projects, Clients, Reports, Meetings, Client Requests, Archived, Recently Deleted |
| Settings | Settings › General, Settings › System Logs, Settings › Shortcuts |
| Create | New Task, New Project, New Client, New Report |

Each item has hidden keywords so natural phrases work — e.g. typing "keyboard" finds "Settings › Shortcuts", typing "trash" finds "Recently Deleted", typing "logs" finds "Settings › System Logs".

**Dynamic database search** (fires after 2+ characters, 150ms debounce):

Searches across: Main Projects, Sub-Projects, Tasks, Clients, Meetings — all in one request.

Results show contextual metadata: project color dots, status badges, company names, meeting dates.

### Deep linking to settings tabs

When you select "Settings › Shortcuts" or "Settings › System Logs" from the palette, the app navigates to `/settings` and **automatically activates the correct tab** — you land directly on Shortcuts or Logs without any extra clicks.

### Keyboard navigation

- `↑` / `↓` — move between results
- `Enter` — select the highlighted result
- `Esc` — close without navigating

---

## 9. Quick Create Modal (`⌘=`)

Available from **any page** in the admin workspace. Opens a centered modal with four tiles:

| # | Type | What happens |
|---|---|---|
| 1 | **Task** | Shows the full `TaskCreateDialog` — project selection, title, priority, due date, description |
| 2 | **Report** | Inline form — title, project, optional initial notes |
| 3 | **Meeting** | Shows the full `MeetingCreateEditDialog` — title, date, attendees, notes, project |
| 4 | **Project** | Inline form — name + color picker |

**Keyboard:**
- Press `1`–`4` on the launcher screen to jump straight to a form (no mouse needed)
- `Esc` closes the modal from any step
- Back arrow button (or `ArrowLeft` is not bound — use the back button in the form header) returns to the launcher

**Project context awareness:** if you're on a project or sub-project page when you press `⌘=`, the task and meeting forms pre-select that project automatically.

**After creation:** you are navigated to the newly created item — task detail, meeting detail, report detail, or project detail.

---

## 10. Database Schema

The database is SQLite managed by Prisma 5. All timestamps are stored as UTC.

### Models summary

| Model | Description | Key fields |
|---|---|---|
| `User` | All users (admin + client portal) | `email`, `passwordHash`, `role` |
| `Session` | Auth sessions | `token`, `csrfToken`, `expiresAt` |
| `Client` | Client records | `name`, `company`, `email`, `archivedAt`, `deletedAt` |
| `ClientUser` | Links a `User` to a `Client` for portal access | `userId`, `clientId` |
| `MainProject` | Top-level projects | `name`, `colorTag`, `status`, `orderIndex` |
| `SubProject` | Sub-level projects | `mainProjectId`, `startDate`, `targetDate` |
| `ProjectClient` | Many-to-many: client ↔ project | `clientId`, `mainProjectId?`, `subProjectId?`, `role` |
| `Task` | Work items | `status`, `priority`, `assignedClientId`, `dueDate`, `monitoringIntervalDays` |
| `TaskUpdate` | Append-only thread on a task | `body`, `followUpDate` |
| `TaskLink` | Links between tasks | `sourceTaskId`, `targetTaskId`, `linkType` |
| `Report` | Markdown documents | `title`, `body`, `periodStart`, `periodEnd` |
| `Meeting` | Meeting records | `title`, `meetingDate`, `attendees`, `content` |
| `ClientRequest` | Requests from portal | `requestType`, `status`, `refEntityType`, `refEntityId`, `linkedTaskId`, etc. |
| `AuditLog` | Immutable change log | `entityType`, `entityId`, `action`, `beforeJson`, `afterJson`, `actorUserId` |
| `IdempotencyKey` | Prevents duplicate mutations | `key`, `response`, `expiresAt` |

### Key design patterns

- **Soft deletes** — `deletedAt` on Task, MainProject, SubProject, Meeting, Client. Null = active. Set = deleted. Purge = actual DB delete.
- **Soft archive** — `archivedAt` on MainProject, SubProject, Meeting, Client. Separate from delete. Archived items hidden from normal views but restorable.
- **Polymorphic project assignment** — Tasks, Reports, and Meetings each have both `mainProjectId` and `subProjectId` nullable fields. Exactly one must be set (enforced at the app layer).
- **Audit log** — every route that mutates data calls `writeAudit()` from `apps/api/src/lib/audit.ts`, recording the entity type, ID, action name, before state, and after state as JSON strings.

---

## 11. API Reference

**Base URL:** `/api/v1`  
All routes require an authenticated session cookie unless noted.

### Auth (`/api/v1/auth`)

| Method | Path | Description |
|---|---|---|
| POST | `/login` | Login (admin or client). Returns session cookie. |
| POST | `/logout` | Destroys session. |
| GET | `/me` | Returns current user + role. |
| POST | `/change-password` | Change own password. |

### Main Projects (`/api/v1/main-projects`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List all (filters: status, search, archived) |
| POST | `/` | Create |
| GET | `/:id` | Get one (includes sub-projects, tasks, clients, reports, meetings) |
| PATCH | `/:id` | Update |
| POST | `/:id/archive` | Archive |
| POST | `/:id/restore` | Restore from archive |
| DELETE | `/:id` | Soft-delete |

### Sub-Projects (`/api/v1/sub-projects`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List (filter by mainProjectId) |
| POST | `/` | Create |
| GET | `/:id` | Get one |
| PATCH | `/:id` | Update |
| DELETE | `/:id` | Soft-delete |

### Tasks (`/api/v1/tasks`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List (filters: status, projectId, search, priority) |
| POST | `/` | Create |
| GET | `/:id` | Get one (includes updates, links with project info) |
| PATCH | `/:id` | Update fields |
| DELETE | `/:id` | Soft-delete |
| GET | `/focus` | Dashboard focus list (follow-ups, monitoring due, in-progress) |
| POST | `/:id/updates` | Add a task update |
| PATCH | `/:id/updates/:uid` | Edit a task update |
| DELETE | `/:id/updates/:uid` | Delete a task update |
| POST | `/:id/links` | Create a task link |
| DELETE | `/:id/links/:lid` | Remove a task link |
| POST | `/:id/monitoring-check` | Record a monitoring check (nothing_to_report / escalate) |

### Clients (`/api/v1/clients`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List |
| POST | `/` | Create |
| GET | `/:id` | Get one |
| PATCH | `/:id` | Update |
| POST | `/:id/archive` | Archive |
| DELETE | `/:id` | Soft-delete |
| POST | `/:id/portal-credentials` | Create portal login for this client |
| POST | `/:id/projects` | Link client to a project |
| DELETE | `/:id/projects/:pcId` | Unlink client from a project |

### Reports (`/api/v1/reports`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List |
| POST | `/` | Create |
| GET | `/:id` | Get one |
| PATCH | `/:id` | Update |
| DELETE | `/:id` | Delete (hard) |

### Meetings (`/api/v1/meetings`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List |
| POST | `/` | Create |
| GET | `/:id` | Get one |
| PATCH | `/:id` | Update |
| POST | `/:id/archive` | Archive |
| DELETE | `/:id` | Soft-delete |

### Client Requests (`/api/v1/client-requests`)

| Method | Path | Description |
|---|---|---|
| GET | `/` | List all (admin) |
| PATCH | `/:id` | Update status, admin notes, linked entity |

### Logs (`/api/v1/logs`) — Admin only

| Method | Path | Description |
|---|---|---|
| GET | `/` | Paginated audit log (50/page). Filters: `entityType`, `action`, `search`, `page` |
| GET | `/filters` | Distinct entity types and actions for filter dropdowns |

### Search (`/api/v1/search`)

| Method | Path | Description |
|---|---|---|
| GET | `/?q=...` | Search across projects, sub-projects, tasks, clients, meetings |

### Portal (`/api/v1/portal`) — Client auth only

| Method | Path | Description |
|---|---|---|
| GET | `/projects` | List client's accessible projects |
| GET | `/projects/:id` | Project detail (tasks, reports, meetings) |
| GET | `/projects/:id/entities` | Tasks, meetings, reports in a project (for request reference picker) |
| GET | `/requests` | Client's own requests |
| POST | `/requests` | Submit a new request (with optional `refEntityType` + `refEntityId`) |

### Health

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/health` | Returns `{ status: "ok" }` — no auth required |

---

## 12. Frontend Architecture

### Routing

All routes are defined in `apps/web/src/router.tsx` using React Router v6 with `createBrowserRouter`.

Two layout trees:
- `AppLayout` — wraps all admin pages at `/`
- `PortalLayout` — wraps all client portal pages at `/portal`

`AppLayout` is responsible for:
- Rendering the Sidebar and TopBar
- Mounting the CommandPalette, QuickCreateModal, ShortcutsOverlay, and QuickAddTask dialog
- Registering all global keyboard shortcuts
- Extracting project context from the current URL for pre-selecting projects in create dialogs
- The floating action button (FAB) for quick task creation

### State management

- **Server state** — TanStack Query v5. All API calls go through typed functions in `apps/web/src/lib/api.ts`. Query keys are centralized in `apps/web/src/lib/query.ts`.
- **UI state** — local `useState` within components. No global UI store (Redux, Zustand, etc.).
- **Auth state** — React Context via `AuthProvider` which wraps `AppLayout`.

### Query key structure

```ts
keys.dashboard
keys.tasks.list(filters)
keys.tasks.detail(id)
keys.tasks.focus
keys.mainProjects.all
keys.mainProjects.list(filters)
keys.mainProjects.detail(id)
keys.subProjects.list(filters)
keys.clients.list(filters)
keys.clients.detail(id)
keys.reports.list(filters)
keys.reports.detail(id)
keys.meetings.list(filters)
keys.meetings.detail(id)
keys.search(q)
keys.logs.list(filters)
keys.logs.filters
```

### Shortcut system internals

`apps/web/src/hooks/useShortcut.ts` implements a **module-level global registry** — not React state. The registry is a `Map<string, handler>`. A single `keydown` listener is attached to `document` once and is never removed.

**Why module-level?** React effects come and go with component mounts. A route change unmounts the old page and mounts the new one. If shortcuts were registered in a route-level component, they'd disappear on navigation. By putting the registry at module scope, shortcuts registered in `AppLayout` (which never unmounts) persist forever.

**Sequence detection:** The listener maintains a `sequenceBuffer` string. On each keypress:
1. Modifier keys (`meta`, `ctrl`, `alt`) → match immediately, always fire even in inputs, reset buffer
2. Non-printable keys (`ArrowDown`, `F5`, etc.) → reset buffer
3. Printable keys while focused in an input → reset buffer, do nothing
4. Printable keys otherwise → append to buffer; if it matches a registered key, fire; if it's a valid prefix of a registered sequence, keep buffering; if it's a dead end, reset and retry the single key

---

## 13. Component Library

Key reusable components (all in `apps/web/src/components/`):

| Component | Purpose |
|---|---|
| `BackButton` | Shows a "← Back" button with `alt←` shortcut hint. Used on all detail pages. |
| `ColorDot` | Colored circle representing a project's `colorTag`. |
| `CommandPalette` | The `⌘K` search / navigation overlay. |
| `ConfirmDialog` | Generic confirmation modal with title, message, confirm/cancel. |
| `Dialog` | Generic modal wrapper with title, size variants, backdrop. |
| `EmptyState` | Standardized "nothing here yet" placeholder with icon and message. |
| `ErrorBoundary` | React error boundary wrapping the main `<Outlet>`. |
| `MarkdownRenderer` | Renders markdown body content with GFM support. |
| `PriorityDot` | Color-coded dot for task priority (low=zinc, medium=sky, high=amber, urgent=red). |
| `ProjectClientList` | Manages the list of clients linked to a project with roles. |
| `QuickAddTask` | The fast task creation form shown in the FAB dialog and `c` shortcut. |
| `QuickCreateModal` | The `⌘=` launcher — four-tile quick create for task/report/meeting/project. |
| `ShortcutsOverlay` | The `?` overlay showing all keyboard shortcuts. |
| `StatusBadge` | Pill badge for task/project/request status with semantic colors. |
| `TaskCreateDialog` | Full task creation form used in FAB dialog and QuickCreateModal. |
| `TaskLinkPanel` | Vertical timeline of linked tasks inside a task detail page. |

### Layout components (`apps/web/src/components/layout/`)

| Component | Purpose |
|---|---|
| `AppLayout` | Root admin layout — sidebar + topbar + global modals + shortcuts |
| `Sidebar` | Left navigation with collapsible state, all main routes, theme toggle |
| `TopBar` | Top bar with breadcrumbs, search button, mobile menu button |
| `Breadcrumbs` | Auto-generated breadcrumb trail from React Router route `handle.crumb` |
| `MobileSheet` | Slide-in drawer for mobile sidebar |

---

## 14. Audit Log System

Every meaningful mutation in the system is recorded via `writeAudit()`:

```ts
// apps/api/src/lib/audit.ts
writeAudit({
  entityType: 'Task',
  entityId: task.id,
  entityName: task.title,
  action: 'created',      // created | updated | deleted | archived | restored | ...
  actorUserId: req.userId,
  before: null,           // previous state as plain object (null for creates)
  after: task,            // new state as plain object (null for deletes)
})
```

The `before` and `after` objects are serialized to JSON strings and stored in `AuditLog.beforeJson` / `AuditLog.afterJson`. The Settings → System Logs tab presents these as an expandable diff viewer.

**What gets logged:**
- Task created, updated, deleted, restored
- Project created, updated, archived, restored, deleted
- Sub-project created, updated, deleted
- Client created, updated, archived, deleted
- Report created, updated, deleted
- Meeting created, updated, archived, deleted
- Client request status changes
- Password changes (redacted — no password values stored)
- Portal credentials generated

---

## 15. Design System & Theming

Machine uses a CSS custom property–based design system. All colors are defined as variables so the light/dark theme switch works globally with zero JavaScript.

**Theme variables (set on `:root` / `[data-theme="dark"]`):**

| Variable | Purpose |
|---|---|
| `--bg-primary` | Page background |
| `--bg-surface` | Cards, modals, sidebar |
| `--bg-surface-hover` | Hover states on surfaces |
| `--text-primary` | Main body text |
| `--text-secondary` | Labels, secondary info |
| `--text-muted` | Timestamps, hints, placeholders |
| `--border-default` | All borders |
| `--accent` | Primary action color |

**Theme persistence:** stored in `localStorage` as `"light"` / `"dark"` / `"system"`. The `useTheme` hook reads and writes this value and applies the appropriate `data-theme` attribute to `<html>`.

**Color tags** for projects map to Tailwind color tokens:

| Tag | Color |
|---|---|
| `zinc` | Gray |
| `slate` | Blue-gray |
| `rose` | Red-pink |
| `amber` | Yellow-orange |
| `emerald` | Green |
| `sky` | Light blue |
| `violet` | Purple |
| `fuchsia` | Pink-purple |
| `teal` | Teal |

---

## 16. File & Folder Structure

```
machine-v2/
│
├── apps/
│   │
│   ├── api/
│   │   └── src/
│   │       ├── app.ts                    ← Fastify app setup, route registration
│   │       ├── index.ts                  ← Entry point, server start
│   │       ├── lib/
│   │       │   ├── audit.ts              ← writeAudit() helper
│   │       │   ├── env.ts                ← Environment variable validation
│   │       │   ├── errors.ts             ← Shared error helpers
│   │       │   └── prisma.ts             ← Prisma client singleton
│   │       ├── middleware/
│   │       │   └── auth.ts               ← requireAdmin, requireClientAuth
│   │       └── routes/
│   │           ├── auth.ts
│   │           ├── client-requests.ts
│   │           ├── clients.ts
│   │           ├── focus.ts              ← Dashboard focus list
│   │           ├── health.ts
│   │           ├── logs.ts               ← Audit log API
│   │           ├── main-projects.ts
│   │           ├── meetings.ts
│   │           ├── portal.ts             ← All /portal/* client routes
│   │           ├── reports.ts
│   │           ├── search.ts
│   │           ├── sub-projects.ts
│   │           └── tasks.ts
│   │
│   └── web/
│       └── src/
│           ├── App.tsx
│           ├── main.tsx
│           ├── router.tsx                ← All route definitions
│           │
│           ├── components/
│           │   ├── BackButton.tsx
│           │   ├── ColorDot.tsx
│           │   ├── CommandPalette.tsx
│           │   ├── ConfirmDialog.tsx
│           │   ├── Dialog.tsx
│           │   ├── EmptyState.tsx
│           │   ├── ErrorBoundary.tsx
│           │   ├── MarkdownRenderer.tsx
│           │   ├── PriorityDot.tsx
│           │   ├── ProjectClientList.tsx
│           │   ├── QuickAddTask.tsx
│           │   ├── QuickCreateModal.tsx
│           │   ├── ShortcutsOverlay.tsx
│           │   ├── StatusBadge.tsx
│           │   ├── TaskCreateDialog.tsx
│           │   ├── TaskLinkPanel.tsx
│           │   ├── skeletons/
│           │   │   └── index.tsx         ← Loading skeleton components
│           │   └── layout/
│           │       ├── AppLayout.tsx     ← Root admin layout + global shortcuts
│           │       ├── Breadcrumbs.tsx
│           │       ├── MobileSheet.tsx
│           │       ├── Sidebar.tsx
│           │       └── TopBar.tsx
│           │
│           ├── features/
│           │   ├── archived/             ArchivedPage
│           │   ├── auth/                 LoginPage, AuthProvider
│           │   ├── client-requests/      ClientRequestsPage
│           │   ├── clients/              ClientListPage, ClientDetailPage, NewClientPage
│           │   ├── dashboard/            DashboardPage
│           │   ├── meetings/             MeetingListPage, MeetingDetailPage, MeetingCreateEditDialog
│           │   ├── portal/               PortalLayout, PortalProjectsPage, PortalProjectDetailPage,
│           │   │                         PortalRequestsPage (+ PortalNewRequestPage)
│           │   ├── projects/             MainProjectListPage, MainProjectDetailPage,
│           │   │                         SubProjectDetailPage, NewProjectPage
│           │   ├── recently-deleted/     RecentlyDeletedPage
│           │   ├── reports/              ReportListPage, ReportDetailPage, NewReportPage
│           │   ├── settings/             SettingsPage (General | Logs | Shortcuts tabs)
│           │   └── tasks/                TaskListPage, TaskDetailPage, NewTaskPage, TaskUpdateForm
│           │
│           ├── hooks/
│           │   ├── useShortcut.ts        ← Global keyboard shortcut registry
│           │   └── useTheme.ts           ← Light/dark/system theme toggle
│           │
│           └── lib/
│               ├── api.ts                ← All API call functions + TypeScript interfaces
│               ├── query.ts              ← TanStack Query key factory
│               └── utils.ts             ← formatDate, cn, activitySentence, etc.
│
└── packages/
    └── db/
        └── prisma/
            ├── schema.prisma             ← Database schema (source of truth)
            └── migrations/               ← All SQL migrations
```

---

*Built with care — every feature designed around the idea that good tooling should disappear into the background and let you focus on the work.*
