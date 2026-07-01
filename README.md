# Machine — Project Management System

🌐 **Live at [machine.nahyan.space](https://machine.nahyan.space)** · API: [api.machine.nahyan.space](https://api.machine.nahyan.space/api/v1/health)

A full-stack project management platform built for agencies and freelancers. Manage projects, tasks, meetings, clients, and reports — with a client-facing portal and Google Calendar integration.

---

## Features

### Core
- **Projects** — Hierarchical structure: Main Projects → Sub-Projects → Tasks
- **Project status workflow** — Active / On Hold / Completed, with a required reason captured when a project goes on hold and an inline banner shown to the team
- **Tasks** — Status workflow (open → in progress → done → monitoring/linked-out), priority levels, due dates, reordering, threaded update history
- **Meetings** — Meeting notes with structured agenda, linked to projects
- **Reports** — Rich text reports attached to projects or sub-projects, with AI-assisted draft generation
- **Clients** — Client management with portal access per project
- **Dashboard** — My Focus (follow-ups, monitoring checks, in-progress), project stats, recent activity

### Snappy UX
- **Optimistic mutations everywhere** — status changes, archives, deletes flip in the same frame as the click, with rollback if the server rejects
- **Cross-entity cache invalidation** — mutate a task and the projects list / dashboard / sub-project tabs refresh together, no manual reload
- **Route + data prefetch on hover** — JS chunks and list queries warm up before the click; new tabs/pages feel instant
- **Vendor chunk splitting** — FullCalendar isolated into its own chunk so the dashboard doesn't pay for it
- **Session-expiry toast** — clear feedback when your session times out, with intent-URL preservation so you land back where you were
- **Confirmation guards** — destructive deletes (including "Move to Recently Deleted" from Archived) gated behind ConfirmDialog
- **Connect / OAuth flow** — first-party cookies on the shared parent domain, synchronous Google Calendar sync with result toast ("Synced N new" / "Already up to date" / explicit error)

### Client Portal
- Dedicated portal at `/portal` with its own login page
- Clients see only the projects and sub-projects they're assigned to
- Clients can submit requests that queue for admin review
- Expandable reports with full body rendering

### Calendar
- **FullCalendar** UI showing meetings and tasks
- **Google Calendar sync** — outbound sync of meetings (Calendar API) and tasks (Google Tasks API)
- **Inbound sync with approval gate** — external Google events appear as inbox items; you approve or dismiss before they're imported
- **Sync error visibility** — failures land in Settings → System Logs with full audit detail

### Search
- Global command palette (⌘K) searching across projects, sub-projects, tasks, clients, meetings, and reports
- Keyboard-navigable results

### Operational hygiene
- **System Logs (audit trail)** — every create/update/archive/delete on every entity is recorded with actor, before/after diffs, and timestamps
- **Recently Deleted** — soft-delete with 30-day restore window across all entities; hard-delete requires explicit confirmation
- **Archived** — separate from deleted; archive restores cleanly, trash-from-archived flow asks before moving items to Recently Deleted
- **Realtime + offline-first** — Supabase Realtime broadcasts via SSE; persisted React Query cache + queued mutation replay on reconnect for offline work
- **Connection indicator** — three-state pill (live / offline / unreachable / waking up) probing `/api/v1/health` every 30s; cold-start countdown for hibernated free-tier API

### Other
- Dark / light / system theme toggle
- Mobile bottom navigation bar
- Keyboard shortcuts overlay (rebindable)
- Brand logo / favicon
- Bulk export + workspace wipe in Settings → Data Management

---

## Tech Stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite 5, TypeScript, Tailwind CSS v3, TanStack Query v5 (with persisted cache), React Router v6 |
| UI Components | Radix UI primitives, lucide-react, FullCalendar, cmdk (command palette), Sonner (toasts) |
| Backend | Fastify v4, TypeScript, tsx (run-from-source — no build step) |
| Database | Prisma 5 + **Supabase Postgres 17** (Transaction Pooler for runtime, Session Pooler for migrations) |
| Realtime | Supabase Realtime (`postgres_changes`) broadcast via SSE |
| Auth | Session-based, CSRF-protected, first-party cookies via shared parent domain |
| Google Integration | Google Calendar API v3, Google Tasks API v1, OAuth 2.0 with encrypted refresh-token storage |
| Hosting | Render (Static Site for web, Web Service for API) |
| Monorepo | pnpm workspaces |

---

## Project Structure

```
machine-v2/
├── apps/
│   ├── api/          # Fastify REST API (port 3099)
│   │   ├── src/
│   │   │   ├── routes/         # auth, projects, tasks, meetings, calendar, portal, logs, …
│   │   │   ├── services/google/ # OAuth, outbound sync, inbound sync, cron
│   │   │   └── lib/            # prisma, audit, crypto, env, refId, googleHooks
│   └── web/          # React + Vite SPA (port 5173)
│       └── src/
│           ├── features/       # calendar, portal, projects, tasks, meetings, …
│           ├── components/     # CommandPalette, Sidebar, Logo, ProjectStatusPicker, …
│           ├── hooks/          # useRealtime, useKeepAlive, useConnectionStatus, …
│           └── lib/            # api, query keys + invalidation helpers, routePrefetch, utils
├── packages/
│   ├── db/           # Prisma schema + seed
│   └── shared/       # Zod schemas + TypeScript types shared between api and web
└── pnpm-lock.yaml
```

---

## Getting Started

### Prerequisites
- Node.js 20+
- pnpm 9+
- A Postgres database (Supabase recommended; any Postgres 14+ works)

### Install

```bash
pnpm install
```

### Database setup

```bash
pnpm -C packages/db generate     # generate Prisma client
pnpm -C packages/db db:push      # sync schema to Postgres
pnpm -C packages/db db:seed      # optional: seed default admin user
```

### Environment — API

Create `apps/api/.env`:

```env
# Postgres — Supabase Transaction Pooler (port 6543) for runtime
DATABASE_URL="postgresql://user:pass@host:6543/postgres?pgbouncer=true&connection_limit=10"
# Direct connection (port 5432) for migrations / db push
DIRECT_URL="postgresql://user:pass@host:5432/postgres"

# Supabase Realtime (optional — for SSE broadcast)
SUPABASE_URL="https://<ref>.supabase.co"
SUPABASE_ANON_KEY="..."
SUPABASE_SERVICE_ROLE_KEY="..."

SESSION_SECRET="at-least-32-chars-random-string"
CORS_ORIGIN="http://localhost:5173"
PORT=3099
NODE_ENV=development

# Google Calendar Integration (optional)
GOOGLE_OAUTH_CLIENT_ID="..."
GOOGLE_OAUTH_CLIENT_SECRET="..."
GOOGLE_OAUTH_REDIRECT_URI="http://localhost:3099/api/v1/calendar/oauth/callback"
GOOGLE_TOKEN_ENC_KEY="64-char-hex-string"   # openssl rand -hex 32
GOOGLE_CALENDAR_POLL_INTERVAL_SECONDS=120
```

### Run

```bash
# API (port 3099)
pnpm -C apps/api dev

# Web (port 5173)
pnpm -C apps/web dev
```

Open http://localhost:5173 — default seed admin: `admin@machine.local` / `password123`.

---

## Deployment (Render)

Production runs on Render:
- **Static Site** for the web build (`machine-web`) — `pnpm -C apps/web build`, publishes `apps/web/dist`, SPA rewrite for client-side routing
- **Web Service** for the API (`machine-api`) — `pnpm -C apps/api start` (runs tsx directly, no build step), free-tier hibernates after 15 min idle
- **Custom domains** — `machine.nahyan.space` and `api.machine.nahyan.space` share a parent domain so session cookies are first-party
- **Keep-alive** — client-side `useKeepAlive` pings `/api/v1/health` every 10 minutes while a logged-in tab is foregrounded

Build command (API): `pnpm install --frozen-lockfile && pnpm -C packages/db generate`
Start command (API): `pnpm -C apps/api start`

---

## Google Calendar Setup

1. Create a project at https://console.cloud.google.com
2. Enable **Google Calendar API** and **Google Tasks API**
3. Create an OAuth 2.0 Client ID (Web application)
   - Authorized redirect URIs:
     - `http://localhost:3099/api/v1/calendar/oauth/callback` (dev)
     - `https://api.machine.nahyan.space/api/v1/calendar/oauth/callback` (prod)
4. Add your Google account email as a **Test user** (OAuth consent screen → Test users)
5. Fill in the `GOOGLE_OAUTH_*` values in `apps/api/.env`
6. In the app: Settings → Google Calendar → Connect

---

## API Overview

All routes are prefixed `/api/v1/`.

| Resource | Key Routes |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Health | `GET /health` (mirrored at `/api/v1/health` to bypass ad-blockers) |
| Projects | `GET/POST /main-projects`, `PATCH /main-projects/:id` (status + holdReason), `POST .../archive`, `.../delete`, `.../delete-forever` |
| Sub-projects | `GET/PATCH /sub-projects/:id`, reorder, clients, status + holdReason |
| Tasks | `GET/PATCH /tasks/:id`, `POST /tasks/:id/transition`, updates, links |
| Meetings | `GET/POST/PATCH` per project, archive/restore/delete lifecycle |
| Reports | `GET/POST/PATCH/DELETE /reports/:id`, AI draft generation |
| Clients | `GET/POST/PATCH /clients`, archive/delete, portal access provisioning |
| Client Requests | `GET/POST /client-requests`, status transitions, pending-count badge |
| Calendar | `GET /calendar/account`, OAuth start/callback, inbox approve/dismiss, `POST /calendar/sync/run` (synchronous result) |
| Portal | `GET /portal/projects`, requests, reports (client-scoped session) |
| Search | `GET /search?q=` |
| Logs | `GET /logs?page=&entityType=&action=&search=` (admin only) |
| Realtime | `GET /realtime` (SSE stream of Supabase `postgres_changes`) |

---

## Roadmap

Active improvement backlog lives in [`IMPROVEMENTS.md`](./IMPROVEMENTS.md). Highlights still open:
- Sync-error badge on Calendar page (currently in Settings logs only)
- Undo button on archive / delete toasts
- Welcome empty-states for fresh workspaces
- Bulk actions on Tasks and Clients lists
- `<meta name="theme-color">` for mobile chrome
- Long-list virtualization (audit log, tasks list, calendar inbox)

---

## License

Private project.
