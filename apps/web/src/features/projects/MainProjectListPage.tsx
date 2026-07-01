import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { mainProjectsApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { ColorBar } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { EmptyState } from '@/components/EmptyState'
import { SkeletonList } from '@/components/skeletons'
import { FolderOpen, Plus, Archive, Eye, CheckSquare, Layers, TrendingUp, AlertCircle, Calendar } from 'lucide-react'
import { usePageTitle } from '@/hooks/usePageTitle'
import { formatDate } from '@/lib/utils'

export function MainProjectListPage() {
  usePageTitle('Projects')
  const navigate = useNavigate()
  const qc = useQueryClient()

  const listKey = keys.mainProjects.list({})
  const archiveMutation = useMutation({
    mutationFn: (id: string) => mainProjectsApi.archive(id),
    onMutate: async (id) => {
      // Optimistically hide the card so the click feels instant. The list
      // query doesn't include archived projects, so we just remove it.
      await qc.cancelQueries({ queryKey: listKey })
      const previous = qc.getQueryData(listKey)
      const target = (previous as any)?.data?.find?.((p: any) => p.id === id)
      qc.setQueryData(listKey, (old: any) => {
        if (!old?.data) return old
        return { ...old, data: old.data.filter((p: any) => p.id !== id) }
      })
      return { previous, name: target?.name ?? 'Project' }
    },
    onSuccess: (_data, id, context: any) => {
      const name = context?.name ?? 'Project'
      toast.success(`Archived "${name}"`, {
        action: {
          label: 'Undo',
          onClick: () => mainProjectsApi.restore(id)
            .then(() => { toast.success(`Restored "${name}"`); invalidateTaskRelatedCaches(qc) })
            .catch(() => toast.error('Failed to undo archive')),
        },
      })
    },
    onError: (e: Error, _id, context: any) => {
      if (context?.previous) qc.setQueryData(listKey, context.previous)
      toast.error(e.message ?? 'Failed to archive project')
    },
    onSettled: () => {
      // Archive affects active task lists and dashboard counts too.
      invalidateTaskRelatedCaches(qc)
    },
  })

  const { data, isLoading } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
    placeholderData: keepPreviousData,
  })

  if (isLoading) return <SkeletonList />

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Projects</h1>
        <button
          onClick={() => navigate('/projects/new')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-4 h-4" /> New Project
        </button>
      </div>

      {!data?.data.length ? (
        <EmptyState
          icon={FolderOpen}
          title="Welcome to Machine"
          description="Projects organize your tasks, meetings, and reports. Create your first project — sub-projects and clients can be added later."
          actionLabel="New Project"
          onAction={() => navigate('/projects/new')}
        />
      ) : (
        <div className="space-y-3">
          {data.data.map(p => {
            const ts = p.taskStats
            const total = ts?.total ?? 0
            const done = ts?.done ?? 0
            const inProgress = ts?.inProgress ?? 0
            const open = ts?.open ?? 0
            const pct = total > 0 ? Math.round((done / total) * 100) : 0
            // tasks that are not done/closed/linked_out but have no open/inProgress status = overdue candidates
            // we don't have overdue count from list, but we can show what we have
            return (
              <div
                key={p.id}
                className="rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              >
                {/* Color bar spans full card height */}
                <ColorBar colorTag={p.colorTag} className="self-stretch w-1.5 flex-shrink-0" />

                <div className="flex-1 min-w-0 flex flex-col">
                  {/* Main clickable area */}
                  <button
                    onClick={() => navigate(`/projects/${p.id}`)}
                    className="w-full text-left px-4 pt-4 pb-3"
                  >
                    {/* Row 1: name + status */}
                    <div className="flex items-start gap-2">
                      <span className="flex-1 text-sm font-semibold truncate leading-snug" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
                      <StatusBadge status={p.status} />
                    </div>

                    {/* Row 2: description */}
                    {p.description && (
                      <p className="text-xs mt-1.5 line-clamp-1" style={{ color: 'var(--text-muted)' }}>{p.description}</p>
                    )}

                    {/* Row 3: dates */}
                    {(p.startDate || p.dueDate) && (() => {
                      const now = Date.now()
                      const due = p.dueDate ? new Date(p.dueDate).getTime() : null
                      const isOverdue = due !== null && due < now
                      const isSoon = due !== null && !isOverdue && due - now < 7 * 24 * 60 * 60 * 1000
                      const dueColor = isOverdue ? '#ef4444' : isSoon ? '#f59e0b' : 'var(--text-muted)'
                      return (
                        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                          {p.startDate && (
                            <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                              <Calendar className="w-3 h-3" />
                              Started {formatDate(p.startDate)}
                            </span>
                          )}
                          {p.dueDate && (
                            <span className="flex items-center gap-1 text-xs" style={{ color: dueColor }}>
                              <Calendar className="w-3 h-3" />
                              Due {formatDate(p.dueDate)}
                            </span>
                          )}
                        </div>
                      )
                    })()}

                    {/* Row 4: stats */}
                    <div className="flex items-center gap-4 mt-2 flex-wrap">
                      <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <Layers className="w-3 h-3" />
                        {p.subProjectCount ?? 0} sub-project{p.subProjectCount !== 1 ? 's' : ''}
                      </span>
                      {total > 0 && (
                        <>
                          <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                            <CheckSquare className="w-3 h-3" />
                            {done}/{total} done
                          </span>
                          {inProgress > 0 && (
                            <span className="flex items-center gap-1 text-xs" style={{ color: '#3b82f6' }}>
                              <TrendingUp className="w-3 h-3" />
                              {inProgress} in progress
                            </span>
                          )}
                          {open > 0 && (
                            <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                              <AlertCircle className="w-3 h-3" />
                              {open} open
                            </span>
                          )}
                        </>
                      )}
                      {total === 0 && (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>No tasks yet</span>
                      )}
                    </div>

                    {/* Row 5: progress bar — only if there are tasks */}
                    {total > 0 && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-xs mb-1" style={{ color: 'var(--text-muted)' }}>
                          <span>Progress</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: pct === 100 ? '#10b981' : pct > 60 ? '#3b82f6' : '#f59e0b',
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </button>

                  {/* Quick actions — always visible */}
                  <div className="flex items-center gap-1 px-3 py-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
                    <button
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Eye className="w-3 h-3" /> Open
                    </button>
                    <button
                      onClick={() => navigate(`/projects/${p.id}?tab=tasks`)}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <CheckSquare className="w-3 h-3" /> Tasks
                    </button>
                    {!p.archivedAt && (
                      <button
                        onClick={() => archiveMutation.mutate(p.id)}
                        disabled={archiveMutation.isPending}
                        className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-50"
                        style={{ color: '#d97706' }}
                      >
                        <Archive className="w-3 h-3" /> Archive
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
