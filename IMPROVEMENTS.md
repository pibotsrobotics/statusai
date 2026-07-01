# Machine v2 — Improvements Backlog

_Running log of UX improvements, bug fixes, and polish items. Add to the top; tick when shipped._

Categories: `[bug]` real defect — `[ux]` perceived quality — `[polish]` cheap nice-to-have — `[perf]` performance — `[infra]` ops/infra

---

## High impact — real bugs

- [x] **1a. CommandPalette references non-existent `searchResults.reports`** `[bug]` ✅ 2026-06-17
  - Fix shipped: API was already returning `reports` — only the TS type was missing them. Added `reports` field to `SearchResults` interface in `apps/web/src/lib/api.ts`.

- [x] **1b. ClientListPage uses `c.portalUser` but type has `portalUsers`** `[bug]` ✅ 2026-06-17
  - Fix shipped: the *type* was wrong, not the UI. API returns `portalUser` (singular, one-to-one) per the Prisma relation. Changed `Client.portalUsers?: Array<{ id: string }>` → `portalUser?: { id: string } | null` in `apps/web/src/lib/api.ts`.

- [x] **1c. MainProjectListPage reads `mp.startDate` / `mp.dueDate` not on type** `[bug]` ✅ 2026-06-17
  - Fix shipped: DB + API + schemas all had the fields — only the frontend `MainProject` interface was missing them. Added `startDate: string | null; dueDate: string | null` to the type in `apps/web/src/lib/api.ts`.

- [x] **2. Session expiry is jarring** `[ux]` ✅ 2026-06-17
  - Fix shipped: api.ts 401 handler now adds `?expired=1` to the login redirect URL. LoginPage on mount checks for the flag, shows "Your session expired — please sign in again" toast, and strips the flag from the URL so a refresh doesn't re-toast. `?next=` preservation was already in place; verified end-to-end.

- [x] **3. Destructive deletes may lack confirmation** `[bug]` ✅ 2026-06-17
  - Audited every `deleteForever` (truly irreversible) — only entry point is `RecentlyDeletedPage`, already protected by ConfirmDialog. Audited every `softDelete` (moves to Recently Deleted, recoverable) — TaskDetailPage / MainProjectDetailPage / ClientDetailPage / ClientListPage already confirm. Only `ArchivedPage` had 4 unguarded trash buttons. Added a shared ConfirmDialog covering all 4 (projects/tasks/clients/meetings) with copy explaining 30-day restore window.

## Medium impact — perceived quality

- [x] **4. Calendar sync errors live only in Settings → System Logs** `[ux]` ✅ 2026-06-20
  - Fix shipped: red "N sync errors — view logs" pill on the Calendar header, plus a red dot + count badge on the Calendar sidebar nav item when `account.syncErrors.meetings + .tasks > 0`. Click navigates to Settings → System Logs.

- [x] **5. No undo on archive/delete** `[ux]` ✅ 2026-06-20
  - Fix shipped: Sonner toasts now carry an Undo action across every archive + soft-delete mutation — MainProjectList/Detail, TaskDetail, ClientList/Detail, MeetingDetail, and all four delete buttons on ArchivedPage. Hard-delete (deleteForever) intentionally still irreversible.

- [x] **6. Empty states for new workspaces** `[ux]` ✅ 2026-06-20
  - Fix shipped: friendlier welcome copy + CTA on Projects/Tasks/Clients/Reports/Meetings list pages (with separate "no match" copy when filters or search are active), plus a Welcome banner on the Dashboard when stats are all zero and no projects exist.

- [x] **7. Bulk actions on lists** `[ux]` ✅ 2026-06-20
  - Fix shipped: hover-revealed row checkboxes + sticky bulk-action bar on Tasks (Mark done / Delete / Clear) and Clients (Archive / Delete / Clear). Optimistic removal, ConfirmDialog gating destructive delete, single end-of-batch toast with Undo that loops `restoreDeleted` / `unarchive`.

## Polish — diminishing returns but cheap

- [x] **8. Missing `<meta name="theme-color">`** `[polish]` ✅ 2026-06-20
  - Fix shipped: paired light/dark `<meta name="theme-color">` tags in `apps/web/index.html` matching the tokens.css `--bg-primary` values (`#fafafa` / `#09090b`).

- [x] **9. Drag-reorder UX** `[ux]` ✅ 2026-06-20
  - Originally framed as a discoverability hint, but the underlying UX didn't exist. Built it: tasks within a sub-project's Tasks tab now have a `GripVertical` handle on the left edge (`opacity-0 group-hover:opacity-100` — visible on hover, also on keyboard focus). Drag is via `@dnd-kit/core` + `@dnd-kit/sortable`, with `PointerSensor { activationConstraint: { distance: 4 } }` so a normal click on the card body still navigates instead of starting a drag. Optimistic cache patch via `arrayMove`, server call via `tasksApi.reorder(id, newIndex)`, rollback + toast on error.
  - Scope: sub-project tasks only this round. Reordering sub-projects within a main project + reordering tasks on `/tasks` are obvious follow-ups; left for a later pass.

- [x] **10. Keyboard shortcut discoverability** `[polish]` ✅ 2026-06-20
  - Fix shipped: persistent "Shortcuts" button in the sidebar footer (with a `?` kbd chip when expanded). Dispatches a `shortcuts:open` event that `AppLayout` listens for to open the existing `ShortcutsOverlay`.

## Performance — only if slowness shows up

- [~] **11. Long-list virtualization** `[perf]` — partial 2026-06-20
  - Shipped: Calendar Inbox (`CalendarInboxPage.tsx`) now uses `useWindowVirtualizer` from `@tanstack/react-virtual` once the list crosses 30 items. Variable heights measured via `measureElement`.
  - Deferred: **Audit log** is already server-paginated at 50/page — virtualizing 50 rows isn't worth the complexity. **Tasks list** (`TaskListPage.tsx`) row JSX is 100+ lines with many closures (statusMutation, bulk-select, navigate); extracting it into a sortable/virtualizable component is a substantial refactor with risk. Revisit only if real slowness appears on a large workspace.

- [x] **12. `refetchOnWindowFocus` is on globally** `[perf]` ✅ 2026-06-20
  - Kept the global default on (most list queries benefit from a fresh refresh on alt-tab). Disabled it per-query for static-ish ones: `logs.filters` dropdown (distinct entity types / actions — rarely change) and `calendar.account` (already polled every 30s — focus refetch was redundant).

---

_Last updated: 2026-06-20. Add new ideas at the top of the matching section._
