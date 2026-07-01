import { queryClient, keys } from './query'
import { mainProjectsApi, tasksApi, clientsApi, reportsApi, meetingsApi, clientRequestsApi, dashboardApi, calendarApi, recentlyDeletedApi } from './api'

type PrefetchEntry = {
  chunk: () => Promise<unknown>
  data?: () => Promise<unknown>
}

/**
 * Route prefetch registry — called on hover/focus from the sidebar.
 * Each `chunk()` is the SAME dynamic import the router uses for lazy loading,
 * so Vite caches the module after the first call and the actual click becomes
 * instant. `data()` warms TanStack Query's cache for the matching list endpoint.
 *
 * Both calls are best-effort and idempotent: TanStack dedupes by queryKey,
 * Vite dedupes by module path. Safe to call repeatedly during a hover dance.
 */
const REGISTRY: Record<string, PrefetchEntry> = {
  '/': {
    chunk: () => import('@/features/dashboard/DashboardPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.dashboard,
      queryFn: () => dashboardApi.get(),
    }),
  },
  '/projects': {
    chunk: () => import('@/features/projects/MainProjectListPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.mainProjects.list({}),
      queryFn: () => mainProjectsApi.list(),
    }),
  },
  '/tasks': {
    chunk: () => import('@/features/tasks/TaskListPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.tasks.list({}),
      queryFn: () => tasksApi.list(),
    }),
  },
  '/meetings': {
    chunk: () => import('@/features/meetings/MeetingListPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.meetings.list({}),
      queryFn: () => meetingsApi.list(),
    }),
  },
  '/calendar': {
    chunk: () => import('@/features/calendar/CalendarPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.calendar.account,
      queryFn: () => calendarApi.account(),
    }),
  },
  '/clients': {
    chunk: () => import('@/features/clients/ClientListPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.clients.list({}),
      queryFn: () => clientsApi.list(),
    }),
  },
  '/client-requests': {
    chunk: () => import('@/features/client-requests/ClientRequestsPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.clientRequests.list(),
      queryFn: () => clientRequestsApi.list(),
    }),
  },
  '/reports': {
    chunk: () => import('@/features/reports/ReportListPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.reports.list({}),
      queryFn: () => reportsApi.list(),
    }),
  },
  '/archived': {
    chunk: () => import('@/features/archived/ArchivedPage'),
  },
  '/recently-deleted': {
    chunk: () => import('@/features/recently-deleted/RecentlyDeletedPage'),
    data: () => queryClient.prefetchQuery({
      queryKey: keys.recentlyDeleted,
      queryFn: () => recentlyDeletedApi.list(),
    }),
  },
  '/settings': {
    chunk: () => import('@/features/settings/SettingsPage'),
  },
}

export function prefetchRoute(path: string) {
  const entry = REGISTRY[path]
  if (!entry) return
  // Fire and forget — failures are silently swallowed because this is a warm-up,
  // not a load. The actual navigation will surface any real errors.
  entry.chunk().catch(() => { /* ignore */ })
  entry.data?.().catch(() => { /* ignore */ })
}
