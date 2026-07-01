import { getCookie } from './utils'

/**
 * In dev: VITE_API_URL is unset, so `API_ORIGIN` is '' and paths are
 *   relative — the vite proxy forwards /api/v1 and /health to localhost:3099.
 * In prod (Render): VITE_API_URL is set to the API's full origin
 *   (e.g. 'https://machine-api-xxxx.onrender.com'), so cross-origin
 *   requests carry the absolute URL and CORS handles the rest.
 *
 * Anything appending /api/v1/... should use `apiUrl()`; the SSE/health
 * endpoints (which live OUTSIDE /api/v1 OR want the origin only) use
 * `apiOrigin()`.
 */
export const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
export const apiUrl = (path: string) => `${API_ORIGIN}/api/v1${path.startsWith('/') ? path : '/' + path}`
export const apiOrigin = (path: string = '') => `${API_ORIGIN}${path.startsWith('/') ? path : (path ? '/' + path : '')}`

const BASE = `${API_ORIGIN}/api/v1`

let isRefreshing = false

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts?: RequestInit,
): Promise<T> {
  const isMutating = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method.toUpperCase())
  const headers: Record<string, string> = {}
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (isMutating) {
    const csrf = getCookie('csrf')
    if (csrf) headers['X-CSRF-Token'] = csrf
  }

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...opts,
  })

  if (res.status === 401 && !isRefreshing && !path.includes('/auth/')) {
    isRefreshing = true
    // Try one silent refresh to confirm session is truly gone
    const retry = await fetch(`${BASE}/auth/me`, { credentials: 'include' })
    isRefreshing = false
    if (!retry.ok) {
      // Only redirect if we're not already on the login page
      if (!window.location.pathname.startsWith('/login')) {
        const next = encodeURIComponent(window.location.pathname + window.location.search)
        // `expired=1` lets LoginPage tell apart "session timed out mid-work"
        // from "user deep-linked while logged out" — only the first deserves
        // a toast, otherwise we'd nag every fresh visitor.
        window.location.href = `/login?expired=1&next=${next}`
      }
      throw new Error('Unauthorized')
    }
    // Session still valid — retry original request once
    return request<T>(method, path, body, opts)
  }

  if (!res.ok) {
    let errBody: { error?: string; message?: string; requestId?: string } = {}
    try { errBody = await res.json() } catch {}
    const err = new ApiError(res.status, errBody.error ?? errBody.message ?? 'Request failed', errBody.requestId)
    throw err
  }

  if (res.status === 204) return undefined as T
  return res.json()
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public requestId?: string) {
    super(message)
  }
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
}

export interface AuthUser {
  id: string
  email: string
  name: string | null
  role: 'admin' | 'client'
  clientId: string | null
}

// ── Auth ──────────────────────────────────────────────────────────────────
export const authApi = {
  login: (email: string, password: string) =>
    api.post<{ data: AuthUser }>('/auth/login', { email, password }),
  me: () => api.get<{ data: AuthUser }>('/auth/me'),
  logout: () => api.post('/auth/logout'),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api.post('/auth/change-password', body),
}

// ── Portal (client-facing) ────────────────────────────────────────────────
export interface ClientRequest {
  id: string
  clientId: string
  mainProjectId: string | null
  requestType: string
  title: string
  description: string | null
  status: string
  adminNotes: string | null
  createdAt: string
  updatedAt: string
  client?: { id: string; name: string; company: string | null; email?: string }
  mainProject?: { id: string; name: string; colorTag: string } | null
}

export const portalApi = {
  me: () => api.get<{ data: any }>('/portal/me'),
  projects: () => api.get<{ data: any[] }>('/portal/projects'),
  project: (id: string) => api.get<{ data: any }>(`/portal/projects/${id}`),
  requests: () => api.get<{ data: ClientRequest[] }>('/portal/requests'),
  submitRequest: (body: { requestType: string; title: string; description?: string; mainProjectId?: string; refEntityType?: string; refEntityId?: string }) =>
    api.post<{ data: ClientRequest }>('/portal/requests', body),
  projectEntities: (projectId: string) => api.get<{ data: { tasks: any[]; meetings: any[]; reports: any[] } }>(`/portal/projects/${projectId}/entities`),
}

