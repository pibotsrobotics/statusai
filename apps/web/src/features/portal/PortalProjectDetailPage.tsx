import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useState, useMemo } from 'react'
import { portalApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { PriorityDot } from '@/components/PriorityDot'
import { formatDate, cn } from '@/lib/utils'
import { FolderOpen, CheckSquare, NotebookPen, FileText, Layers, ChevronLeft, Calendar, ChevronDown, ChevronUp } from 'lucide-react'

type Tab = 'tasks' | 'meetings' | 'reports'

export function PortalProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('tasks')
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: keys.portal.project(id!),
    queryFn: () => portalApi.project(id!),
    enabled: !!id,
  })

  const p = data?.data
  const tasks: any[] = p?.tasks ?? []
  const meetings: any[] = p?.meetings ?? []
  const reports: any[] = p?.reports ?? []
  const now = Date.now()

  // Group tasks by sub-project — must be before any conditional returns
  const taskGroups = useMemo(() => {
    const map = new Map<string, { label: string; tasks: any[] }>()
    for (const t of tasks) {
      const key = t.subProjectId ?? '__direct__'
      if (!map.has(key)) map.set(key, { label: t.subProject?.name ?? (p?.name ?? ''), tasks: [] })
      map.get(key)!.tasks.push(t)
    }
    return Array.from(map.entries())
  }, [tasks, p?.name])

  const upcomingMeetings = meetings.filter((m: any) => new Date(m.meetingDate).getTime() >= now)
  const pastMeetings = meetings.filter((m: any) => new Date(m.meetingDate).getTime() < now)

  if (isLoading) return (
    <div className="space-y-4">
      <div className="h-8 w-64 rounded animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
      <div className="h-48 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
    </div>
  )

  if (!p) return (
    <div className="text-center py-20">
      <FolderOpen className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--text-muted)' }} />
      <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Project not found or access denied.</p>
    </div>
  )

  const doneTasks = tasks.filter((t: any) => ['done', 'closed'].includes(t.status)).length
  const pct = tasks.length > 0 ? Math.round((doneTasks / tasks.length) * 100) : 0

  const TABS = [
    { value: 'tasks' as Tab, label: 'Tasks', count: tasks.length, icon: CheckSquare },
    { value: 'meetings' as Tab, label: 'Meetings', count: meetings.length, icon: NotebookPen },
    { value: 'reports' as Tab, label: 'Reports', count: reports.length, icon: FileText },
  ]

  return (
    <div className="space-y-6">
      {/* Back */}
      <button
        onClick={() => navigate('/portal')}
        className="flex items-center gap-1.5 text-sm transition-colors hover:opacity-80"
        style={{ color: 'var(--text-muted)' }}
      >
        <ChevronLeft className="w-4 h-4" />
        All projects
      </button>

      {/* Header */}
      <div className="rounded-xl border p-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        <div className="flex items-center gap-3 mb-2">
          <ColorDot colorTag={p.colorTag} className="w-3 h-3" />
          <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>{p.name}</h1>
          <StatusBadge status={p.status} />
        </div>
        {p.notes && <p className="text-sm mb-3" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{p.notes}</p>}

        {/* Stats row */}
        <div className="flex items-center gap-6 mt-3 flex-wrap">
          <div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Progress</p>
            <div className="flex items-center gap-2 mt-1">
              <div className="w-24 h-1.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: pct === 100 ? '#10b981' : '#3b82f6' }} />
              </div>
              <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>{pct}%</span>
            </div>
          </div>
          <div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Tasks</p>
            <p className="text-sm font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>{doneTasks}/{tasks.length} done</p>
          </div>
        </div>

        {/* Sub-projects */}
        {p.subProjects && p.subProjects.length > 0 && (
          <div className="mt-4 pt-4 border-t" style={{ borderColor: 'var(--border-default)' }}>
            <p className="text-xs font-medium mb-2" style={{ color: 'var(--text-muted)' }}>Sub-projects</p>
            <div className="flex gap-2 flex-wrap">
              {p.subProjects.map((s: any) => (
                <div key={s.id} className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs"
                  style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}>
                  <Layers className="w-3 h-3" />
                  {s.name}
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div>
        <div className="flex gap-0 border-b" style={{ borderColor: 'var(--border-default)' }}>
          {TABS.map(t => (
            <button
              key={t.value}
              onClick={() => setTab(t.value)}
              className={cn('flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors', tab === t.value ? '' : 'border-transparent')}
              style={tab === t.value
                ? { borderBottomColor: 'var(--text-primary)', color: 'var(--text-primary)' }
                : { color: 'var(--text-muted)' }
              }
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
              {t.count > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="pt-5">
          {/* Tasks */}
          {tab === 'tasks' && (
            tasks.length === 0 ? (
              <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
                <CheckSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No tasks yet</p>
              </div>
            ) : (
              <div className="space-y-5">
                {taskGroups.map(([key, group]) => (
                  <div key={key}>
                    <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>
                      {group.label}
                    </p>
                    <div className="space-y-1.5">
                      {group.tasks.map((t: any) => {
                        const isOverdue = t.dueDate && new Date(t.dueDate).getTime() < now && !['done', 'closed', 'linked_out'].includes(t.status)
                        return (
                          <div
                            key={t.id}
                            className="rounded-lg border px-4 py-3 flex items-center gap-3"
                            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                          >
                            <PriorityDot priority={t.priority} />
                            <span className="flex-1 text-sm truncate" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                            <StatusBadge status={t.status} />
                            {t.dueDate && (
                              <span className="flex items-center gap-1 text-xs flex-shrink-0" style={{ color: isOverdue ? '#ef4444' : 'var(--text-muted)' }}>
                                <Calendar className="w-3 h-3" />
                                {formatDate(t.dueDate)}
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Meetings */}
          {tab === 'meetings' && (
            meetings.length === 0 ? (
              <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
                <NotebookPen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No meetings yet</p>
              </div>
            ) : (
              <div className="space-y-5">
                {upcomingMeetings.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Upcoming</p>
                    <div className="space-y-1.5">
                      {upcomingMeetings.map((m: any) => (
                        <div key={m.id} className="rounded-lg border px-4 py-3 flex items-center gap-3"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                          <NotebookPen className="w-4 h-4 flex-shrink-0" style={{ color: '#3b82f6' }} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{m.title}</p>
                            {m.subProject && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{m.subProject.name}</p>}
                          </div>
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {pastMeetings.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Past</p>
                    <div className="space-y-1.5">
                      {pastMeetings.map((m: any) => (
                        <div key={m.id} className="rounded-lg border px-4 py-3 flex items-center gap-3"
                          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                          <NotebookPen className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate" style={{ color: 'var(--text-secondary)' }}>{m.title}</p>
                            {m.subProject && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{m.subProject.name}</p>}
                          </div>
                          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          )}

          {/* Reports */}
          {tab === 'reports' && (
            reports.length === 0 ? (
              <div className="text-center py-12" style={{ color: 'var(--text-muted)' }}>
                <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No reports yet</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {reports.map((r: any) => {
                  const isExpanded = expandedReportId === r.id
                  return (
                    <div
                      key={r.id}
                      className="rounded-lg border px-4 py-3 cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                      onClick={() => setExpandedReportId(isExpanded ? null : r.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{r.title}</p>
                        {isExpanded
                          ? <ChevronUp className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                          : <ChevronDown className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        }
                      </div>
                      {(r.periodStart || r.periodEnd) && (
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {r.periodStart && formatDate(r.periodStart)} {r.periodEnd && `→ ${formatDate(r.periodEnd)}`}
                        </p>
                      )}
                      {isExpanded && r.body && (
                        <p className="text-sm mt-3 pt-3 border-t" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap', borderColor: 'var(--border-default)' }}>
                          {r.body}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  )
}
