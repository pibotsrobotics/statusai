import { QueryClient } from '@tanstack/react-query'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

// Offline-first config:
// - networkMode: 'offlineFirst' — queries/mutations attempt the network when
//   online; when offline, queries serve cached data and mutations PAUSE
//   (TanStack queues them in the cache; resumePausedMutations runs on
//   reconnect). This is the lowest-fuss path to dual-DB safety: Supabase is
//   source of truth, the browser uses a persisted cache + paused-mutation
//   queue as the offline copy.
// - gcTime 24h so persisted cache survives reloads / closed tabs for a day.
// - staleTime 30s keeps the snappy "fresh-on-revisit" feel while online.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 24 * 60 * 60 * 1000, // 24h — survives reloads via persister
      retry: 1,
      refetchOnWindowFocus: true,
      networkMode: 'offlineFirst',
    },
    mutations: {
      // offlineFirst = if offline, pause; queryClient.resumePausedMutations()
      // (called from the connection-status hook on reconnect) replays them.
      networkMode: 'offlineFirst',
      retry: 0,
    },
  },
})

// localStorage persister. Plenty for Machine's data volume (clients, tasks,
// projects = small JSON). If we outgrow ~5MB, swap for an IDB persister.
// busterKey bumps invalidate the entire cache — bump on schema-breaking
// frontend changes (rare).
export const queryPersister = createSyncStoragePersister({
  storage: typeof window === 'undefined' ? undefined : window.localStorage,
  key: 'machine.queryCache.v1',
  throttleTime: 1000,
})

type Filters = Record<string, unknown>
type TaskFilters = Record<string, unknown>

export const keys = {
  mainProjects: {
    all: ['main-projects'] as const,
    list: (filters: Filters) => ['main-projects', 'list', filters] as const,
    detail: (id: string) => ['main-projects', id] as const,
    subProjects: (id: string, archived?: boolean) => ['main-projects', id, 'sub-projects', archived] as const,
    clients: (id: string) => ['main-projects', id, 'clients'] as const,
    tasks: (id: string) => ['main-projects', id, 'tasks'] as const,
    reports: (id: string) => ['main-projects', id, 'reports'] as const,
  },
  subProjects: {
    all: ['sub-projects'] as const,
    list: (mainProjectId: string) => ['sub-projects', 'list', mainProjectId] as const,
    detail: (id: string) => ['sub-projects', id] as const,
    clients: (id: string) => ['sub-projects', id, 'clients'] as const,
    tasks: (id: string) => ['sub-projects', id, 'tasks'] as const,
    reports: (id: string) => ['sub-projects', id, 'reports'] as const,
  },
  tasks: {
    all: ['tasks'] as const,
    list: (filters: TaskFilters) => ['tasks', 'list', filters] as const,
    focus: ['tasks', 'focus'] as const,
    detail: (id: string) => ['tasks', id] as const,
    updates: (id: string) => ['tasks', id, 'updates'] as const,
    links: (id: string) => ['tasks', id, 'links'] as const,
  },
  clients: {
    all: ['clients'] as const,
    list: (filters: Filters) => ['clients', 'list', filters] as const,
    detail: (id: string) => ['clients', id] as const,
  },
  reports: {
    all: ['reports'] as const,
    list: (filters: Filters) => ['reports', 'list', filters] as const,
    detail: (id: string) => ['reports', id] as const,
    draft: (params: Filters) => ['reports', 'draft', params] as const,
  },
  meetings: {
    all: ['meetings'] as const,
    list: (filters: Filters) => ['meetings', 'list', filters] as const,
    detail: (id: string) => ['meetings', id] as const,
  },
  calendar: {
    account: ['calendar', 'account'] as const,
    inboxCount: ['calendar', 'inbox', 'count'] as const,
    inbox: (status: string) => ['calendar', 'inbox', status] as const,
  },
  recentlyDeleted: ['recently-deleted'] as const,
  dashboard: ['dashboard'] as const,
  search: (q: string) => ['search', q] as const,
  activity: ['activity'] as const,
  clientRequests: {
    all: ['client-requests'] as const,
    list: (filters?: Record<string, string>) => ['client-requests', 'list', filters ?? {}] as const,
    pendingCount: ['client-requests', 'pending-count'] as const,
    detail: (id: string) => ['client-requests', id] as const,
  },
  portalAccess: (clientId: string) => ['portal-access', clientId] as const,
  portal: {
    me: ['portal', 'me'] as const,
    projects: ['portal', 'projects'] as const,
    project: (id: string) => ['portal', 'projects', id] as const,
    requests: ['portal', 'requests'] as const,
  },
  health: ['health'] as const,
}

/**
 * Cross-entity invalidation set for ANY mutation that changes a task
 * (create / update / transition / soft-delete / restore).
 *
 * Why: the projects list query carries a server-derived `taskStats` per
 * project, and the dashboard shows aggregated task counts. If we only
 * invalidate `tasks`, those surfaces go stale and the user thinks the
 * change didn't land. Always pair the local invalidation with this.
 */
export function invalidateTaskRelatedCaches(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: keys.tasks.all })
  qc.invalidateQueries({ queryKey: keys.mainProjects.all })
  qc.invalidateQueries({ queryKey: keys.subProjects.all })
  qc.invalidateQueries({ queryKey: keys.dashboard })
}

/**
 * Cross-entity invalidation for any meeting mutation. Meetings show up in:
 *   - /meetings list
 *   - project + sub-project detail "Meetings" tab
 *   - dashboard recent activity
 */
export function invalidateMeetingRelatedCaches(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: keys.meetings.all })
  qc.invalidateQueries({ queryKey: keys.mainProjects.all })
  qc.invalidateQueries({ queryKey: keys.subProjects.all })
  qc.invalidateQueries({ queryKey: keys.dashboard })
}

/**
 * Cross-entity invalidation for any client mutation. Clients are linked to
 * projects and surfaced in the project-detail client list + dashboard.
 */
export function invalidateClientRelatedCaches(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: keys.clients.all })
  qc.invalidateQueries({ queryKey: keys.mainProjects.all })
  qc.invalidateQueries({ queryKey: keys.subProjects.all })
  qc.invalidateQueries({ queryKey: keys.dashboard })
}

/**
 * Cross-entity invalidation for any report mutation. Reports show up in:
 *   - /reports list
 *   - project + sub-project detail "Reports" tab
 *   - dashboard recent activity
 */
export function invalidateReportRelatedCaches(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: keys.reports.all })
  qc.invalidateQueries({ queryKey: keys.mainProjects.all })
  qc.invalidateQueries({ queryKey: keys.subProjects.all })
  qc.invalidateQueries({ queryKey: keys.dashboard })
}
