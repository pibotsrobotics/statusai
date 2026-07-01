import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { tasksApi, mainProjectsApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { StatusBadge } from '@/components/StatusBadge'
import { PriorityDot } from '@/components/PriorityDot'
import { ColorDot, ColorBar } from '@/components/ColorDot'
import { EmptyState } from '@/components/EmptyState'
import { SkeletonList } from '@/components/skeletons'
import { formatDate, cn } from '@/lib/utils'
import { CheckSquare, Plus, X, CheckCheck, Play, Clock, Eye, Bell, MessageSquare, Calendar, AlignLeft, Trash2 } from 'lucide-react'
import { RefBadge } from '@/components/RefBadge'
import { ConfirmDialog } from '@/components/ConfirmDialog'

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low',
}
const PRIORITY_COLOR: Record<string, string> = {
  urgent: '#ef4444', high: '#f97316', medium: '#3b82f6', low: '#9ca3af',
}

const STATUSES = ['open', 'in_progress', 'monitoring', 'done', 'closed', 'linked_out']
const PRIORITIES = ['urgent', 'high', 'medium', 'low']
const DUE_FILTERS = [
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due today' },
  { value: 'this_week', label: 'This week' },
  { value: 'no_date', label: 'No date' },
]

export function TaskListPage() {
  usePageTitle('Tasks')
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)

  const selectedStatuses = params.getAll('status').length > 0
    ? params.getAll('status')
    : ['open', 'in_progress', 'monitoring']
  const selectedPriorities = params.getAll('priority')
  const selectedDue = params.get('due') ?? undefined
  const selectedProject = params.get('mainProjectId') ?? undefined
  const sort = params.get('sort') ?? 'created_at'
  const order = params.get('order') ?? 'desc'

  const filterParams: Record<string, string | string[]> = {}
  if (selectedStatuses.length) filterParams.status = selectedStatuses
  if (selectedPriorities.length) filterParams.priority = selectedPriorities
  if (selectedDue) filterParams.due = selectedDue
  if (selectedProject) filterParams.mainProjectId = selectedProject
  filterParams.sort = sort
  filterParams.order = order

  const { data, isLoading } = useQuery({
    queryKey: keys.tasks.list(filterParams),
    queryFn: () => tasksApi.list(filterParams),
    placeholderData: keepPreviousData,
  })

  const { data: projectsData } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
  })

  const toggleStatus = (s: string) => {
    const next = new URLSearchParams(params)
    next.delete('status')
    const current = params.getAll('status').length > 0 ? params.getAll('status') : ['open', 'in_progress', 'monitoring']
    const updated = current.includes(s) ? current.filter(x => x !== s) : [...current, s]
    updated.forEach(v => next.append('status', v))
    setParams(next)
  }

  const togglePriority = (p: string) => {
    const next = new URLSearchParams(params)
    next.delete('priority')
    const current = params.getAll('priority')
    const updated = current.includes(p) ? current.filter(x => x !== p) : [...current, p]
    updated.forEach(v => next.append('priority', v))
    setParams(next)
  }

  const setDue = (v: string | undefined) => {
    const next = new URLSearchParams(params)
    if (v) next.set('due', v); else next.delete('due')
    setParams(next)
  }

  const clearFilters = () => setParams(new URLSearchParams())

  const hasActiveFilters = params.getAll('status').length > 0 || selectedPriorities.length > 0 || !!selectedDue || !!selectedProject

  const qc = useQueryClient()
  const listKey = keys.tasks.list(filterParams)
  const statusMutation = useMutation({
    mutationFn: async ({ id, status, currentStatus }: { id: string; status: string; currentStatus?: string; updatedAt?: string }) => {
      if (status === 'monitoring') {
        const next = new Date(); next.setDate(next.getDate() + 7)
        return tasksApi.transition(id, { status: 'monitoring', monitoringIntervalDays: 7, monitoringNextCheck: next.toISOString().slice(0, 10) })
      }
      // open → done requires two steps: open → in_progress → done
      if (status === 'done' && currentStatus === 'open') {
        await tasksApi.transition(id, { status: 'in_progress' })
      }
      return tasksApi.transition(id, { status })
    },
    onMutate: async ({ id, status }) => {
      // Optimistically patch the visible list so the badge + action bar
      // update instantly. Pattern mirrors TaskDetailPage's transitionMutation.
      await qc.cancelQueries({ queryKey: listKey })
      const previous = qc.getQueryData(listKey)
      qc.setQueryData(listKey, (old: any) => {
        if (!old?.data) return old
        return {
          ...old,
          data: old.data.map((t: any) => t.id === id ? { ...t, status } : t),
        }
      })
      return { previous }
    },
    onError: (e: Error, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(listKey, context.previous)
      toast.error(e.message ?? 'Failed to update status')
    },
    onSettled: () => {
      // Local list + cross-entity (projects taskStats, dashboard counts).
      invalidateTaskRelatedCaches(qc)
    },
  })

  const toggleSelected = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  const clearSelection = () => setSelected(new Set())

  const bulkSoftDelete = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBulkBusy(true)
    const previous = qc.getQueryData(listKey)
    qc.setQueryData(listKey, (old: any) => {
      if (!old?.data) return old
      return { ...old, data: old.data.filter((t: any) => !selected.has(t.id)) }
    })
    try {
      const results = await Promise.allSettled(ids.map(id => tasksApi.softDelete(id)))
      const ok = results.filter(r => r.status === 'fulfilled').length
      const failed = results.length - ok
      if (failed > 0) {
        qc.setQueryData(listKey, previous)
        toast.error(`Failed to delete ${failed} of ${ids.length} task${ids.length === 1 ? '' : 's'}`)
      } else {
        toast.success(`${ok} task${ok === 1 ? '' : 's'} moved to Recently Deleted`, {
          action: {
            label: 'Undo',
            onClick: () => Promise.allSettled(ids.map(id => tasksApi.restoreDeleted(id)))
              .then(() => { toast.success(`Restored ${ids.length} task${ids.length === 1 ? '' : 's'}`); invalidateTaskRelatedCaches(qc); qc.invalidateQueries({ queryKey: keys.recentlyDeleted }) }),
          },
        })
      }
    } finally {
      invalidateTaskRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      clearSelection()
      setBulkBusy(false)
      setBulkDeleteOpen(false)
    }
  }

  const bulkMarkDone = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBulkBusy(true)
    try {
      const results = await Promise.allSettled(ids.map(async id => {
        const task = (data?.data ?? []).find(t => t.id === id)
        if (task?.status === 'open') {
          await tasksApi.transition(id, { status: 'in_progress' })
        }
        return tasksApi.transition(id, { status: 'done' })
      }))
      const ok = results.filter(r => r.status === 'fulfilled').length
      const failed = results.length - ok
      if (failed > 0) toast.error(`Failed to update ${failed} of ${ids.length} task${ids.length === 1 ? '' : 's'}`)
      if (ok > 0) toast.success(`Marked ${ok} task${ok === 1 ? '' : 's'} done`)
    } finally {
      invalidateTaskRelatedCaches(qc)
      clearSelection()
      setBulkBusy(false)
    }
  }

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Tasks</h1>
        <button
          onClick={() => navigate('/tasks/new')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-4 h-4" /> New Task
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="flex flex-wrap gap-1">
          {STATUSES.map(s => (
            <button
              key={s}
              onClick={() => toggleStatus(s)}
              className={cn('px-2.5 py-1 text-xs rounded-full border transition-colors font-medium', selectedStatuses.includes(s) ? 'border-transparent' : 'bg-transparent')}
              style={selectedStatuses.includes(s)
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)', borderColor: 'var(--text-primary)' }
                : { borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }
              }
            >
              {s.replace('_', ' ')}
            </button>
          ))}
        </div>
        <div className="w-px h-4" style={{ backgroundColor: 'var(--border-default)' }} />
        <div className="flex gap-1">
          {PRIORITIES.map(p => (
            <button
              key={p}
              onClick={() => togglePriority(p)}
              className={cn('px-2 py-1 text-xs rounded-full border transition-colors flex items-center gap-1', selectedPriorities.includes(p) ? 'border-transparent' : 'bg-transparent')}
              style={selectedPriorities.includes(p)
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)', borderColor: 'var(--text-primary)' }
                : { borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }
              }
            >
              <PriorityDot priority={p} /> {p}
            </button>
          ))}
        </div>
        <div className="w-px h-4" style={{ backgroundColor: 'var(--border-default)' }} />
        <div className="flex gap-1">
          {DUE_FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => setDue(selectedDue === f.value ? undefined : f.value)}
              className={cn('px-2.5 py-1 text-xs rounded-full border transition-colors', selectedDue === f.value ? 'border-transparent' : 'bg-transparent')}
              style={selectedDue === f.value
                ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }
                : { borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }
              }
            >
              {f.label}
            </button>
          ))}
        </div>
        {hasActiveFilters && (
          <button onClick={clearFilters} className="flex items-center gap-1 text-xs px-2 py-1 rounded" style={{ color: 'var(--text-muted)' }}>
            <X className="w-3 h-3" /> Clear
          </button>
        )}
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="sticky top-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-3 py-2 rounded-none sm:rounded-lg border flex items-center gap-2 flex-wrap shadow-sm"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {selected.size} selected
          </span>
          <button
            onClick={bulkMarkDone}
            disabled={bulkBusy}
            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-green-50 dark:hover:bg-green-950 disabled:opacity-50"
            style={{ color: '#16a34a' }}
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark done
          </button>
          <button
            onClick={() => setBulkDeleteOpen(true)}
            disabled={bulkBusy}
            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
            style={{ color: '#dc2626' }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
          <button
            onClick={clearSelection}
            disabled={bulkBusy}
            className="ml-auto flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3 h-3" /> Clear
          </button>
        </div>
      )}

      {/* List */}
      {isLoading ? (
        <SkeletonList />
      ) : !data?.data.length ? (
        hasActiveFilters ? (
          <EmptyState
            icon={CheckSquare}
            title="No tasks match"
            description="Try clearing or adjusting filters."
            actionLabel="Clear filters"
            onAction={clearFilters}
          />
        ) : (
          <EmptyState
            icon={CheckSquare}
            title="Welcome to Tasks"
            description="Track work as bite-sized items linked to a project. Create your first task to get started."
            actionLabel="New Task"
            onAction={() => navigate('/tasks/new')}
          />
        )
      ) : (
        <div className="space-y-2">
          {data.data.map(task => {
            const project = task.mainProject ?? task.subProject?.mainProject
            const colorTag = project?.colorTag ?? 'zinc'
            const overdue = task.dueDate && !['done', 'closed', 'linked_out'].includes(task.status) && new Date(task.dueDate) < new Date()
            const isDone = ['done', 'closed', 'linked_out'].includes(task.status)
            const isInProgress = task.status === 'in_progress'
            const latestUpdate = task.updates[0]
            const isMonitoring = task.status === 'monitoring'
            const isSelected = selected.has(task.id)
            return (
              <div
                key={task.id}
                className={cn(
                  'group rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex',
                  isSelected ? 'ring-2 ring-blue-400' : ''
                )}
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              >
                {/* Bulk-select checkbox — visible on hover or when anything selected */}
                <label
                  className={cn(
                    'flex items-start pl-2 pt-3.5 cursor-pointer transition-opacity',
                    isSelected || selected.size > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                  )}
                  onClick={e => e.stopPropagation()}
                  aria-label={isSelected ? 'Deselect task' : 'Select task'}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelected(task.id)}
                    className="w-4 h-4 rounded cursor-pointer"
                  />
                </label>

                {/* Color bar — now spans full card height including action bar */}
                <ColorBar colorTag={colorTag} className="self-stretch w-1.5 flex-shrink-0" />

                <div className="flex-1 min-w-0 flex flex-col">
                  {/* Main content — click to open */}
                  <button
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className="w-full text-left px-4 pt-3 pb-2"
                  >
                    {/* Row 1: title + status + priority */}
                    <div className="flex items-start gap-2">
                      <span className="flex-1 text-sm font-semibold min-w-0 leading-snug" style={{ color: 'var(--text-primary)' }}>{task.title}</span>
                      <div className="flex items-center gap-1.5 flex-shrink-0 mt-0.5">
                        <RefBadge refId={task.refId} />
                        <StatusBadge status={task.status} />
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded-full" style={{ color: PRIORITY_COLOR[task.priority], backgroundColor: `${PRIORITY_COLOR[task.priority]}18` }}>
                          {PRIORITY_LABEL[task.priority]}
                        </span>
                      </div>
                    </div>

                    {/* Row 2: project path + due date */}
                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                      {project && (
                        <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          <ColorDot colorTag={colorTag} />
                          {project.name}{task.subProject && ` → ${task.subProject.name}`}
                        </span>
                      )}
                      {task.dueDate && (
                        <span className={cn('flex items-center gap-1 text-xs font-medium', overdue ? 'text-red-500' : '')} style={!overdue ? { color: 'var(--text-muted)' } : undefined}>
                          <Calendar className="w-3 h-3" />
                          {overdue ? 'Overdue · ' : ''}{formatDate(task.dueDate)}
                        </span>
                      )}
                      {isMonitoring && task.monitoringNextCheck && (
                        <span className="flex items-center gap-1 text-xs" style={{ color: '#f59e0b' }}>
                          <Bell className="w-3 h-3" />
                          Check {formatDate(task.monitoringNextCheck)}
                        </span>
                      )}
                      <span className="text-xs ml-auto" style={{ color: 'var(--text-muted)' }}>
                        Updated {formatDate(task.updatedAt)}
                      </span>
                    </div>

                    {/* Row 3: description excerpt */}
                    {task.description && !latestUpdate && (
                      <p className="flex items-start gap-1 text-xs mt-2 line-clamp-1" style={{ color: 'var(--text-muted)' }}>
                        <AlignLeft className="w-3 h-3 mt-0.5 flex-shrink-0" />
                        {task.description.slice(0, 120)}
                      </p>
                    )}

                    {/* Row 3 alt: latest update */}
                    {latestUpdate && (
                      <p className="flex items-start gap-1 text-xs mt-2 line-clamp-2 italic" style={{ color: 'var(--text-muted)' }}>
                        <MessageSquare className="w-3 h-3 mt-0.5 flex-shrink-0 not-italic" />
                        {latestUpdate.body.slice(0, 160)}
                      </p>
                    )}
                  </button>

                  {/* Quick actions — always visible */}
                  <div className="flex items-center gap-1 px-3 py-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
                    <button
                      onClick={() => navigate(`/tasks/${task.id}`)}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Eye className="w-3 h-3" /> View
                    </button>
                    {!isDone && (
                      <button
                        onClick={() => statusMutation.mutate({ id: task.id, status: 'done', currentStatus: task.status, updatedAt: task.updatedAt })}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-green-50 dark:hover:bg-green-950"
                        style={{ color: '#16a34a' }}
                      >
                        <CheckCheck className="w-3 h-3" /> Done
                      </button>
                    )}
                    {!isInProgress && !isDone && (
                      <button
                        onClick={() => statusMutation.mutate({ id: task.id, status: 'in_progress', updatedAt: task.updatedAt })}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                        style={{ color: '#2563eb' }}
                      >
                        <Play className="w-3 h-3" /> Start
                      </button>
                    )}
                    {isInProgress && (
                      <button
                        onClick={() => statusMutation.mutate({ id: task.id, status: 'monitoring', updatedAt: task.updatedAt })}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-amber-50 dark:hover:bg-amber-950"
                        style={{ color: '#d97706' }}
                      >
                        <Bell className="w-3 h-3" /> Monitor
                      </button>
                    )}
                    {isDone && (
                      <button
                        onClick={() => statusMutation.mutate({ id: task.id, status: 'open', updatedAt: task.updatedAt })}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
      )}

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={bulkSoftDelete}
        title="Delete selected tasks"
        description={`Move ${selected.size} task${selected.size === 1 ? '' : 's'} to Recently Deleted? You can restore them within 30 days.`}
        confirmLabel="Delete"
        destructive
        loading={bulkBusy}
      />
    </div>
  )
}
