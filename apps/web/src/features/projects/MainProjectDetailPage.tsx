import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, useMemo } from 'react'
import { usePageTitle } from '@/hooks/usePageTitle'
import { mainProjectsApi, subProjectsApi, meetingsApi, tasksApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { ProjectStatusPicker } from '@/components/ProjectStatusPicker'
import { PriorityDot } from '@/components/PriorityDot'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { Dialog } from '@/components/Dialog'
import { ProjectClientList } from '@/components/ProjectClientList'
import { TaskCreateDialog } from '@/components/TaskCreateDialog'
import { MeetingCreateEditDialog } from '../meetings/MeetingCreateEditDialog'
import { formatDate, cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  FolderOpen, Plus, Layers, NotebookPen, CheckSquare,
  FileText, Users, TrendingUp, Clock, AlertCircle,
  Calendar, ChevronRight, BarChart3, Archive, Trash2,
  CheckCheck, Play, ExternalLink, MessageSquare,
} from 'lucide-react'
import { BackButton } from '@/components/BackButton'
import { RefBadge } from '@/components/RefBadge'

// ── Types ─────────────────────────────────────────────────────────────────────
type Tab = 'overview' | 'tasks' | 'meetings' | 'reports'
type TaskStatusFilter = 'all' | 'open' | 'in_progress' | 'done' | 'closed' | 'monitoring' | 'linked_out'

const STATUS_COLORS: Record<string, string> = {
  open: '#6b7280',
  in_progress: '#3b82f6',
  done: '#10b981',
  closed: '#8b5cf6',
  monitoring: '#f59e0b',
  linked_out: '#64748b',
}

const PRIORITY_ORDER: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

// ── New Sub-Project Dialog ────────────────────────────────────────────────────
function NewSubProjectDialog({
  mainProjectId, onClose, currentCount,
}: { mainProjectId: string; onClose: () => void; currentCount: number }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [startDate, setStartDate] = useState('')
  const [targetDate, setTargetDate] = useState('')
  const [nameError, setNameError] = useState('')

  const mutation = useMutation({
    mutationFn: () =>
      subProjectsApi.create(mainProjectId, {
        name: name.trim(), description: description || undefined,
        startDate: startDate || undefined, targetDate: targetDate || undefined,
        orderIndex: currentCount + 1,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mainProjects.detail(mainProjectId) })
      toast.success(`Sub-project "${name.trim()}" created`)
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <form onSubmit={e => { e.preventDefault(); if (!name.trim()) { setNameError('Name is required'); return } mutation.mutate() }} className="space-y-4">
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Name *</label>
        <input autoFocus value={name} onChange={e => { setName(e.target.value); if (nameError) setNameError('') }} maxLength={120}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: nameError ? '#ef4444' : 'var(--border-default)', color: 'var(--text-primary)' }}
          placeholder="e.g. Phase 1 — Discovery" />
        {nameError && <p className="text-xs mt-1" style={{ color: '#ef4444' }}>{nameError}</p>}
      </div>
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Description</label>
        <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          placeholder="Optional context…" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Start date</label>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
        </div>
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Target date</label>
          <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
        <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
        <button type="submit" disabled={mutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-60" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
          {mutation.isPending ? 'Creating…' : 'Create Sub-Project'}
        </button>
      </div>
    </form>
  )
}

// ── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color, icon: Icon }: {
  label: string; value: number | string; sub?: string; color?: string; icon?: React.FC<{ className?: string }>
}) {
  return (
    <div className="rounded-xl border p-4 flex flex-col gap-1" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-center gap-2 mb-1">
        {Icon && <Icon className="w-4 h-4" />}
        <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>{label}</p>
      </div>
      <p className="text-2xl font-bold tabular-nums" style={{ color: color ?? 'var(--text-primary)' }}>{value}</p>
      {sub && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{sub}</p>}
    </div>
  )
}