// ── Client Requests (admin) ───────────────────────────────────────────────
export const clientRequestsApi = {
  list: (params?: { status?: string; clientId?: string }) => {
    const qs = params ? '?' + new URLSearchParams(Object.fromEntries(Object.entries(params).filter(([, v]) => v))).toString() : ''
    return api.get<{ data: ClientRequest[] }>(`/client-requests${qs}`)
  },
  pendingCount: () => api.get<{ data: { count: number } }>('/client-requests/pending-count'),
  get: (id: string) => api.get<{ data: ClientRequest }>(`/client-requests/${id}`),
  update: (id: string, body: { status?: string; adminNotes?: string }) =>
    api.patch<{ data: ClientRequest }>(`/client-requests/${id}`, body),
  dismiss: (id: string) => api.delete(`/client-requests/${id}`),
}

// ── Audit Logs ───────────────────────────────────────────────────────────
export interface AuditLog {
  id: string
  entityType: string
  entityId: string
  entityName: string | null
  action: string
  actorUserId: string | null
  beforeJson: string | null
  afterJson: string | null
  createdAt: string
  actor?: { id: string; name: string | null; email: string } | null
}
export const logsApi = {
  list: (params?: { page?: number; entityType?: string; action?: string; search?: string }) => {
    const p: Record<string, string> = {}
    if (params?.page && params.page > 1) p.page = String(params.page)
    if (params?.entityType && params.entityType !== 'all') p.entityType = params.entityType
    if (params?.action && params.action !== 'all') p.action = params.action
    if (params?.search) p.search = params.search
    const qs = Object.keys(p).length ? '?' + new URLSearchParams(p).toString() : ''
    return api.get<{ data: AuditLog[]; meta: { total: number; page: number; pageSize: number; totalPages: number } }>(`/logs${qs}`)
  },
  filters: () => api.get<{ data: { entityTypes: string[]; actions: string[] } }>('/logs/filters'),
}

// ── Backups (admin) ──────────────────────────────────────────────────────
export interface BackupLog {
  id: string
  startedAt: string
  finishedAt: string | null
  status: 'success' | 'failure' | 'in_progress'
  bytes: number | null
  tableCount: number | null
  durationMs: number | null
  filename: string | null
  error: string | null
  piHostname: string | null
  createdAt: string
}

export const backupsApi = {
  list: (limit = 90) => api.get<{
    data: BackupLog[]
    meta: { total: number; latestSuccessAt: string | null }
  }>(`/backups?limit=${limit}`),
}

// ── Client Portal Access (admin manages) ─────────────────────────────────
export const portalAccessApi = {
  get: (clientId: string) => api.get<{ data: { email: string; createdAt: string } | null }>(`/clients/${clientId}/portal-access`),
  create: (clientId: string, body: { email: string; password: string }) =>
    api.post<{ data: { email: string; createdAt: string } }>(`/clients/${clientId}/portal-access`, body),
  resetPassword: (clientId: string, password: string) =>
    api.patch(`/clients/${clientId}/portal-access`, { password }),
  revoke: (clientId: string) => api.delete(`/clients/${clientId}/portal-access`),
}

// ── Dashboard ─────────────────────────────────────────────────────────────
export const dashboardApi = {
  get: () => api.get<{ data: DashboardData }>('/dashboard'),
}

