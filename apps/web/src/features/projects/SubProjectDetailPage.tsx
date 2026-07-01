import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { subProjectsApi, meetingsApi, tasksApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { StatusBadge } from '@/components/StatusBadge'
import { ProjectStatusPicker } from '@/components/ProjectStatusPicker'
import { toast } from 'sonner'
import { PriorityDot } from '@/components/PriorityDot'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { Dialog } from '@/components/Dialog'
import { ProjectClientList } from '@/components/ProjectClientList'
import { MeetingCreateEditDialog } from '../meetings/MeetingCreateEditDialog'
import { formatDate, cn } from '@/lib/utils'
import { FolderOpen, Plus, CheckCheck, Play, Clock, ExternalLink, MessageSquare, GripVertical } from 'lucide-react'
import { DndContext, PointerSensor, useSensor, useSensors, closestCenter, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { BackButton } from '@/components/BackButton'
import { RefBadge } from '@/components/RefBadge'
import { useState } from 'react'
import { usePageTitle } from '@/hooks/usePageTitle'

type Tab = 'overview' | 'tasks' | 'reports' | 'meetings'

export function SubProjectDetailPage() {
  const { id, subId } = useParams<{ id: string; subId: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('overview')
  const [newMeetingOpen, setNewMeetingOpen] = useState(false)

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
    // Same cross-entity invalidation as the other task mutations
    // (TaskListPage / TaskDetailPage / MainProjectDetailPage). Without this
    // the projects list's server-derived taskStats stays stale after a
    // status change made from inside a sub-project — the cached entry isn't
    // marked stale, so the 30s staleTime keeps refetchOnMount silent and
    // Projects shows the old done/total counts even after a hard reload.
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.subProjects.detail(subId!) })
      invalidateTaskRelatedCaches(qc)
    },
  })

  const { data, isLoading } = useQuery({
    queryKey: keys.subProjects.detail(subId!),
    queryFn: () => subProjectsApi.get(subId!),
    enabled: !!subId,
  })

  // Reorder mutation — driven by drag-end events on the Tasks tab. Optimistic
  // patch of the cached sub-project detail; the API rewrites orderIndex
  // server-side based on the single dropped (id, newIndex) pair, so we don't
  // need to send a batch.
  const reorderMutation = useMutation({
    mutationFn: ({ id, newIndex }: { id: string; newIndex: number }) =>
      tasksApi.reorder(id, newIndex),
    onMutate: async ({ id, newIndex }) => {
      await qc.cancelQueries({ queryKey: keys.subProjects.detail(subId!) })
      const previous = qc.getQueryData(keys.subProjects.detail(subId!))
      qc.setQueryData(keys.subProjects.detail(subId!), (old: any) => {
        if (!old?.data?.tasks) return old
        const oldIdx = old.data.tasks.findIndex((t: any) => t.id === id)
        if (oldIdx < 0) return old
        return { ...old, data: { ...old.data, tasks: arrayMove(old.data.tasks, oldIdx, newIndex) } }
      })
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.subProjects.detail(subId!), ctx.previous)
      toast.error('Failed to reorder')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.subProjects.detail(subId!) }),
  })

  // distance:4 prevents the click-to-navigate on the card body from accidentally
  // starting a drag — only a meaningful pointer movement counts.
  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onTaskDragEnd(e: DragEndEvent) {
    const { active, over } = e
    if (!over || active.id === over.id) return
    const tasks = (data as any)?.data?.tasks ?? []
    const oldIndex = tasks.findIndex((t: any) => t.id === active.id)
    const newIndex = tasks.findIndex((t: any) => t.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    reorderMutation.mutate({ id: String(active.id), newIndex })
  }

  const projectStatusMutation = useMutation({
    mutationFn: async (next: { status: string; holdReason: string | null }) => {
      const sp = (data as any)?.data
      if (!sp) throw new Error('Sub-project not loaded')
      return subProjectsApi.update(subId!, {
        status: next.status,
        holdReason: next.holdReason,
        updatedAt: sp.updatedAt,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.subProjects.detail(subId!) })
      invalidateTaskRelatedCaches(qc)
      toast.success('Status updated')
    },
    onError: (e: Error) => toast.error(e.message ?? 'Failed to update status'),
  })

  const { data: meetingsData } = useQuery({
    queryKey: keys.meetings.list({ subProjectId: subId }),
    queryFn: () => meetingsApi.list({ subProjectId: subId }),
    enabled: !!subId,
  })

  usePageTitle(data?.data?.name ?? 'Sub-project')

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={FolderOpen} title="Sub-project not found" />

  const s = data.data
  const meetings = meetingsData?.data ?? []

  const TABS: { value: Tab; label: string }[] = [
    { value: 'overview', label: 'Overview' },
    { value: 'tasks', label: `Tasks (${s.tasks?.length ?? 0})` },
    { value: 'reports', label: `Reports (${s.reports?.length ?? 0})` },
    { value: 'meetings', label: `Meetings (${meetings.length})` },
  ]

  return (
    <div className="space-y-6">
      <BackButton />
      {/* Header */}
      <div className="space-y-1">
        <div className="text-sm" style={{ color: 'var(--text-muted)' }}>
          <Link to={`/projects/${id}`} className="hover:underline" style={{ color: 'var(--text-secondary)' }}>
            {s.mainProject?.name ?? 'Project'}
          </Link>
          <span className="mx-1">→</span>
        </div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{s.name}</h1>
          <ProjectStatusPicker
            status={s.status}
            holdReason={(s as any).holdReason ?? null}
            disabled={projectStatusMutation.isPending || !!(s as any).archivedAt}
            onSave={(next) => projectStatusMutation.mutateAsync(next)}
          />
        </div>
        {s.status === 'on_hold' && (s as any).holdReason && (
          <div className="rounded-md border px-3 py-2 text-xs" style={{ backgroundColor: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}>
            <span className="font-medium">On hold:</span> {(s as any).holdReason}
          </div>
        )}
        {s.description && <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{s.description}</p>}
        {(s as any).startDate && (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {formatDate((s as any).startDate)}
            {(s as any).targetDate && ` → ${formatDate((s as any).targetDate)}`}
          </p>
        )}
      </div>

      {/* Tabs */}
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
            </button>
          ))}
        </div>

        <div className="pt-4 space-y-4">
          {tab === 'overview' && (
            <ProjectClientList
              projectType="sub"
              projectId={subId!}
              projectName={s.name}
              linkedClients={(s.clients ?? []).map((c: any) => ({
                id: c.id,
                clientId: c.clientId,
                client: c.client,
                role: c.role,
              }))}
            />
          )}

          {tab === 'tasks' && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  onClick={() => navigate(`/tasks/new?mainProjectId=${id}&subProjectId=${subId}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
                  style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> New Task
                </button>
              </div>
              {!s.tasks?.length ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>No tasks yet</p>
              ) : (
                <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={onTaskDragEnd}>
                  <SortableContext items={s.tasks.map((t: any) => t.id)} strategy={verticalListSortingStrategy}>
                    {s.tasks.map((t: any) => (
                      <SortableTaskRow key={t.id} task={t} navigate={navigate} statusMutation={statusMutation} />
                    ))}
                  </SortableContext>
                </DndContext>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  onClick={() => navigate(`/reports/new?mainProjectId=${id}&subProjectId=${subId}`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
                  style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> New Report
                </button>
              </div>
              {!s.reports?.length ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>No reports yet</p>
              ) : s.reports.map((r: any) => (
                <button
                  key={r.id}
                  onClick={() => navigate(`/reports/${r.id}`)}
                  className="w-full text-left rounded-lg border px-4 py-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{r.title}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{formatDate(r.createdAt)}</p>
                </button>
              ))}
            </div>
          )}

          {tab === 'meetings' && (
            <div className="space-y-2">
              <div className="flex justify-end">
                <button
                  onClick={() => setNewMeetingOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
                  style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> New Meeting
                </button>
              </div>
              {!meetings.length ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-muted)' }}>No meetings yet</p>
              ) : meetings.map((m) => (
                <button
                  key={m.id}
                  onClick={() => navigate(`/meetings/${m.id}`)}
                  className="w-full text-left rounded-lg border px-4 py-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                >
                  <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{m.title}</p>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* New Meeting Dialog */}
      <Dialog open={newMeetingOpen} onClose={() => setNewMeetingOpen(false)} title="New Meeting" size="lg">
        <MeetingCreateEditDialog
          initialMainProjectId={id}
          initialSubProjectId={subId}
          onSuccess={(m) => { setNewMeetingOpen(false); qc.invalidateQueries({ queryKey: keys.meetings.all }); navigate(`/meetings/${m.id}`) }}
          onCancel={() => setNewMeetingOpen(false)}
        />
      </Dialog>
    </div>
  )
}

// ── Sortable task row ────────────────────────────────────────────────────────
// Pulled out into its own component so `useSortable` can have a stable element
// reference per task id. The grip handle (left edge, hover-revealed) is the
// only thing that owns the drag listeners — clicking the card body still
// navigates because PointerSensor's distance:4 threshold filters out
// non-drag clicks even when listeners are attached to a parent.

interface SortableTaskRowProps {
  task: any
  navigate: (to: string) => void
  statusMutation: { mutate: (vars: any) => void }
}

function SortableTaskRow({ task: t, navigate, statusMutation }: SortableTaskRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
    opacity: isDragging ? 0.6 : 1,
  }
  const isDone = ['done', 'closed', 'linked_out'].includes(t.status)
  const isInProgress = t.status === 'in_progress'
  const isOverdue = t.dueDate && !isDone && new Date(t.dueDate) < new Date()
  const latestUpdate = t.updates?.[0]

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex"
      // Note: backgroundColor + borderColor stay inline so the dnd-kit transform
      // style above can coexist with our theme variables.
    >
      <div style={{ backgroundColor: 'transparent' }} />
      <button
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder"
        className="flex items-center px-1 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        onClick={(e) => e.preventDefault()}
        title="Drag to reorder"
      >
        <GripVertical className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
      </button>
      <div className={`self-stretch w-1.5 flex-shrink-0 ${{ urgent: 'bg-red-500', high: 'bg-orange-500', medium: 'bg-blue-400', low: 'bg-zinc-400' }[t.priority as string] ?? 'bg-zinc-400'}`} />
      <div className="flex-1 min-w-0 flex flex-col" style={{ backgroundColor: 'var(--bg-surface)' }}>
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
                <span className="text-xs" style={{ color: isOverdue ? '#ef4444' : 'var(--text-muted)' }}>
                  {isOverdue ? '⚠ ' : ''}{formatDate(t.dueDate)}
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
}
