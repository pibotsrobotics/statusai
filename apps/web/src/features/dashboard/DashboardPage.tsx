import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { dashboardApi, tasksApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { formatRelative, formatDate, activitySentence, cn } from '@/lib/utils'
import { ColorDot, ColorBar } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { RefBadge } from '@/components/RefBadge'
import { SkeletonList } from '@/components/skeletons'
import {
  AlertCircle, Clock, TrendingUp, FolderOpen, CheckCheck,
  ChevronDown, CheckSquare, Layers, Eye, Play, Bell,
  ExternalLink, ArrowRight, BarChart3, Users, Calendar,
  MessageSquare, FileText, NotebookPen,
} from 'lucide-react'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConnectionStatusBanner } from '@/components/ConnectionStatus'

const PRIORITY_COLOR: Record<string, string> = {
  urgent: '#ef4444', high: '#f97316', medium: '#3b82f6', low: '#9ca3af',
}
const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low',
}
const PRIORITY_BAR: Record<string, string> = {
  urgent: 'bg-red-500', high: 'bg-orange-500', medium: 'bg-blue-400', low: 'bg-zinc-400',
}

// ── Entity type tag ────────────────────────────────────────────────────────────
function EntityTag({ type }: { type: 'task' | 'report' | 'meeting' }) {
  const config = {
    task:    { label: 'Task',    bg: '#eff6ff', color: '#1d4ed8', Icon: CheckSquare },
    report:  { label: 'Report',  bg: '#f0fdf4', color: '#15803d', Icon: FileText },
    meeting: { label: 'Meeting', bg: '#faf5ff', color: '#7c3aed', Icon: NotebookPen },
  }[type]
  return (
    <span
      className="inline-flex items-center gap-0.5 font-medium px-1.5 py-0.5 rounded text-[10px] flex-shrink-0"
      style={{ backgroundColor: config.bg, color: config.color }}
    >
      <config.Icon className="w-2.5 h-2.5" />
      {config.label}
    </span>
  )
}

// ── Stat card ──────────────────────────────────────────────────────────────────
function StatCard({
  label, value, variant, icon: Icon, to,
}: {
  label: string; value: number; variant?: 'amber' | 'red' | 'blue'
  icon: React.ElementType; to?: string
}) {
  const navigate = useNavigate()
  const color = variant === 'red' && value > 0 ? '#ef4444'
    : variant === 'amber' && value > 0 ? '#f59e0b'
    : variant === 'blue' ? '#3b82f6'
    : 'var(--text-primary)'
  const bg = variant === 'red' && value > 0 ? '#fef2f2'
    : variant === 'amber' && value > 0 ? '#fffbeb'
    : variant === 'blue' ? '#eff6ff'
    : 'var(--bg-surface-hover)'

  return (
    <button
      onClick={() => to && navigate(to)}
      className={cn('rounded-lg p-4 border text-left transition-all', to ? 'hover:shadow-sm cursor-pointer' : 'cursor-default')}
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>{label}</p>
        <div className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0" style={{ backgroundColor: bg }}>
          <Icon className="w-3.5 h-3.5" style={{ color }} />
        </div>
      </div>
      <p className="text-2xl font-semibold tabular-nums" style={{ color }}>{value}</p>
      {to && (
        <p className="text-xs mt-1 flex items-center gap-0.5" style={{ color: 'var(--text-muted)' }}>
          View all <ArrowRight className="w-3 h-3" />
        </p>
      )}
    </button>
  )
}

// ── Focus section wrapper ──────────────────────────────────────────────────────
function FocusSection({ title, icon, open, onToggle, count, accentColor, children }: {
  title: string; icon: React.ReactNode; open: boolean; onToggle: () => void
  count: number; accentColor?: string; children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium border-b transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/30"
        style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
      >
        <span style={{ color: accentColor ?? 'var(--text-muted)' }}>{icon}</span>
        <span className="flex-1 text-left">{title}</span>
        {count > 0 && (
          <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ backgroundColor: accentColor ? `${accentColor}20` : 'var(--bg-surface-hover)', color: accentColor ?? 'var(--text-secondary)' }}>
            {count}
          </span>
        )}
        <ChevronDown className={cn('w-4 h-4 transition-transform', open ? '' : '-rotate-90')} style={{ color: 'var(--text-muted)' }} />
      </button>
      {open && children}
    </div>
  )
}