// ── Main Projects ─────────────────────────────────────────────────────────
export const mainProjectsApi = {
  list: (params?: Record<string, string | boolean | undefined>) => {
    const clean: Record<string, string> = {}
    if (params) Object.entries(params).forEach(([k, v]) => { if (v !== undefined) clean[k] = String(v) })
    const qs = Object.keys(clean).length ? '?' + new URLSearchParams(clean).toString() : ''
    return api.get<{ data: (MainProject & { subProjectCount?: number; taskStats?: { total: number; open: number; inProgress: number; done: number }; subProjects?: SubProject[]; tasks?: Task[]; reports?: Report[]; clients?: ProjectClient[]; description?: string | null })[]; nextCursor: string | null }>(`/main-projects${qs}`)
  },
  get: (id: string) => api.get<{ data: MainProject & { subProjects?: SubProject[]; tasks?: Task[]; reports?: Report[]; clients?: (ProjectClient & { client: Client })[]; description?: string | null } }>(`/main-projects/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: MainProject }>('/main-projects', body),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: MainProject }>(`/main-projects/${id}`, body),
  archive: (id: string) => api.post<{ data: MainProject }>(`/main-projects/${id}/archive`),
  restore: (id: string) => api.post<{ data: MainProject }>(`/main-projects/${id}/restore`),
  softDelete: (id: string) => api.post<{ data: { id: string } }>(`/main-projects/${id}/delete`),
  restoreDeleted: (id: string) => api.post<{ data: { id: string } }>(`/main-projects/${id}/restore-deleted`),
  deleteForever: (id: string) => api.post(`/main-projects/${id}/delete-forever`),
  subProjects: (id: string, includeArchived = false) =>
    api.get<{ data: SubProject[] }>(`/main-projects/${id}/sub-projects${includeArchived ? '?includeArchived=true' : ''}`),
  clients: (id: string) => api.get<{ data: ProjectClient[] }>(`/main-projects/${id}/clients`),
  linkClient: (id: string, body: { clientId: string; role: string }) =>
    api.post(`/main-projects/${id}/clients`, body),
  updateClientRole: (id: string, clientId: string, role: string) =>
    api.patch(`/main-projects/${id}/clients/${clientId}`, { role }),
  unlinkClient: (id: string, clientId: string) =>
    api.delete(`/main-projects/${id}/clients/${clientId}`),
  tasks: (id: string) => api.get<{ data: Task[] }>(`/main-projects/${id}/tasks`),
  createTask: (id: string, body: Record<string, unknown>) =>
    api.post<{ data: Task }>(`/main-projects/${id}/tasks`, body),
  reports: (id: string) => api.get<{ data: Report[] }>(`/main-projects/${id}/reports`),
  createReport: (id: string, body: Record<string, unknown>) =>
    api.post<{ data: Report }>(`/main-projects/${id}/reports`, body),
}

// ── Sub-Projects ──────────────────────────────────────────────────────────
export const subProjectsApi = {
  create: (mainProjectId: string, body: Record<string, unknown>) =>
    api.post<{ data: SubProject }>(`/main-projects/${mainProjectId}/sub-projects`, body),
  list: (mainProjectId: string) =>
    api.get<{ data: (SubProject & { tasks?: Task[]; reports?: Report[]; clients?: ProjectClient[]; mainProject?: MainProject | null; description?: string | null })[] }>(`/main-projects/${mainProjectId}/sub-projects`),
  get: (id: string) => api.get<{ data: SubProject & { tasks?: Task[]; reports?: Report[]; clients?: ProjectClient[]; mainProject?: MainProject | null; description?: string | null } }>(`/sub-projects/${id}`),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: SubProject }>(`/sub-projects/${id}`, body),
  archive: (id: string) => api.post<{ data: SubProject }>(`/sub-projects/${id}/archive`),
  restore: (id: string) => api.post<{ data: SubProject }>(`/sub-projects/${id}/restore`),
  reorder: (id: string, orderIndex: number) => api.post(`/sub-projects/${id}/reorder`, { orderIndex }),
  clients: (id: string) => api.get<{ data: ProjectClient[] }>(`/sub-projects/${id}/clients`),
  linkClient: (id: string, body: { clientId: string; role: string }) =>
    api.post(`/sub-projects/${id}/clients`, body),
  updateClientRole: (id: string, clientId: string, role: string) =>
    api.patch(`/sub-projects/${id}/clients/${clientId}`, { role }),
  unlinkClient: (id: string, clientId: string) =>
    api.delete(`/sub-projects/${id}/clients/${clientId}`),
  promoteOwner: (id: string, newOwnerId: string) =>
    api.post(`/sub-projects/${id}/promote-owner`, { newOwnerId }),
  tasks: (id: string) => api.get<{ data: Task[] }>(`/sub-projects/${id}/tasks`),
  createTask: (id: string, body: Record<string, unknown>) =>
    api.post<{ data: Task }>(`/sub-projects/${id}/tasks`, body),
  reports: (id: string) => api.get<{ data: Report[] }>(`/sub-projects/${id}/reports`),
}

// ── Tasks ─────────────────────────────────────────────────────────────────
export const tasksApi = {
  list: (params?: Record<string, string | string[]>) => {
    const qs = params
      ? '?' + Object.entries(params).flatMap(([k, v]) =>
          Array.isArray(v) ? v.map(val => `${k}=${encodeURIComponent(val)}`) : [`${k}=${encodeURIComponent(v)}`]
        ).join('&')
      : ''
    return api.get<{ data: TaskWithRelations[]; nextCursor: string | null }>(`/tasks${qs}`)
  },
  get: (id: string) => api.get<{ data: TaskDetail }>(`/tasks/${id}`),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: Task }>(`/tasks/${id}`, body),
  transition: (id: string, body: Record<string, unknown>) => api.post<{ data: Task }>(`/tasks/${id}/transition`, body),
  monitoringCheck: (id: string, body: { action: string; note: string }) =>
    api.post<{ data: Task }>(`/tasks/${id}/monitoring-check`, body),
  reorder: (id: string, orderIndex: number) => api.post(`/tasks/${id}/reorder`, { orderIndex }),
  focus: () => api.get<{ data: FocusData }>('/focus'),
  create: (body: Record<string, unknown>) => api.post<{ data: Task }>('/tasks', body),
  updates: (id: string) => api.get<{ data: TaskUpdate[] }>(`/tasks/${id}/updates`),
  addUpdate: (id: string, body: { body: string; followUpDate?: string | null }) =>
    api.post<{ data: TaskUpdate }>(`/tasks/${id}/updates`, body),
  editUpdate: (taskId: string, updateId: string, body: string) =>
    api.patch(`/tasks/${taskId}/updates/${updateId}`, { body }),
  deleteUpdate: (taskId: string, updateId: string) =>
    api.delete(`/tasks/${taskId}/updates/${updateId}`),
  links: (id: string) => api.get<{ data: { linksFrom: TaskLink[]; linksTo: TaskLink[] } }>(`/tasks/${id}/links`),
  addLink: (id: string, body: { targetTaskId: string; linkType: string }) =>
    api.post<{ data: TaskLink }>(`/tasks/${id}/links`, body),
  createAndLink: (id: string, body: Record<string, unknown>) =>
    api.post<{ data: { task: Task; link: TaskLink } }>(`/tasks/${id}/links/create-and-link`, body),
  deleteLink: (id: string, linkId: string) => api.delete(`/tasks/${id}/links/${linkId}`),
  chain: (id: string) => api.get<{ data: Array<{ id: string; title: string; status: string; priority: string; isCurrent: boolean; projectName: string; projectColorTag: string }> }>(`/tasks/${id}/chain`),
  softDelete: (id: string) => api.post<{ data: { id: string } }>(`/tasks/${id}/delete`),
  restoreDeleted: (id: string) => api.post<{ data: { id: string } }>(`/tasks/${id}/restore-deleted`),
  deleteForever: (id: string) => api.post(`/tasks/${id}/delete-forever`),
}

// ── Clients ───────────────────────────────────────────────────────────────
export const clientsApi = {
  list: (params?: Record<string, string | boolean | undefined>) => {
    const clean: Record<string, string> = {}
    if (params) Object.entries(params).forEach(([k, v]) => { if (v !== undefined) clean[k] = String(v) })
    const qs = Object.keys(clean).length ? '?' + new URLSearchParams(clean).toString() : ''
    return api.get<{ data: Client[]; nextCursor: string | null }>(`/clients${qs}`)
  },
  get: (id: string) => api.get<{ data: ClientDetail }>(`/clients/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: Client }>('/clients', body),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: Client }>(`/clients/${id}`, body),
  archive: (id: string) => api.post<{ data: Client }>(`/clients/${id}/archive`),
  unarchive: (id: string) => api.post<{ data: Client }>(`/clients/${id}/restore`),
  restore: (id: string) => api.post<{ data: Client }>(`/clients/${id}/restore`),
  softDelete: (id: string) => api.post<{ data: { id: string } }>(`/clients/${id}/delete`),
  restoreDeleted: (id: string) => api.post<{ data: { id: string } }>(`/clients/${id}/restore-deleted`),
  deleteForever: (id: string) => api.post(`/clients/${id}/delete-forever`),
}

