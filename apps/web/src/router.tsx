import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { PortalLayout } from '@/features/portal/PortalLayout'
import { RouteProgress } from '@/components/RouteProgress'

// ── Lazy-loaded route components ───────────────────────────────────────────────
// Only eagerly load layouts and login. Everything else is code-split per route.

const LoginPage              = lazy(() => import('@/features/auth/LoginPage').then(m => ({ default: m.LoginPage })))
const DashboardPage          = lazy(() => import('@/features/dashboard/DashboardPage').then(m => ({ default: m.DashboardPage })))
const MainProjectListPage    = lazy(() => import('@/features/projects/MainProjectListPage').then(m => ({ default: m.MainProjectListPage })))
const MainProjectDetailPage  = lazy(() => import('@/features/projects/MainProjectDetailPage').then(m => ({ default: m.MainProjectDetailPage })))
const SubProjectDetailPage   = lazy(() => import('@/features/projects/SubProjectDetailPage').then(m => ({ default: m.SubProjectDetailPage })))
const NewProjectPage         = lazy(() => import('@/features/projects/NewProjectPage').then(m => ({ default: m.NewProjectPage })))
const TaskListPage           = lazy(() => import('@/features/tasks/TaskListPage').then(m => ({ default: m.TaskListPage })))
const TaskDetailPage         = lazy(() => import('@/features/tasks/TaskDetailPage').then(m => ({ default: m.TaskDetailPage })))
const NewTaskPage            = lazy(() => import('@/features/tasks/NewTaskPage').then(m => ({ default: m.NewTaskPage })))
const ClientListPage         = lazy(() => import('@/features/clients/ClientListPage').then(m => ({ default: m.ClientListPage })))
const ClientDetailPage       = lazy(() => import('@/features/clients/ClientDetailPage').then(m => ({ default: m.ClientDetailPage })))
const NewClientPage          = lazy(() => import('@/features/clients/NewClientPage').then(m => ({ default: m.NewClientPage })))
const ReportListPage         = lazy(() => import('@/features/reports/ReportListPage').then(m => ({ default: m.ReportListPage })))
const ReportDetailPage       = lazy(() => import('@/features/reports/ReportDetailPage').then(m => ({ default: m.ReportDetailPage })))
const NewReportPage          = lazy(() => import('@/features/reports/NewReportPage').then(m => ({ default: m.NewReportPage })))
const ArchivedPage           = lazy(() => import('@/features/archived/ArchivedPage').then(m => ({ default: m.ArchivedPage })))
const RecentlyDeletedPage    = lazy(() => import('@/features/recently-deleted/RecentlyDeletedPage').then(m => ({ default: m.RecentlyDeletedPage })))
const SettingsPage           = lazy(() => import('@/features/settings/SettingsPage').then(m => ({ default: m.SettingsPage })))
const MeetingListPage        = lazy(() => import('@/features/meetings/MeetingListPage').then(m => ({ default: m.MeetingListPage })))
const MeetingDetailPage      = lazy(() => import('@/features/meetings/MeetingDetailPage').then(m => ({ default: m.MeetingDetailPage })))
const ClientRequestsPage     = lazy(() => import('@/features/client-requests/ClientRequestsPage').then(m => ({ default: m.ClientRequestsPage })))
const CalendarPage           = lazy(() => import('@/features/calendar/CalendarPage').then(m => ({ default: m.CalendarPage })))
const CalendarInboxPage      = lazy(() => import('@/features/calendar/CalendarInboxPage').then(m => ({ default: m.CalendarInboxPage })))
const PortalProjectsPage     = lazy(() => import('@/features/portal/PortalProjectsPage').then(m => ({ default: m.PortalProjectsPage })))
const PortalProjectDetailPage = lazy(() => import('@/features/portal/PortalProjectDetailPage').then(m => ({ default: m.PortalProjectDetailPage })))
const PortalRequestsPage     = lazy(() => import('@/features/portal/PortalRequestsPage').then(m => ({ default: m.PortalRequestsPage })))
const PortalNewRequestPage   = lazy(() => import('@/features/portal/PortalRequestsPage').then(m => ({ default: m.PortalNewRequestPage })))
const PortalLoginPage        = lazy(() => import('@/features/portal/PortalLoginPage').then(m => ({ default: m.PortalLoginPage })))