// ── Main page ──────────────────────────────────────────────────────────────────
export function DashboardPage() {
  usePageTitle('Dashboard')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [focusSections, setFocusSections] = useState({ followUps: true, monitoring: true, inProgress: true })

  const { data: dash, isLoading } = useQuery({
    queryKey: keys.dashboard,
    queryFn: () => dashboardApi.get(),
  })

  const { data: focusData, isLoading: focusLoading } = useQuery({
    queryKey: keys.tasks.focus,
    queryFn: () => tasksApi.focus(),
  })

  const allClearMutation = useMutation({
    mutationFn: ({ taskId }: { taskId: string }) =>
      tasksApi.monitoringCheck(taskId, { action: 'nothing_to_report', note: 'Checked — nothing to report.' }),
    onMutate: async ({ taskId }) => {
      await qc.cancelQueries({ queryKey: keys.tasks.focus })
      const previous = qc.getQueryData(keys.tasks.focus)
      qc.setQueryData(keys.tasks.focus, (old: any) =>
        old ? { ...old, data: { ...old.data, monitoringDue: old.data.monitoringDue.filter((t: any) => t.id !== taskId) } } : old
      )
      return { previous }
    },
    onSuccess: () => toast.success('Monitoring check recorded'),
    onError: (_e, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(keys.tasks.focus, context.previous)
      toast.error('Failed to record check')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.tasks.focus }),
  })

  const needsActionMutation = useMutation({
    mutationFn: ({ taskId }: { taskId: string }) =>
      tasksApi.transition(taskId, { status: 'in_progress' }),
    onSuccess: (_, { taskId }) => {
      qc.invalidateQueries({ queryKey: keys.tasks.focus })
      navigate(`/tasks/${taskId}`)
    },
  })

  const doneMutation = useMutation({
    mutationFn: async ({ id, currentStatus }: { id: string; currentStatus?: string }) => {
      if (currentStatus === 'open') {
        await tasksApi.transition(id, { status: 'in_progress' })
      }
      return tasksApi.transition(id, { status: 'done' })
    },
    onSuccess: () => {
      toast.success('Task marked done')
      // Also refresh projects (taskStats) so the Projects tab is current.
      invalidateTaskRelatedCaches(qc)
    },
  })

  const startMutation = useMutation({
    mutationFn: ({ id }: { id: string }) =>
      tasksApi.transition(id, { status: 'in_progress' }),
    onSuccess: () => {
      toast.success('Task started')
      invalidateTaskRelatedCaches(qc)
    },
  })

  const monitorMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => {
      const next = new Date(); next.setDate(next.getDate() + 7)
      return tasksApi.transition(id, { status: 'monitoring', monitoringIntervalDays: 7, monitoringNextCheck: next.toISOString().slice(0, 10) })
    },
    onSuccess: () => {
      toast.success('Task set to monitoring')
      invalidateTaskRelatedCaches(qc)
    },
  })

  if (isLoading || focusLoading) {
    return (
      <div className="space-y-6 pb-20 md:pb-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="h-24 rounded-lg animate-pulse" style={{ backgroundColor: 'var(--bg-surface)' }} />)}
        </div>
        <SkeletonList count={4} />
      </div>
    )
  }

  const d = dash?.data
  const focus = focusData?.data
  const toggleSection = (k: keyof typeof focusSections) =>
    setFocusSections(s => ({ ...s, [k]: !s[k] }))

  return (
    <div className="flex flex-col gap-6 pb-20 md:pb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Dashboard</h1>
      </div>

      {/* Connection / sync status — only visible when degraded or queue draining.
          When live + no queue, this renders nothing (TopBar pill is enough). */}
      <ConnectionStatusBanner />

      {/* ── Quick Actions — mobile only, pinned at top ── */}
      <div className="md:hidden">
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'New Task', icon: CheckSquare, to: '/tasks/new' },
            { label: 'New Project', icon: FolderOpen, to: '/projects/new' },
            { label: 'New Client', icon: Users, to: '/clients/new' },
            { label: 'New Report', icon: BarChart3, to: '/reports/new' },
          ].map(({ label, icon: Icon, to }) => (
            <button
              key={to}
              onClick={() => navigate(to)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              <Icon className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Welcome banner — when fresh workspace (no projects, no tasks) ── */}
      {d && d.stats.activeMainProjects === 0 && d.stats.inProgressTasks === 0
        && d.stats.followUpsDue === 0 && d.stats.overdueTasks === 0
        && (d.mainProjects?.length ?? 0) === 0 && (
        <div className="rounded-lg border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <h2 className="text-base font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Welcome to Machine</h2>
          <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
            Start by creating a project — tasks, meetings, and reports all live inside one. You can add clients afterwards.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => navigate('/projects/new')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
            >
              <FolderOpen className="w-4 h-4" /> Create your first project
            </button>
            <button
              onClick={() => navigate('/clients/new')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md border"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
            >
              <Users className="w-4 h-4" /> Add a client
            </button>
          </div>
        </div>
      )}

      {/* ── Stat cards ── */}
      {d && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Active projects" value={d.stats.activeMainProjects} icon={FolderOpen} variant="blue" to="/projects" />
          <StatCard label="In progress" value={d.stats.inProgressTasks} icon={TrendingUp} to="/tasks?status=in_progress" />
          <StatCard label="Follow-ups due" value={d.stats.followUpsDue} icon={Clock} variant="amber" />
          <StatCard label="Overdue tasks" value={d.stats.overdueTasks} icon={AlertCircle} variant="red" to="/tasks?due=overdue" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── My Focus — 2 cols ── */}
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>My Focus</h2>

          {/* Follow-ups */}
          <FocusSection
            title="Follow-ups Due"
            icon={<Clock className="w-4 h-4" />}
            open={focusSections.followUps}
            onToggle={() => toggleSection('followUps')}
            count={focus?.followUps.length ?? 0}
            accentColor="#f59e0b"
          >
            {focus?.followUps.length === 0 ? (
              <p className="text-sm py-4 px-4" style={{ color: 'var(--text-muted)' }}>No follow-ups due — all clear.</p>
            ) : focus?.followUps.map((fu) => {
              const task = fu.task as any
              const project = task?.mainProject ?? task?.subProject?.mainProject
              const overdue = fu.followUpDate && new Date(fu.followUpDate) < new Date()
              return (
                <div key={fu.id} className="border-b last:border-0 flex overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
                  <div className={`self-stretch w-1 flex-shrink-0 ${PRIORITY_BAR[task?.priority] ?? 'bg-zinc-400'}`} />
                  <div className="flex-1 min-w-0 px-4 pt-3 pb-2">
                    {/* Row 1: title + badges */}
                    <div className="flex items-start gap-2">
                      <p className="text-sm font-semibold flex-1 min-w-0 leading-snug" style={{ color: 'var(--text-primary)' }}>{task?.title}</p>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <EntityTag type="task" />
                        <RefBadge refId={task?.refId} />
                        {task?.status && <StatusBadge status={task.status} />}
                        {task?.priority && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                            style={{ color: PRIORITY_COLOR[task.priority], backgroundColor: `${PRIORITY_COLOR[task.priority]}18` }}>
                            {PRIORITY_LABEL[task.priority]}
                          </span>
                        )}
                      </div>
                    </div>
                    {/* Row 2: project + follow-up date */}
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {project && (
                        <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          <ColorDot colorTag={project.colorTag} />
                          {project.name}{task?.subProject ? ` → ${task.subProject.name}` : ''}
                        </span>
                      )}
                      <span className={cn('flex items-center gap-1 text-xs font-medium', overdue ? 'text-amber-500' : '')} style={!overdue ? { color: '#f59e0b' } : undefined}>
                        <Calendar className="w-3 h-3" /> Follow-up: {formatDate(fu.followUpDate)}
                      </span>
                    </div>
                    {/* Row 3: update body */}
                    {fu.body && (
                      <p className="text-xs mt-1.5 line-clamp-2 flex items-start gap-1 italic" style={{ color: 'var(--text-muted)' }}>
                        <MessageSquare className="w-3 h-3 flex-shrink-0 mt-0.5 not-italic" />
                        {fu.body.slice(0, 160)}
                      </p>
                    )}
                    {/* Actions */}
                    <div className="flex items-center gap-1 mt-2">
                      <button onClick={() => navigate(`/tasks/${fu.taskId}`)}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        style={{ color: 'var(--text-muted)' }}>
                        <Eye className="w-3 h-3" /> Open task
                      </button>
                      <button onClick={() => task && doneMutation.mutate({ id: task.id, currentStatus: task.status })}
                        disabled={doneMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-green-50 dark:hover:bg-green-950 disabled:opacity-50"
                        style={{ color: '#16a34a' }}>
                        <CheckCheck className="w-3 h-3" /> Mark done
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </FocusSection>

          {/* Monitoring */}
          <FocusSection
            title="Monitoring Checks Due"
            icon={<Bell className="w-4 h-4" />}
            open={focusSections.monitoring}
            onToggle={() => toggleSection('monitoring')}
            count={focus?.monitoringDue.length ?? 0}
            accentColor="#8b5cf6"
          >
            {focus?.monitoringDue.length === 0 ? (
              <p className="text-sm py-4 px-4" style={{ color: 'var(--text-muted)' }}>No monitoring checks due.</p>
            ) : focus?.monitoringDue.map((t) => {
              const project = (t as any).mainProject ?? (t as any).subProject?.mainProject
              const latestUpdate = (t as any).updates?.[0]
              return (
                <div key={t.id} className="border-b last:border-0 flex overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
                  <div className={`self-stretch w-1 flex-shrink-0 ${PRIORITY_BAR[t.priority] ?? 'bg-zinc-400'}`} />
                  <div className="flex-1 min-w-0 px-4 pt-3 pb-2">
                    {/* Row 1: title + badges */}
                    <div className="flex items-start gap-2">
                      <p className="text-sm font-semibold flex-1 min-w-0 leading-snug" style={{ color: 'var(--text-primary)' }}>{t.title}</p>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <EntityTag type="task" />
                        <RefBadge refId={(t as any).refId} />
                        <StatusBadge status={t.status} />
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                          style={{ color: PRIORITY_COLOR[t.priority], backgroundColor: `${PRIORITY_COLOR[t.priority]}18` }}>
                          {PRIORITY_LABEL[t.priority]}
                        </span>
                      </div>
                    </div>
                    {/* Row 2: project + interval */}
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {project && (
                        <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                          <ColorDot colorTag={project.colorTag} />
                          {project.name}{(t as any).subProject ? ` → ${(t as any).subProject.name}` : ''}
                        </span>
                      )}
                      <span className="flex items-center gap-1 text-xs font-medium" style={{ color: '#8b5cf6' }}>
                        <Bell className="w-3 h-3" /> Every {t.monitoringIntervalDays}d · Next: {formatDate(t.monitoringNextCheck)}
                      </span>
                    </div>
                    {/* Latest update snippet */}
                    {latestUpdate && (
                      <p className="text-xs mt-1.5 line-clamp-1 flex items-center gap-1 italic" style={{ color: 'var(--text-muted)' }}>
                        <MessageSquare className="w-3 h-3 flex-shrink-0 not-italic" />
                        {latestUpdate.body.slice(0, 120)}
                      </p>
                    )}
                    {/* Actions */}
                    <div className="flex items-center gap-1 mt-2">
                      <button onClick={() => navigate(`/tasks/${t.id}`)}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        style={{ color: 'var(--text-muted)' }}>
                        <Eye className="w-3 h-3" /> Open
                      </button>
                      <button onClick={() => allClearMutation.mutate({ taskId: t.id })} disabled={allClearMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                        style={{ color: 'var(--text-secondary)' }}>
                        <CheckCheck className="w-3 h-3" /> All clear
                      </button>
                      <button onClick={() => needsActionMutation.mutate({ taskId: t.id })} disabled={needsActionMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-blue-50 dark:hover:bg-blue-950 disabled:opacity-50"
                        style={{ color: '#2563eb' }}>
                        <Play className="w-3 h-3" /> Needs action
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </FocusSection>

          {/* In Progress */}
          <FocusSection
            title="In Progress"
            icon={<TrendingUp className="w-4 h-4" />}
            open={focusSections.inProgress}
            onToggle={() => toggleSection('inProgress')}
            count={focus?.inProgress.length ?? 0}
            accentColor="#3b82f6"
          >
            {focus?.inProgress.length === 0 ? (
              <p className="text-sm py-4 px-4" style={{ color: 'var(--text-muted)' }}>No tasks in progress.</p>
            ) : focus?.inProgress.map((t) => {
              const project = (t as any).mainProject ?? (t as any).subProject?.mainProject
              const overdue = t.dueDate && new Date(t.dueDate) < new Date()
              const latestUpdate = (t as any).updates?.[0]
              return (
                <div key={t.id} className="border-b last:border-0 flex overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
                  <div className={`self-stretch w-1 flex-shrink-0 ${PRIORITY_BAR[t.priority] ?? 'bg-zinc-400'}`} />
                  <div className="flex-1 min-w-0 px-4 pt-3 pb-2">
                    {/* Row 1: title + badges */}
                    <div className="flex items-start gap-2">
                      <p className="text-sm font-semibold flex-1 min-w-0 leading-snug" style={{ color: 'var(--text-primary)' }}>{t.title}</p>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <EntityTag type="task" />
                        <RefBadge refId={(t as any).refId} />
                        <StatusBadge status={t.status} />
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full flex-shrink-0"
                          style={{ color: PRIORITY_COLOR[t.priority], backgroundColor: `${PRIORITY_COLOR[t.priority]}18` }}>
                          {PRIORITY_LABEL[t.priority]}
                        </span>
                      </div>
                    </div>
                    {/* Row 2: project path + due date */}
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {project && (
                        <button onClick={() => navigate(`/projects/${project.id}`)}
                          className="flex items-center gap-1 text-xs hover:underline"
                          style={{ color: 'var(--text-muted)' }}>
                          <ColorDot colorTag={project.colorTag} />
                          {project.name}{(t as any).subProject ? ` → ${(t as any).subProject.name}` : ''}
                        </button>
                      )}
                      {t.dueDate && (
                        <span className={cn('flex items-center gap-1 text-xs font-medium', overdue ? 'text-red-500' : '')} style={!overdue ? { color: 'var(--text-muted)' } : undefined}>
                          <Calendar className="w-3 h-3" />{overdue ? 'Overdue · ' : ''}{formatDate(t.dueDate)}
                        </span>
                      )}
                    </div>
                    {/* Latest update */}
                    {latestUpdate && (
                      <p className="text-xs mt-1.5 line-clamp-1 flex items-center gap-1 italic" style={{ color: 'var(--text-muted)' }}>
                        <MessageSquare className="w-3 h-3 flex-shrink-0 not-italic" />
                        {latestUpdate.body.slice(0, 120)}
                      </p>
                    )}
                    {/* Actions */}
                    <div className="flex items-center gap-1 mt-2">
                      <button onClick={() => navigate(`/tasks/${t.id}`)}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        style={{ color: 'var(--text-muted)' }}>
                        <Eye className="w-3 h-3" /> Open
                      </button>
                      <button onClick={() => doneMutation.mutate({ id: t.id, currentStatus: t.status })} disabled={doneMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-green-50 dark:hover:bg-green-950 disabled:opacity-50"
                        style={{ color: '#16a34a' }}>
                        <CheckCheck className="w-3 h-3" /> Done
                      </button>
                      <button onClick={() => monitorMutation.mutate({ id: t.id })} disabled={monitorMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-purple-50 dark:hover:bg-purple-950 disabled:opacity-50"
                        style={{ color: '#8b5cf6' }}>
                        <Bell className="w-3 h-3" /> Monitor
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </FocusSection>
        </div>

        {/* ── Right column ── */}
        <div className="space-y-5">
          {/* Projects */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Projects</h2>
              <button
                onClick={() => navigate('/projects')}
                className="text-xs flex items-center gap-0.5 transition-colors hover:underline"
                style={{ color: 'var(--text-muted)' }}
              >
                All projects <ExternalLink className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2">
              {d?.mainProjects.map(mp => {
                const { total, done, inProgress, open } = mp.taskStats
                const pct = total > 0 ? Math.round((done / total) * 100) : 0
                return (
                  <div
                    key={mp.id}
                    className="rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                  >
                    <ColorBar colorTag={mp.colorTag} className="self-stretch w-1.5 flex-shrink-0" />
                    <div className="flex-1 min-w-0 px-3 pt-2.5 pb-2">
                      <button
                        onClick={() => navigate(`/projects/${mp.id}`)}
                        className="w-full text-left"
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{mp.name}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs flex-wrap" style={{ color: 'var(--text-muted)' }}>
                          {inProgress > 0 && <span className="flex items-center gap-0.5" style={{ color: '#3b82f6' }}><TrendingUp className="w-3 h-3" />{inProgress} active</span>}
                          <span className="flex items-center gap-0.5"><CheckSquare className="w-3 h-3" />{done}/{total} done</span>
                          {open > 0 && <span>{open} open</span>}
                        </div>
                        {total > 0 && (
                          <div className="mt-2">
                            <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
                              <div
                                className="h-full rounded-full transition-all"
                                style={{ width: `${pct}%`, backgroundColor: pct === 100 ? '#10b981' : '#3b82f6' }}
                              />
                            </div>
                            <p className="text-xs mt-0.5 text-right" style={{ color: 'var(--text-muted)' }}>{pct}%</p>
                          </div>
                        )}
                      </button>
                      {/* Quick links */}
                      <div className="flex items-center gap-1 mt-1.5 border-t pt-1.5" style={{ borderColor: 'var(--border-default)' }}>
                        <button
                          onClick={() => navigate(`/projects/${mp.id}?tab=tasks`)}
                          className="flex items-center gap-0.5 px-2 py-0.5 text-xs rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <CheckSquare className="w-3 h-3" /> Tasks
                        </button>
                        <button
                          onClick={() => navigate(`/projects/${mp.id}`)}
                          className="flex items-center gap-0.5 px-2 py-0.5 text-xs rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Layers className="w-3 h-3" /> Detail
                        </button>
                        {mp.clients.length > 0 && (
                          <button
                            onClick={() => navigate(`/clients/${mp.clients[0].id}`)}
                            className="flex items-center gap-0.5 px-2 py-0.5 text-xs rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Users className="w-3 h-3" /> {mp.clients[0].name}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
              {!d?.mainProjects.length && (
                <button
                  onClick={() => navigate('/projects/new')}
                  className="w-full text-sm py-6 rounded-lg border border-dashed text-center transition-colors hover:border-zinc-400"
                  style={{ color: 'var(--text-muted)', borderColor: 'var(--border-default)' }}
                >
                  No active projects — <span className="underline">create one</span>
                </button>
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div>
            <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>Recent Activity</h2>
            <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
              {d?.recentActivity.length === 0 && (
                <p className="text-xs px-4 py-3" style={{ color: 'var(--text-muted)' }}>No recent activity</p>
              )}
              {d?.recentActivity.slice(0, 10).map((log, i) => {
                const navTo = log.entityType === 'Task' ? `/tasks/${log.entityId}`
                  : log.entityType === 'MainProject' ? `/projects/${log.entityId}`
                  : log.entityType === 'Client' ? `/clients/${log.entityId}`
                  : log.entityType === 'Report' ? `/reports/${log.entityId}`
                  : log.entityType === 'Meeting' ? `/meetings/${log.entityId}`
                  : null
                const entityTag = log.entityType === 'Task' ? 'task'
                  : log.entityType === 'Report' ? 'report'
                  : log.entityType === 'Meeting' ? 'meeting'
                  : null
                return (
                  <div
                    key={log.id}
                    className={cn('flex items-start gap-3 px-4 py-2.5', i < (d.recentActivity.slice(0,10).length - 1) ? 'border-b' : '')}
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <div
                      className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0"
                      style={{ backgroundColor: log.action === 'create' ? '#10b981' : log.action === 'delete' ? '#ef4444' : 'var(--text-muted)' }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        {entityTag && <EntityTag type={entityTag as any} />}
                      </div>
                      <p className="text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>{activitySentence(log)}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{formatRelative(log.createdAt)}</p>
                    </div>
                    {navTo && (
                      <button
                        onClick={() => navigate(navTo)}
                        className="flex-shrink-0 p-1 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        style={{ color: 'var(--text-muted)' }}
                        title={`Open ${log.entityType}`}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Quick actions — desktop sidebar only (mobile version is pinned at top) */}
          <div className="hidden md:block">
            <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-primary)' }}>Quick Actions</h2>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'New Task', icon: CheckSquare, to: '/tasks/new' },
                { label: 'New Project', icon: FolderOpen, to: '/projects/new' },
                { label: 'New Client', icon: Users, to: '/clients/new' },
                { label: 'New Report', icon: BarChart3, to: '/reports/new' },
              ].map(({ label, icon: Icon, to }) => (
                <button
                  key={to}
                  onClick={() => navigate(to)}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-medium transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