// ── Sub-Project Progress Card ─────────────────────────────────────────────────
function SubProjectCard({ sp, mainProjectId, tasks }: {
  sp: any; mainProjectId: string; tasks: any[]
}) {
  const navigate = useNavigate()
  const spTasks = tasks.filter(t => t.subProjectId === sp.id)
  const total = spTasks.length
  const done = spTasks.filter(t => ['done', 'closed'].includes(t.status)).length
  const inProgress = spTasks.filter(t => t.status === 'in_progress').length
  const pct = total > 0 ? Math.round((done / total) * 100) : 0

  const today = Date.now()
  const start = sp.startDate ? new Date(sp.startDate).getTime() : null
  const end = sp.targetDate ? new Date(sp.targetDate).getTime() : null
  const isOverdue = end && end < today && sp.status !== 'completed'
  const daysLeft = end ? Math.ceil((end - today) / 86400000) : null

  return (
    <button
      onClick={() => navigate(`/projects/${mainProjectId}/sub/${sp.id}`)}
      className="text-left rounded-xl border p-4 flex flex-col gap-3 transition-all hover:shadow-sm hover:border-zinc-300 dark:hover:border-zinc-600"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{sp.name}</p>
          {(sp.startDate || sp.targetDate) && (
            <p className="text-xs mt-0.5" style={{ color: isOverdue ? '#ef4444' : 'var(--text-muted)' }}>
              {sp.startDate && formatDate(sp.startDate)}
              {sp.startDate && sp.targetDate && ' → '}
              {sp.targetDate && formatDate(sp.targetDate)}
              {daysLeft !== null && !isOverdue && daysLeft >= 0 && ` · ${daysLeft}d left`}
              {isOverdue && ' · Overdue'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <StatusBadge status={sp.status} />
          <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
        </div>
      </div>

      {/* Progress bar */}
      {total > 0 && (
        <div>
          <div className="flex justify-between text-xs mb-1.5" style={{ color: 'var(--text-muted)' }}>
            <span>{done}/{total} tasks done</span>
            <span>{pct}%</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: pct === 100 ? '#10b981' : '#3b82f6' }} />
          </div>
          {inProgress > 0 && (
            <p className="text-xs mt-1" style={{ color: '#3b82f6' }}>{inProgress} in progress</p>
          )}
        </div>
      )}
      {total === 0 && (
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No tasks yet</p>
      )}
    </button>
  )
}

// ── Timeline ──────────────────────────────────────────────────────────────────
function ProjectTimeline({ subProjects }: { subProjects: any[] }) {
  const datedSps = subProjects.filter(sp => sp.startDate || sp.targetDate)
  if (datedSps.length === 0) return null

  const dates = datedSps.flatMap(sp => [
    sp.startDate ? new Date(sp.startDate).getTime() : null,
    sp.targetDate ? new Date(sp.targetDate).getTime() : null,
  ]).filter(Boolean) as number[]

  const minDate = Math.min(...dates)
  const maxDate = Math.max(...dates)
  const span = maxDate - minDate || 1
  const today = Date.now()
  const todayPct = Math.max(0, Math.min(100, ((today - minDate) / span) * 100))

  return (
    <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-center gap-2 mb-4">
        <Calendar className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
        <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Timeline</p>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {formatDate(new Date(minDate).toISOString())} – {formatDate(new Date(maxDate).toISOString())}
        </p>
      </div>

      <div className="space-y-3">
        {datedSps.map(sp => {
          const start = sp.startDate ? new Date(sp.startDate).getTime() : minDate
          const end = sp.targetDate ? new Date(sp.targetDate).getTime() : maxDate
          const leftPct = ((start - minDate) / span) * 100
          const widthPct = Math.max(2, ((end - start) / span) * 100)
          const isOverdue = end < today && !['completed', 'done'].includes(sp.status)
          return (
            <div key={sp.id} className="flex items-center gap-3">
              <p className="text-xs truncate w-28 flex-shrink-0 text-right" style={{ color: 'var(--text-secondary)' }}>{sp.name}</p>
              <div className="flex-1 relative h-5">
                <div className="absolute inset-0 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
                <div
                  className="absolute top-0.5 bottom-0.5 rounded"
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: isOverdue ? '#ef4444' : STATUS_COLORS[sp.status] ?? '#6b7280',
                    opacity: 0.75,
                    minWidth: 6,
                  }}
                />
                {/* Today indicator */}
                {today >= minDate && today <= maxDate && (
                  <div className="absolute top-0 bottom-0 w-px" style={{ left: `${todayPct}%`, backgroundColor: '#f59e0b', opacity: 0.9 }} />
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="flex justify-between mt-2">
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(new Date(minDate).toISOString())}</p>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(new Date(maxDate).toISOString())}</p>
      </div>
    </div>
  )
}

// ── Tasks Tab ─────────────────────────────────────────────────────────────────
function TasksTab({ projectId, mainProjectName }: { projectId: string; mainProjectName: string }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('all')

  const tasksKey = keys.mainProjects.tasks(projectId)
  const statusMutation = useMutation({
    mutationFn: async ({ id, status, currentStatus }: { id: string; status: string; currentStatus?: string; updatedAt?: string }) => {
      if (status === 'monitoring') {
        const next = new Date(); next.setDate(next.getDate() + 7)
        return tasksApi.transition(id, { status: 'monitoring', monitoringIntervalDays: 7, monitoringNextCheck: next.toISOString().slice(0, 10) })
      }
      if (status === 'done' && currentStatus === 'open') {
        await tasksApi.transition(id, { status: 'in_progress' })
      }
      return tasksApi.transition(id, { status })
    },
    onMutate: async ({ id, status }) => {
      // Optimistic update of the project's task list — pattern mirrors
      // TaskDetailPage.transitionMutation.
      await qc.cancelQueries({ queryKey: tasksKey })
      const previous = qc.getQueryData(tasksKey)
      qc.setQueryData(tasksKey, (old: any) => {
        if (!old?.data) return old
        return {
          ...old,
          data: old.data.map((t: any) => t.id === id ? { ...t, status } : t),
        }
      })
      return { previous }
    },
    onError: (e: Error, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(tasksKey, context.previous)
      toast.error(e.message ?? 'Failed to update status')
    },
    onSettled: () => {
      // Local + cross-entity (project taskStats + dashboard).
      qc.invalidateQueries({ queryKey: tasksKey })
      invalidateTaskRelatedCaches(qc)
    },
  })
  const [newTaskOpen, setNewTaskOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.mainProjects.tasks(projectId),
    queryFn: () => mainProjectsApi.tasks(projectId),
  })

  const allTasks: any[] = data?.data ?? []
  const now = Date.now()

  const filtered = useMemo(() => {
    let tasks = statusFilter === 'all' ? allTasks : allTasks.filter(t => t.status === statusFilter)
    return tasks.sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9))
  }, [allTasks, statusFilter])

  // Group by sub-project
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; tasks: any[] }>()
    for (const t of filtered) {
      const key = t.subProjectId ?? '__direct__'
      if (!map.has(key)) map.set(key, { label: t.subProject?.name ?? `${mainProjectName} (direct)`, tasks: [] })
      map.get(key)!.tasks.push(t)
    }
    return Array.from(map.entries())
  }, [filtered, mainProjectName])

  const STATUS_FILTERS: { value: TaskStatusFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'open', label: 'Open' },
    { value: 'in_progress', label: 'In Progress' },
    { value: 'monitoring', label: 'Monitoring' },
    { value: 'done', label: 'Done' },
    { value: 'closed', label: 'Closed' },
    { value: 'linked_out', label: 'Linked Out' },
  ]

  const counts: Record<string, number> = useMemo(() => {
    const c: Record<string, number> = { all: allTasks.length }
    for (const t of allTasks) c[t.status] = (c[t.status] ?? 0) + 1
    return c
  }, [allTasks])

  const overdue = allTasks.filter(t => t.dueDate && new Date(t.dueDate).getTime() < now && !['done', 'closed', 'linked_out'].includes(t.status)).length

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 flex-wrap">
          {STATUS_FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => setStatusFilter(f.value)}
              className={cn('px-2.5 py-1 text-xs rounded-full font-medium transition-colors', statusFilter === f.value ? '' : 'hover:opacity-80')}
              style={statusFilter === f.value
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }
                : { backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }
              }
            >
              {f.label}{counts[f.value] !== undefined ? ` ${counts[f.value]}` : ''}
            </button>
          ))}
          {overdue > 0 && (
            <span className="ml-2 text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: '#fee2e2', color: '#dc2626' }}>
              {overdue} overdue
            </span>
          )}
        </div>
        <button
          onClick={() => setNewTaskOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-3.5 h-3.5" /> New Task
        </button>
      </div>

      {/* Task groups */}
      {isLoading ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-12 rounded-lg animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />)}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
          <CheckSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">{statusFilter === 'all' ? 'No tasks yet' : `No ${statusFilter.replace('_', ' ')} tasks`}</p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map(([groupKey, group]) => (
            <div key={groupKey}>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>
                {group.label} <span className="ml-1 normal-case font-normal">({group.tasks.length})</span>
              </p>
              <div className="space-y-1.5">
                {group.tasks.map((t: any) => {
                  const isOverdueTask = t.dueDate && new Date(t.dueDate).getTime() < now && !['done', 'closed', 'linked_out'].includes(t.status)
                  const isDone = ['done', 'closed', 'linked_out'].includes(t.status)
                  const isInProgress = t.status === 'in_progress'
                  const latestUpdate = t.updates?.[0]
                  return (
                    <div
                      key={t.id}
                      className="group rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                    >
                      <div className={`self-stretch w-1.5 flex-shrink-0 ${{ urgent: 'bg-red-500', high: 'bg-orange-500', medium: 'bg-blue-400', low: 'bg-zinc-400' }[t.priority as string] ?? 'bg-zinc-400'}`} />
                      <div className="flex-1 min-w-0 flex flex-col">
                        <button
                          onClick={() => navigate(`/tasks/${t.id}`)}
                          className="w-full text-left px-4 pt-3 pb-2"
                        >
                          <div className="flex items-start gap-2">
                            <span className="flex-1 text-sm font-semibold truncate leading-snug" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <RefBadge refId={t.refId} />
                              <StatusBadge status={t.status} />
                              {t.dueDate && (
                                <span className="text-xs" style={{ color: isOverdueTask ? '#ef4444' : 'var(--text-muted)' }}>
                                  {isOverdueTask ? '⚠ ' : ''}{formatDate(t.dueDate)}
                                </span>
                              )}
                            </div>
                          </div>
                          {latestUpdate && (
                            <p className="text-xs mt-1.5 line-clamp-1 flex items-center gap-1 italic" style={{ color: 'var(--text-muted)' }}>
                              <MessageSquare className="w-3 h-3 flex-shrink-0 not-italic" />
                              {latestUpdate.body.slice(0, 120)}
                            </p>
                          )}
                          {t.description && !latestUpdate && (
                            <p className="text-xs mt-1.5 line-clamp-1" style={{ color: 'var(--text-muted)' }}>{t.description.slice(0, 120)}</p>
                          )}
                        </button>
                        <div className="flex items-center gap-1 px-3 py-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
                          <button
                            onClick={() => navigate(`/tasks/${t.id}`)}
                            className="flex items-center gap-1 px-2 py-1 text-xs rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <ExternalLink className="w-3 h-3" /> Open
                          </button>
                          {!isDone && (
                            <button
                              onClick={() => statusMutation.mutate({ id: t.id, status: 'done', currentStatus: t.status, updatedAt: t.updatedAt })}
                              className="flex items-center gap-1 px-2 py-1 text-xs rounded-md hover:bg-green-50 dark:hover:bg-green-950 transition-colors"
                              style={{ color: '#16a34a' }}
                            >
                              <CheckCheck className="w-3 h-3" /> Done
                            </button>
                          )}
                          {!isInProgress && !isDone && (
                            <button
                              onClick={() => statusMutation.mutate({ id: t.id, status: 'in_progress', updatedAt: t.updatedAt })}
                              className="flex items-center gap-1 px-2 py-1 text-xs rounded-md hover:bg-blue-50 dark:hover:bg-blue-950 transition-colors"
                              style={{ color: '#2563eb' }}
                            >
                              <Play className="w-3 h-3" /> Start
                            </button>
                          )}
                          {isDone && (
                            <button
                              onClick={() => statusMutation.mutate({ id: t.id, status: 'open', updatedAt: t.updatedAt })}
                              className="flex items-center gap-1 px-2 py-1 text-xs rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Clock className="w-3 h-3" /> Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={newTaskOpen} onClose={() => setNewTaskOpen(false)} title="New Task" size="md">
        <TaskCreateDialog
          initialMainProjectId={projectId}
          onSuccess={(taskId) => {
            setNewTaskOpen(false)
            qc.invalidateQueries({ queryKey: keys.mainProjects.tasks(projectId) })
            navigate(`/tasks/${taskId}`)
          }}
          onCancel={() => setNewTaskOpen(false)}
        />
      </Dialog>
    </div>
  )
}

// ── Meetings Tab ──────────────────────────────────────────────────────────────
function MeetingsTab({ projectId }: { projectId: string }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [newMeetingOpen, setNewMeetingOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.meetings.list({ mainProjectId: projectId }),
    queryFn: () => meetingsApi.list({ mainProjectId: projectId }),
  })

  const meetings: any[] = data?.data ?? []

  // Group by upcoming vs past
  const now = Date.now()
  const upcoming = meetings.filter(m => new Date(m.meetingDate).getTime() >= now)
  const past = meetings.filter(m => new Date(m.meetingDate).getTime() < now)

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={() => setNewMeetingOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-3.5 h-3.5" /> New Meeting
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-14 rounded-lg animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />)}</div>
      ) : meetings.length === 0 ? (
        <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
          <NotebookPen className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No meetings yet</p>
        </div>
      ) : (
        <div className="space-y-5">
          {upcoming.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Upcoming</p>
              <div className="space-y-1.5">
                {upcoming.map(m => <MeetingRow key={m.id} m={m} onClick={() => navigate(`/meetings/${m.id}`)} />)}
              </div>
            </div>
          )}
          {past.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Past</p>
              <div className="space-y-1.5">
                {past.map(m => <MeetingRow key={m.id} m={m} onClick={() => navigate(`/meetings/${m.id}`)} />)}
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={newMeetingOpen} onClose={() => setNewMeetingOpen(false)} title="New Meeting" size="lg">
        <MeetingCreateEditDialog
          initialMainProjectId={projectId}
          onSuccess={(m) => { setNewMeetingOpen(false); qc.invalidateQueries({ queryKey: keys.meetings.all }); navigate(`/meetings/${m.id}`) }}
          onCancel={() => setNewMeetingOpen(false)}
        />
      </Dialog>
    </div>
  )
}

function MeetingRow({ m, onClick }: { m: any; onClick: () => void }) {
  const isPast = new Date(m.meetingDate).getTime() < Date.now()
  return (
    <button
      onClick={onClick}
      className="w-full text-left rounded-lg border px-4 py-3 flex items-center gap-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      <NotebookPen className="w-4 h-4 flex-shrink-0" style={{ color: isPast ? 'var(--text-muted)' : '#3b82f6' }} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{m.title}</p>
        {m.subProject && <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>{m.subProject.name}</p>}
      </div>
      <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</span>
    </button>
  )
}

// ── Reports Tab ───────────────────────────────────────────────────────────────
function ReportsTab({ projectId }: { projectId: string }) {
  const navigate = useNavigate()
  const { data, isLoading } = useQuery({
    queryKey: keys.mainProjects.reports(projectId),
    queryFn: () => mainProjectsApi.reports(projectId),
  })
  const reports: any[] = data?.data ?? []

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          onClick={() => navigate(`/reports/new?mainProjectId=${projectId}`)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-3.5 h-3.5" /> New Report
        </button>
      </div>
      {isLoading ? (
        <div className="space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-14 rounded-lg animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />)}</div>
      ) : reports.length === 0 ? (
        <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
          <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No reports yet</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {reports.map(r => (
            <button
              key={r.id}
              onClick={() => navigate(`/reports/${r.id}`)}
              className="w-full text-left rounded-lg border px-4 py-3 flex items-center gap-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            >
              <FileText className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{r.title}</p>
                {(r.periodStart || r.periodEnd) && (
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {r.periodStart && formatDate(r.periodStart)} {r.periodEnd && `→ ${formatDate(r.periodEnd)}`}
                  </p>
                )}
              </div>
              <p className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>{formatDate(r.createdAt)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export function MainProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('overview')
  const [newSubOpen, setNewSubOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)

  // Project detail (includes direct tasks, subProjects, reports, clients, meetings)
  const { data, isLoading } = useQuery({
    queryKey: keys.mainProjects.detail(id!),
    queryFn: () => mainProjectsApi.get(id!),
    enabled: !!id,
  })

  // All tasks across the project (direct + sub-project tasks)
  const { data: allTasksData } = useQuery({
    queryKey: keys.mainProjects.tasks(id!),
    queryFn: () => mainProjectsApi.tasks(id!),
    enabled: !!id,
  })

  const statusMutation = useMutation({
    mutationFn: async (next: { status: string; holdReason: string | null }) => {
      const project = (data as any)?.data
      if (!project) throw new Error('Project not loaded')
      return mainProjectsApi.update(id!, {
        status: next.status,
        holdReason: next.holdReason,
        updatedAt: project.updatedAt,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.mainProjects.detail(id!) })
      invalidateTaskRelatedCaches(qc)
      toast.success('Status updated')
    },
    onError: (e: Error) => toast.error(e.message ?? 'Failed to update status'),
  })

  const archiveMutation = useMutation({
    mutationFn: () => mainProjectsApi.archive(id!),
    onSuccess: () => {
      // Archive hides the project from active lists AND its tasks from
      // default filters — refresh task lists + dashboard too.
      invalidateTaskRelatedCaches(qc)
      const name = data?.data?.name ?? 'Project'
      toast.success(`Archived "${name}"`, {
        action: {
          label: 'Undo',
          onClick: () => mainProjectsApi.restore(id!)
            .then(() => { toast.success(`Restored "${name}"`); invalidateTaskRelatedCaches(qc); navigate(`/projects/${id}`) })
            .catch(() => toast.error('Failed to undo archive')),
        },
      })
      navigate('/projects')
    },
    onError: () => toast.error('Failed to archive project'),
  })

  const deleteMutation = useMutation({
    mutationFn: () => mainProjectsApi.softDelete(id!),
    onSuccess: () => {
      // Soft-delete cascades to sub-projects/tasks/meetings on the server,
      // so every cross-entity list needs a refresh.
      invalidateTaskRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.meetings.all })
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      const name = data?.data?.name ?? 'Project'
      toast.success(`"${name}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => mainProjectsApi.restoreDeleted(id!)
            .then(() => {
              toast.success(`Restored "${name}"`)
              invalidateTaskRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.meetings.all })
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
              navigate(`/projects/${id}`)
            })
            .catch(() => toast.error('Failed to undo delete')),
        },
      })
      navigate('/projects')
    },
    onError: () => toast.error('Failed to delete project'),
  })

  usePageTitle(data?.data?.name ?? 'Project')

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={FolderOpen} title="Project not found" />

  const p = data.data
  const allTasks: any[] = allTasksData?.data ?? []
  const meetings: any[] = (p as any).meetings ?? []

  // Compute stats from all tasks
  const now = Date.now()
  const totalTasks = allTasks.length
  const doneTasks = allTasks.filter(t => ['done', 'closed'].includes(t.status)).length
  const inProgressTasks = allTasks.filter(t => t.status === 'in_progress').length
  const openTasks = allTasks.filter(t => t.status === 'open').length
  const overdueTasks = allTasks.filter(t => t.dueDate && new Date(t.dueDate).getTime() < now && !['done', 'closed', 'linked_out'].includes(t.status)).length
  const completionPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0

  const TABS: { value: Tab; label: string; count?: number }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'tasks', label: 'Tasks', count: totalTasks },
    { value: 'meetings', label: 'Meetings', count: meetings.length },
    { value: 'reports', label: 'Reports', count: p.reports?.length ?? 0 },
  ]

  return (
    <div className="space-y-6">
      <BackButton to="/projects" />
      {/* ── Header ── */}
      <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <ColorDot colorTag={p.colorTag} className="w-3.5 h-3.5" />
            <div className="min-w-0">
              <h1 className="text-xl font-bold truncate" style={{ color: 'var(--text-primary)' }}>{p.name}</h1>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <ProjectStatusPicker
                  status={p.status}
                  holdReason={(p as any).holdReason ?? null}
                  disabled={statusMutation.isPending || !!(p as any).archivedAt}
                  onSave={(next) => statusMutation.mutateAsync(next)}
                />
                {(p as any).archivedAt && (
                  <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>Archived</span>
                )}
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Updated {formatDate(p.updatedAt)}</span>
              </div>
              {p.status === 'on_hold' && (p as any).holdReason && (
                <div className="mt-3 rounded-md border px-3 py-2 text-xs" style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}>
                  <span className="font-medium">On hold:</span> {(p as any).holdReason}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {!(p as any).archivedAt && (
              <button
                onClick={() => setConfirmArchive(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors"
                style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
                title="Archive project"
              >
                <Archive className="w-3.5 h-3.5" /> Archive
              </button>
            )}
            <button
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors text-red-500 hover:bg-red-50 dark:hover:bg-red-950"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        </div>

        {p.notes && (
          <p className="text-sm mt-3" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{p.notes}</p>
        )}

        {/* Clients */}
        {p.clients && p.clients.length > 0 && (
          <div className="flex items-center gap-1.5 mt-3 flex-wrap">
            <Users className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            {p.clients.map((c: any) => (
              <Link
                key={c.clientId}
                to={`/clients/${c.clientId}`}
                className="text-xs px-2 py-0.5 rounded-full border transition-colors hover:border-zinc-400"
                style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
              >
                {c.client?.name ?? 'Client'}
                {c.role && c.role !== 'stakeholder' && <span className="ml-1 opacity-60">· {c.role}</span>}
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Tasks" value={totalTasks} icon={CheckSquare} />
        <StatCard
          label="Completion"
          value={`${completionPct}%`}
          sub={`${doneTasks} done`}
          color={completionPct === 100 ? '#10b981' : completionPct > 50 ? '#3b82f6' : 'var(--text-primary)'}
          icon={BarChart3}
        />
        <StatCard label="In Progress" value={inProgressTasks} color={inProgressTasks > 0 ? '#3b82f6' : undefined} icon={TrendingUp} />
        <StatCard label="Open" value={openTasks} icon={Clock} />
        <StatCard
          label="Overdue"
          value={overdueTasks}
          color={overdueTasks > 0 ? '#ef4444' : undefined}
          icon={AlertCircle}
        />
      </div>

      {/* ── Sub-projects ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Sub-projects <span className="font-normal ml-1" style={{ color: 'var(--text-muted)' }}>({p.subProjects?.length ?? 0})</span>
          </h2>
          <button
            onClick={() => setNewSubOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            <Plus className="w-3.5 h-3.5" /> New Sub-Project
          </button>
        </div>

        {!p.subProjects?.length ? (
          <div className="rounded-xl border border-dashed flex flex-col items-center justify-center py-10 gap-2" style={{ borderColor: 'var(--border-default)' }}>
            <Layers className="w-7 h-7" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No sub-projects yet</p>
            <button onClick={() => setNewSubOpen(true)} className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md transition-colors mt-1"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>
              <Plus className="w-3 h-3" /> Add sub-project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {p.subProjects.map((s: any) => (
              <SubProjectCard key={s.id} sp={s} mainProjectId={id!} tasks={allTasks} />
            ))}
          </div>
        )}
      </div>

      {/* ── Timeline ── */}
      {p.subProjects && p.subProjects.length > 0 && (
        <ProjectTimeline subProjects={p.subProjects} />
      )}

      {/* ── Tabs ── */}
      <div>
        <div className="flex gap-0 border-b overflow-x-auto" style={{ borderColor: 'var(--border-default)' }}>
          {TABS.map(t => (
            <button
              key={t.value}
              onClick={() => setTab(t.value)}
              className={cn('px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors', tab === t.value ? '' : 'border-transparent')}
              style={tab === t.value
                ? { borderBottomColor: 'var(--text-primary)', color: 'var(--text-primary)' }
                : { color: 'var(--text-muted)' }
              }
            >
              {t.label}
              {t.count !== undefined && t.count > 0 && (
                <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="pt-5">
          {tab === 'overview' && (
            <div className="space-y-6">
              {/* Status breakdown */}
              {totalTasks > 0 && (
                <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                  <p className="text-sm font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>Task Status Breakdown</p>
                  <div className="space-y-2">
                    {(['open', 'in_progress', 'monitoring', 'done', 'closed', 'linked_out'] as const).map(status => {
                      const count = allTasks.filter(t => t.status === status).length
                      if (count === 0) return null
                      const pct = Math.round((count / totalTasks) * 100)
                      return (
                        <div key={status}>
                          <div className="flex justify-between text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
                            <span className="capitalize">{status.replace('_', ' ')}</span>
                            <span>{count} ({pct}%)</span>
                          </div>
                          <div className="h-1.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: STATUS_COLORS[status] }} />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Clients management */}
              <ProjectClientList
                projectType="main"
                projectId={id!}
                projectName={p.name}
                linkedClients={(p.clients ?? []).map((c: any) => ({
                  id: c.id, clientId: c.clientId, client: c.client, role: c.role,
                }))}
              />

              {/* Recent meetings preview */}
              {meetings.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Recent Meetings</p>
                    <button onClick={() => setTab('meetings')} className="text-xs" style={{ color: 'var(--text-muted)' }}>See all</button>
                  </div>
                  <div className="space-y-1.5">
                    {meetings.slice(0, 3).map((m: any) => (
                      <MeetingRow key={m.id} m={m} onClick={() => navigate(`/meetings/${m.id}`)} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'tasks' && <TasksTab projectId={id!} mainProjectName={p.name} />}
          {tab === 'meetings' && <MeetingsTab projectId={id!} />}
          {tab === 'reports' && <ReportsTab projectId={id!} />}
        </div>
      </div>

      {/* ── Dialogs ── */}
      <Dialog open={newSubOpen} onClose={() => setNewSubOpen(false)} title="New Sub-Project" size="md">
        <NewSubProjectDialog mainProjectId={id!} onClose={() => setNewSubOpen(false)} currentCount={p.subProjects?.length ?? 0} />
      </Dialog>

      {/* Archive confirm */}
      {confirmArchive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Archive project?</h3>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              "<strong>{p.name}</strong>" will be moved to Archived. You can restore it from there.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmArchive(false)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
              <button onClick={() => { archiveMutation.mutate(); setConfirmArchive(false) }} disabled={archiveMutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>Archive</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Delete project?</h3>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              "<strong>{p.name}</strong>" and all its sub-projects, tasks, and meetings will be moved to Recently Deleted. You can recover them within 30 days.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDelete(false)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
              <button onClick={() => { deleteMutation.mutate(); setConfirmDelete(false) }} disabled={deleteMutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg text-white" style={{ backgroundColor: '#ef4444' }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