// Thin Suspense wrapper — pages show their own skeletons via react-query isLoading,
// so we only need a bare minimum fallback here for the first-paint flash.
function Page({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<RouteProgress />}>{children}</Suspense>
}

export const router = createBrowserRouter([
  { path: '/login', element: <Page><LoginPage /></Page> },
  { path: '/portal/login', element: <Page><PortalLoginPage /></Page> },
  {
    path: '/',
    element: <AppLayout />,
    handle: { crumb: () => 'Dashboard' },
    children: [
      { index: true, element: <Page><DashboardPage /></Page> },
      {
        path: 'projects',
        handle: { crumb: () => 'Projects' },
        children: [
          { index: true, element: <Page><MainProjectListPage /></Page> },
          { path: 'new', element: <Page><NewProjectPage /></Page> },
          {
            path: ':id',
            handle: { crumb: (data: unknown) => (data as { name?: string })?.name ?? 'Project' },
            children: [
              { index: true, element: <Page><MainProjectDetailPage /></Page> },
              {
                path: 'sub/:subId',
                handle: { crumb: (data: unknown) => (data as { name?: string })?.name ?? 'Sub-project' },
                element: <Page><SubProjectDetailPage /></Page>,
              },
            ],
          },
        ],
      },
      {
        path: 'tasks',
        handle: { crumb: () => 'Tasks' },
        children: [
          { index: true, element: <Page><TaskListPage /></Page> },
          { path: 'new', element: <Page><NewTaskPage /></Page> },
          {
            path: ':id',
            handle: { crumb: (data: unknown) => (data as { title?: string })?.title ?? 'Task' },
            element: <Page><TaskDetailPage /></Page>,
          },
        ],
      },
      {
        path: 'clients',
        handle: { crumb: () => 'Clients' },
        children: [
          { index: true, element: <Page><ClientListPage /></Page> },
          { path: 'new', element: <Page><NewClientPage /></Page> },
          {
            path: ':id',
            handle: { crumb: (data: unknown) => (data as { name?: string })?.name ?? 'Client' },
            element: <Page><ClientDetailPage /></Page>,
          },
        ],
      },
      {
        path: 'reports',
        handle: { crumb: () => 'Reports' },
        children: [
          { index: true, element: <Page><ReportListPage /></Page> },
          { path: 'new', element: <Page><NewReportPage /></Page> },
          {
            path: ':id',
            handle: { crumb: (data: unknown) => (data as { title?: string })?.title ?? 'Report' },
            element: <Page><ReportDetailPage /></Page>,
          },
        ],
      },
      {
        path: 'meetings',
        handle: { crumb: () => 'Meetings' },
        children: [
          { index: true, element: <Page><MeetingListPage /></Page> },
          {
            path: ':id',
            handle: { crumb: (data: unknown) => (data as { title?: string })?.title ?? 'Meeting' },
            element: <Page><MeetingDetailPage /></Page>,
          },
        ],
      },
      { path: 'calendar', handle: { crumb: () => 'Calendar' }, element: <Page><CalendarPage /></Page> },
      { path: 'calendar/inbox', handle: { crumb: () => 'Calendar Inbox' }, element: <Page><CalendarInboxPage /></Page> },
      { path: 'archived', handle: { crumb: () => 'Archived' }, element: <Page><ArchivedPage /></Page> },
      { path: 'recently-deleted', handle: { crumb: () => 'Recently Deleted' }, element: <Page><RecentlyDeletedPage /></Page> },
      { path: 'settings', handle: { crumb: () => 'Settings' }, element: <Page><SettingsPage /></Page> },
      { path: 'client-requests', handle: { crumb: () => 'Client Requests' }, element: <Page><ClientRequestsPage /></Page> },
    ],
  },
  {
    path: '/portal',
    element: <PortalLayout />,
    children: [
      { index: true, element: <Page><PortalProjectsPage /></Page> },
      { path: 'projects/:id', element: <Page><PortalProjectDetailPage /></Page> },
      { path: 'requests', element: <Page><PortalRequestsPage /></Page> },
      { path: 'requests/new', element: <Page><PortalNewRequestPage /></Page> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