// ── Reports ───────────────────────────────────────────────────────────────
export const reportsApi = {
  list: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : ''
    return api.get<{ data: (Report & { mainProject?: MainProject | null; subProject?: SubProject | null })[] }>(`/reports${qs}`)
  },
  get: (id: string) => api.get<{ data: Report & { mainProject?: MainProject | null; subProject?: SubProject | null } }>(`/reports/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: Report }>('/reports', body),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: Report }>(`/reports/${id}`, body),
  delete: (id: string) => api.delete(`/reports/${id}`),
  draft: (params: Record<string, string | undefined>) => {
    const clean: Record<string, string> = {}
    Object.entries(params).forEach(([k, v]) => { if (v) clean[k] = v })
    const qs = '?' + new URLSearchParams(clean).toString()
    return api.get<{ data: { body: string; suggestedTitle?: string } }>(`/reports/draft${qs}`)
  },
}

// ── Meetings ─────────────────────────────────────────────────────────────
export interface Meeting {
  id: string
  refId?: string | null
  mainProjectId: string | null
  subProjectId: string | null
  title: string
  meetingDate: string
  attendees: string | null
  content: string | null
  archivedAt: string | null
  deletedAt: string | null
  createdAt: string
  updatedAt: string
  mainProject?: MainProject | null
  subProject?: (SubProject & { mainProject?: MainProject | null }) | null
  snippet?: string | null
}

export const meetingsApi = {
  list: (params?: Record<string, string | undefined>) => {
    const clean: Record<string, string> = {}
    Object.entries(params ?? {}).forEach(([k, v]) => { if (v !== undefined) clean[k] = v })
    const qs = Object.keys(clean).length ? '?' + new URLSearchParams(clean).toString() : ''
    return api.get<{ data: Meeting[] }>(`/meetings${qs}`)
  },
  get: (id: string) => api.get<{ data: Meeting }>(`/meetings/${id}`),
  create: (body: Record<string, unknown>) => api.post<{ data: Meeting }>('/meetings', body),
  update: (id: string, body: Record<string, unknown>) => api.patch<{ data: Meeting }>(`/meetings/${id}`, body),
  archive: (id: string) => api.post<{ data: Meeting }>(`/meetings/${id}/archive`, {}),
  restore: (id: string) => api.post<{ data: Meeting }>(`/meetings/${id}/restore`, {}),
  softDelete: (id: string) => api.post<{ data: { id: string } }>(`/meetings/${id}/delete`, {}),
  restoreDeleted: (id: string) => api.post<{ data: { id: string } }>(`/meetings/${id}/restore-deleted`, {}),
  deleteForever: (id: string) => api.post(`/meetings/${id}/delete-forever`, {}),
}

// ── Recently Deleted ─────────────────────────────────────────────────────
export interface DeletedItem {
  id: string
  type: 'main_project' | 'sub_project' | 'task' | 'client' | 'meeting'
  name: string
  colorTag: string
  projectName: string | null
  deletedAt: string
  daysRemaining: number
}

export const recentlyDeletedApi = {
  list: () => api.get<{ data: DeletedItem[] }>('/recently-deleted'),
  restore: (type: string, id: string) => api.post<{ data: { id: string; type: string } }>(`/recently-deleted/${type}/${id}/restore`),
  deleteForever: (type: string, id: string) => api.post(`/recently-deleted/${type}/${id}/delete-forever`),
}

// ── Calendar ──────────────────────────────────────────────────────────────
export interface CalendarAccount {
  connected: boolean
  email?: string
  status?: 'active' | 'reauth_required'
  primaryCalendarId?: string
  lastIncrementalAt?: string
  syncErrors?: { meetings: number; tasks: number }
}

export const calendarApi = {
  account: () => api.get<{ data: CalendarAccount }>('/calendar/account'),
  disconnect: () => api.post('/calendar/disconnect', {}),
  syncNow: () => api.post('/calendar/sync/run', {}),
  inboxCount: () => api.get<{ data: { count: number } }>('/calendar/inbox/count'),
  inbox: (status = 'pending') => api.get<{ data: any[] }>(`/calendar/inbox?status=${status}`),
  syncErrors: () => api.get<{ data: { meetings: any[]; tasks: any[] } }>('/calendar/sync-errors'),
  approveInboxItem: (id: string, body: { as: 'meeting' | 'task'; mainProjectId?: string; subProjectId?: string; priority?: string }) =>
    api.post(`/calendar/inbox/${id}/approve`, body),
  dismissInboxItem: (id: string) => api.post(`/calendar/inbox/${id}/dismiss`, {}),
  undismissInboxItem: (id: string) => api.post(`/calendar/inbox/${id}/undismiss`, {}),
}

// ── Search ────────────────────────────────────────────────────────────────
export const searchApi = {
  search: (q: string) => api.get<{ data: SearchResults }>(`/search?q=${encodeURIComponent(q)}`),
}

// ── Types ─────────────────────────────────────────────────────────────────
export interface MainProject {
  id: string; name: string; colorTag: string; status: string
  holdReason: string | null
  notes: string | null
  startDate: string | null; dueDate: string | null
  archivedAt: string | null; orderIndex: number; createdAt: string; updatedAt: string
}
export interface SubProject {
  id: string; mainProjectId: string; name: string; status: string
  holdReason: string | null
  notes: string | null
  startDate: string | null; targetDate: string | null; archivedAt: string | null
  orderIndex: number; createdAt: string; updatedAt: string
}
export interface Task {
  id: string; mainProjectId: string | null; subProjectId: string | null
  refId?: string | null
  title: string; description: string | null; status: string; priority: string
  assignedClientId: string | null; dueDate: string | null; resolvedAt: string | null
  closeReason: string | null; monitoringIntervalDays: number | null
  monitoringNextCheck: string | null; orderIndex: number; createdAt: string; updatedAt: string
}
export interface TaskWithRelations extends Task {
  mainProject: { id: string; name: string; colorTag: string } | null
  subProject: { id: string; name: string; mainProject: { id: string; name: string; colorTag: string } } | null
  updates: TaskUpdate[]
}
export interface TaskDetail extends TaskWithRelations {
  linksFrom: TaskLink[]
  linksTo: TaskLink[]
}
export interface TaskUpdate {
  id: string; taskId: string; actorUserId: string | null; body: string
  followUpDate: string | null; editedAt: string | null; createdAt: string
}
export interface TaskLink {
  id: string; sourceTaskId: string; targetTaskId: string; linkType: string; createdAt: string
  targetTask?: Task & { mainProject?: { id: string; name: string; colorTag: string } | null }
  sourceTask?: Task & { mainProject?: { id: string; name: string; colorTag: string } | null }
}
export interface Client {
  id: string; name: string; company: string | null; email: string | null
  phone: string | null; notes: string | null; archivedAt: string | null
  createdAt: string; updatedAt: string
  _count?: { projectClients: number; requests: number }
  // API returns `portalUser` (singular, one-to-one) from the Client relation.
  // Truthy when this client has portal access provisioned.
  portalUser?: { id: string } | null
}
export interface ClientDetail extends Client {
  projectClients: Array<ProjectClient & { mainProject: MainProject | null; subProject: SubProject | null }>
}
export interface ProjectClient {
  id: string; clientId: string; mainProjectId: string | null; subProjectId: string | null
  role: string; linkedAt: string; client?: Client
}
export interface Report {
  id: string; mainProjectId: string | null; subProjectId: string | null
  refId?: string | null
  title: string; body: string; periodStart: string | null; periodEnd: string | null
  createdAt: string; updatedAt: string
}
export interface DashboardData {
  stats: { activeMainProjects: number; inProgressTasks: number; followUpsDue: number; overdueTasks: number }
  mainProjects: Array<{
    id: string; name: string; colorTag: string; status: string
    subProjectCount: number
    taskStats: { total: number; open: number; inProgress: number; done: number }
    clients: Array<{ id: string; name: string }>
  }>
  recentActivity: Array<{
    id: string; entityType: string; entityId: string; entityName: string | null
    action: string; createdAt: string
    actor: { id: string; name: string | null; email: string } | null
  }>
}
export interface FocusData {
  followUps: Array<{ task: Task } & TaskUpdate>
  monitoringDue: Task[]
  inProgress: Task[]
  overdue: Task[]
}
export interface SearchResults {
  mainProjects: Array<{ id: string; name: string; colorTag: string; status: string; type: string }>
  subProjects: Array<{ id: string; name: string; colorTag: string; status: string; type: string; mainProjectId: string; subtitle: string }>
  tasks: Array<{ id: string; title: string; status: string; type: string; projectName: string; colorTag: string; mainProjectId: string | null; subProjectId: string | null }>
  clients: Array<{ id: string; name: string; company: string | null; type: string }>
  meetings: Array<{ id: string; title: string; meetingDate: string; type: string; projectName: string; colorTag: string; mainProjectId: string | null; subProjectId: string | null }>
  reports: Array<{ id: string; title: string; type: string; projectName: string; colorTag: string; mainProjectId: string | null; subProjectId: string | null }>
}
