import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { tasksApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { StatusBadge } from '@/components/StatusBadge'
import { PriorityBadge } from '@/components/PriorityDot'
import { ColorDot } from '@/components/ColorDot'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { TaskUpdateThread } from './TaskUpdateThread'
import { TaskUpdateForm } from './TaskUpdateForm'
import { TaskLinkPanel, ChainTimeline } from '@/components/TaskLinkPanel'
import { formatDate, formatRelative, cn } from '@/lib/utils'
import { toast } from 'sonner'
import { MessageSquare, Calendar, ChevronDown, Trash2 } from 'lucide-react'
import { RefBadge } from '@/components/RefBadge'
import { BackButton } from '@/components/BackButton'
import { useState } from 'react'
import { VALID_TRANSITIONS } from 'shared'
import type { TaskStatus } from 'shared'
import { usePageTitle } from '@/hooks/usePageTitle'

const TRANSITION_LABELS: Record<string, string> = {
  open: 'Open', in_progress: 'In Progress', done: 'Done',
  closed: 'Close', monitoring: 'Monitor', linked_out: 'Linked Out',
}

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [transitionOpen, setTransitionOpen] = useState(false)
  const [pendingTransition, setPendingTransition] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [closeReason, setCloseReason] = useState('')
  const [monitoringInterval, setMonitoringInterval] = useState(7)
  const [monitoringNextCheck, setMonitoringNextCheck] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: keys.tasks.detail(id!),
    queryFn: () => tasksApi.get(id!),
    enabled: !!id,
  })
  usePageTitle(data?.data?.title ?? 'Task')

  const deleteMutation = useMutation({
    mutationFn: () => tasksApi.softDelete(id!),
    onSuccess: () => {
      invalidateTaskRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      const title = data?.data?.title ?? 'Task'
      toast.success(`"${title}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => tasksApi.restoreDeleted(id!)
            .then(() => {
              toast.success(`Restored "${title}"`)
              invalidateTaskRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
              navigate(`/tasks/${id}`)
            })
            .catch(() => toast.error('Failed to undo delete')),
        },
      })
      navigate('/tasks')
    },
    onError: () => toast.error('Failed to delete task'),
  })

  const transitionMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => tasksApi.transition(id!, body),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: keys.tasks.detail(id!) })
      const previous = qc.getQueryData(keys.tasks.detail(id!))
      qc.setQueryData(keys.tasks.detail(id!), (old: any) =>
        old ? { ...old, data: { ...old.data, status: body.status } } : old
      )
      return { previous }
    },
    onSuccess: () => {
      toast.success('Status updated')
      setPendingTransition(null)
      setTransitionOpen(false)
    },
    onError: (e: Error, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(keys.tasks.detail(id!), context.previous)
      toast.error(e.message)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.detail(id!) })
      // Cross-entity refresh — projects taskStats + dashboard counts.
      invalidateTaskRelatedCaches(qc)
    },
  })

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={MessageSquare} title="Task not found" />

  const task = data.data
  const project = task.mainProject ?? task.subProject?.mainProject
  const colorTag = project?.colorTag ?? 'zinc'
  const validNext = VALID_TRANSITIONS[task.status as TaskStatus] ?? []

  const handleTransition = (status: string) => {
    if (status === 'closed') {
      setPendingTransition('closed')
      return
    }
    if (status === 'monitoring') {
      setPendingTransition('monitoring')
      return
    }
    if (status === 'linked_out') {
      const hasBlocksLink = (task.linksFrom ?? []).some(l => l.linkType === 'blocks')
      if (!hasBlocksLink) {
        toast.error('Add a "Blocks" link to another task first before moving to Linked Out.')
        return
      }
    }
    transitionMutation.mutate({ status })
  }

  const submitTransition = () => {
    if (pendingTransition === 'closed') {
      if (!closeReason.trim()) { toast.error('Close reason is required'); return }
      transitionMutation.mutate({ status: 'closed', closeReason })
    } else if (pendingTransition === 'monitoring') {
      if (!monitoringNextCheck) { toast.error('Next check date required'); return }
      transitionMutation.mutate({ status: 'monitoring', monitoringIntervalDays: monitoringInterval, monitoringNextCheck })
    }
  }

  return (
    <div className="space-y-6">
      <BackButton />
      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
          {project && (
            <>
              <ColorDot colorTag={colorTag} />
              <Link to={task.mainProjectId ? `/projects/${task.mainProjectId}` : `/projects/${task.subProject?.mainProject?.id ?? ''}`} className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
                {project.name}
              </Link>
              {task.subProject && (
                <>
                  <span>→</span>
                  <Link to={`/projects/${task.subProject.mainProject?.id ?? ''}/sub/${task.subProjectId}`} className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
                    {task.subProject.name}
                  </Link>
                </>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{task.title}</h1>
          <RefBadge refId={task.refId} size="sm" copyable />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Status with transition dropdown */}
          <div className="relative">
            <button
              onClick={() => setTransitionOpen(o => !o)}
              className="flex items-center gap-1"
              disabled={validNext.length === 0}
            >
              <StatusBadge status={task.status} />
              {validNext.length > 0 && <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />}
            </button>
            {transitionOpen && validNext.length > 0 && (
              <div className="absolute top-full left-0 mt-1 rounded-lg shadow-lg border z-10 min-w-[160px] py-1" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                {validNext.map((s) => (
                  <button
                    key={s}
                    onClick={() => { setTransitionOpen(false); handleTransition(s) }}
                    className="flex items-center gap-2 w-full px-3 py-2 text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <StatusBadge status={s} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <PriorityBadge priority={task.priority} />

          {task.dueDate && (
            <span className="flex items-center gap-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              <Calendar className="w-3.5 h-3.5" />
              {formatDate(task.dueDate)}
            </span>
          )}

          {task.monitoringNextCheck && task.status === 'monitoring' && (
            <span className="text-xs px-2 py-0.5 rounded" style={{ backgroundColor: '#fffbeb', color: '#92400e' }}>
              Next check: {formatDate(task.monitoringNextCheck)}
            </span>
          )}

          {/* Delete button */}
          <button
            onClick={() => setConfirmDelete(true)}
            className="ml-auto flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors text-red-500 hover:bg-red-50 dark:hover:bg-red-950"
          >
            <Trash2 className="w-3 h-3" />
            Delete
          </button>
        </div>
      </div>

      {/* Delete confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Delete task?</h3>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              This will move "<strong>{task.title}</strong>" to Recently Deleted. You can recover it within 30 days.
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDelete(false)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
              <button onClick={() => { deleteMutation.mutate(); setConfirmDelete(false) }} disabled={deleteMutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg text-white" style={{ backgroundColor: '#ef4444' }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Transition dialogs */}
      {pendingTransition === 'closed' && (
        <div className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Close reason</p>
          <textarea
            value={closeReason}
            onChange={e => setCloseReason(e.target.value)}
            rows={2}
            className="w-full text-sm rounded border px-3 py-2 outline-none resize-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            placeholder="Why is this being closed?"
          />
          <div className="flex gap-2">
            <button onClick={() => setPendingTransition(null)} className="px-3 py-1.5 text-sm rounded" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
            <button onClick={submitTransition} disabled={transitionMutation.isPending} className="px-3 py-1.5 text-sm font-medium rounded text-white" style={{ backgroundColor: '#ef4444' }}>Close task</button>
          </div>
        </div>
      )}
      {pendingTransition === 'monitoring' && (
        <div className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Set monitoring schedule</p>
          <div className="flex gap-3">
            <div>
              <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>Interval (days)</label>
              <input type="number" value={monitoringInterval} onChange={e => setMonitoringInterval(+e.target.value)} min={1} max={365} className="mt-1 w-20 text-sm rounded border px-2 py-1.5 outline-none" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
            </div>
            <div>
              <label className="text-xs" style={{ color: 'var(--text-secondary)' }}>First check date</label>
              <input type="date" value={monitoringNextCheck} onChange={e => setMonitoringNextCheck(e.target.value)} className="mt-1 text-sm rounded border px-2 py-1.5 outline-none" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setPendingTransition(null)} className="px-3 py-1.5 text-sm rounded" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
            <button onClick={submitTransition} disabled={transitionMutation.isPending} className="px-3 py-1.5 text-sm font-medium rounded" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>Set monitoring</button>
          </div>
        </div>
      )}

      {/* Description */}
      {task.description && (
        <div className="rounded-lg border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <p className="text-sm" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{task.description}</p>
        </div>
      )}

      {/* Task Chain Timeline — shown when continues_in links exist */}
      {((task.linksFrom ?? []).some((l: any) => l.linkType === 'continues_in') ||
        (task.linksTo ?? []).some((l: any) => l.linkType === 'continues_in')) && (
        <div className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <div className="flex items-center gap-2 px-4 py-3 border-b" style={{ borderColor: 'var(--border-default)' }}>
            <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Task Chain</span>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>— continuation timeline</span>
          </div>
          <div className="px-4 py-4">
            <ChainTimeline taskId={id!} currentProjectName={project?.name} />
          </div>
        </div>
      )}

      {/* Updates + Links */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <TaskUpdateThread taskId={id!} />
          <TaskUpdateForm taskId={id!} />
        </div>
        <div>
          <TaskLinkPanel
            taskId={id!}
            taskStatus={task.status}
            linksFrom={task.linksFrom ?? []}
            linksTo={task.linksTo ?? []}
            currentProjectName={project?.name}
          />
        </div>
      </div>
    </div>
  )
}
