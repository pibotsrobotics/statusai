import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { mainProjectsApi, tasksApi, clientsApi, meetingsApi, recentlyDeletedApi, type MainProject, type Task, type Client, type Meeting } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches, invalidateMeetingRelatedCaches, invalidateClientRelatedCaches } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { SkeletonList } from '@/components/skeletons'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { formatDate, cn } from '@/lib/utils'
import { Archive, NotebookPen, Trash2 } from 'lucide-react'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { toast } from 'sonner'

type Tab = 'projects' | 'tasks' | 'clients' | 'meetings'

export function ArchivedPage() {
  usePageTitle('Archived')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('projects')
  // One slot covers all 4 entity types — only one confirm is open at a time.
  // Going to Recently Deleted is recoverable, but the icon is small and easy
  // to fat-finger, so we ask once.
  const [confirmDelete, setConfirmDelete] = useState<{ kind: Tab; id: string; name: string } | null>(null)

  const { data: projData, isLoading: projLoading } = useQuery({
    queryKey: keys.mainProjects.list({ archived: 'true' }),
    queryFn: () => mainProjectsApi.list({ archived: true }),
  })

  const { data: taskData, isLoading: taskLoading } = useQuery({
    queryKey: keys.tasks.list({ status: ['done', 'closed', 'linked_out'] }),
    queryFn: () => tasksApi.list({ status: ['done', 'closed', 'linked_out'] }),
  })

  const { data: clientData, isLoading: clientLoading } = useQuery({
    queryKey: keys.clients.list({ archived: 'true' }),
    queryFn: () => clientsApi.list({ archived: true }),
  })

  const { data: meetingData, isLoading: meetingLoading } = useQuery({
    queryKey: keys.meetings.list({ archived: 'true' }),
    queryFn: () => meetingsApi.list({ archived: 'true' }),
  })

  const projListKey = keys.mainProjects.list({ archived: 'true' })

  const deleteProjectMutation = useMutation({
    mutationFn: (id: string) => mainProjectsApi.softDelete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: projListKey })
      const previous = qc.getQueryData(projListKey)
      const target = (previous as any)?.data?.find?.((x: any) => x.id === id)
      qc.setQueryData(projListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => x.id !== id)
        return { ...old, data: (old.data ?? []).filter((x: any) => x.id !== id) }
      })
      return { previous, name: target?.name ?? 'Project' }
    },
    onError: (_err, _id, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(projListKey, ctx.previous)
      toast.error('Failed to delete project')
    },
    onSuccess: (_d, id, ctx: any) => {
      const name = ctx?.name ?? 'Project'
      toast.success(`"${name}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => mainProjectsApi.restoreDeleted(id)
            .then(() => {
              toast.success(`Restored "${name}"`)
              invalidateTaskRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
            })
            .catch(() => toast.error('Failed to undo')),
        },
      })
    },
    onSettled: () => {
      invalidateTaskRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const taskListKey = keys.tasks.list({ status: ['done', 'closed', 'linked_out'] })

  const deleteTaskMutation = useMutation({
    mutationFn: (id: string) => tasksApi.softDelete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: taskListKey })
      const previous = qc.getQueryData(taskListKey)
      const target = (previous as any)?.data?.find?.((x: any) => x.id === id)
      qc.setQueryData(taskListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => x.id !== id)
        return { ...old, data: (old.data ?? []).filter((x: any) => x.id !== id) }
      })
      return { previous, title: target?.title ?? 'Task' }
    },
    onError: (_err, _id, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(taskListKey, ctx.previous)
      toast.error('Failed to delete task')
    },
    onSuccess: (_d, id, ctx: any) => {
      const title = ctx?.title ?? 'Task'
      toast.success(`"${title}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => tasksApi.restoreDeleted(id)
            .then(() => {
              toast.success(`Restored "${title}"`)
              invalidateTaskRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
            })
            .catch(() => toast.error('Failed to undo')),
        },
      })
    },
    onSettled: () => {
      invalidateTaskRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const clientListKey = keys.clients.list({ archived: 'true' })

  const deleteClientMutation = useMutation({
    mutationFn: (id: string) => clientsApi.softDelete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: clientListKey })
      const previous = qc.getQueryData(clientListKey)
      const target = (previous as any)?.data?.find?.((x: any) => x.id === id)
      qc.setQueryData(clientListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => x.id !== id)
        return { ...old, data: (old.data ?? []).filter((x: any) => x.id !== id) }
      })
      return { previous, name: target?.name ?? 'Client' }
    },
    onError: (_err, _id, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(clientListKey, ctx.previous)
      toast.error('Failed to delete client')
    },
    onSuccess: (_d, id, ctx: any) => {
      const name = ctx?.name ?? 'Client'
      toast.success(`"${name}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => recentlyDeletedApi.restore('client', id)
            .then(() => {
              toast.success(`Restored "${name}"`)
              invalidateClientRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
            })
            .catch(() => toast.error('Failed to undo')),
        },
      })
    },
    onSettled: () => {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const meetingListKey = keys.meetings.list({ archived: 'true' })

  const deleteMeetingMutation = useMutation({
    mutationFn: (id: string) => meetingsApi.softDelete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: meetingListKey })
      const previous = qc.getQueryData(meetingListKey)
      const target = (previous as any)?.data?.find?.((x: any) => x.id === id)
      qc.setQueryData(meetingListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => x.id !== id)
        return { ...old, data: (old.data ?? []).filter((x: any) => x.id !== id) }
      })
      return { previous, title: target?.title ?? 'Meeting' }
    },
    onError: (_err, _id, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(meetingListKey, ctx.previous)
      toast.error('Failed to delete meeting')
    },
    onSuccess: (_d, id, ctx: any) => {
      const title = ctx?.title ?? 'Meeting'
      toast.success(`"${title}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => meetingsApi.restoreDeleted(id)
            .then(() => {
              toast.success(`Restored "${title}"`)
              invalidateMeetingRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
            })
            .catch(() => toast.error('Failed to undo')),
        },
      })
    },
    onSettled: () => {
      invalidateMeetingRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const restoreMeetingMutation = useMutation({
    mutationFn: (id: string) => meetingsApi.restore(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: meetingListKey })
      const previous = qc.getQueryData(meetingListKey)
      qc.setQueryData(meetingListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => x.id !== id)
        return { ...old, data: (old.data ?? []).filter((x: any) => x.id !== id) }
      })
      return { previous }
    },
    onError: (_err, _id, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(meetingListKey, ctx.previous)
      toast.error('Failed to restore meeting')
    },
    onSettled: () => {
      invalidateMeetingRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      toast.success('Meeting restored')
    },
  })

  const TABS: { value: Tab; label: string; count: number }[] = [
    { value: 'projects', label: 'Projects', count: projData?.data.length ?? 0 },
    { value: 'tasks', label: 'Closed Tasks', count: taskData?.data.length ?? 0 },
    { value: 'clients', label: 'Clients', count: clientData?.data.length ?? 0 },
    { value: 'meetings', label: 'Meetings', count: meetingData?.data.length ?? 0 },
  ]

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex items-center gap-2">
        <Archive className="w-5 h-5" style={{ color: 'var(--text-muted)' }} />
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Archived</h1>
      </div>

      <div className="flex gap-0 border-b" style={{ borderColor: 'var(--border-default)' }}>
        {TABS.map(t => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={cn('px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors capitalize', tab === t.value ? '' : 'border-transparent')}
            style={tab === t.value ? { borderBottomColor: 'var(--text-primary)', color: 'var(--text-primary)' } : { color: 'var(--text-muted)' }}
          >
            {t.label}
            {t.count > 0 && <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="pt-2">
        {tab === 'projects' && (
          projLoading ? <SkeletonList /> :
          !projData?.data.length ? <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>No archived projects</p> :
          <div className="space-y-2">
            {projData.data.map(p => (
              <div key={p.id} className="rounded-lg border px-4 py-3 flex items-center gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                <button className="flex items-center gap-3 flex-1 min-w-0 text-left" onClick={() => navigate(`/projects/${p.id}`)}>
                  <ColorDot colorTag={p.colorTag} />
                  <span className="flex-1 text-sm truncate" style={{ color: 'var(--text-primary)' }}>{p.name}</span>
                  <StatusBadge status={p.status} />
                </button>
                <button onClick={() => setConfirmDelete({ kind: 'projects', id: p.id, name: p.name })} disabled={deleteProjectMutation.isPending} title="Move to trash" className="p-1.5 rounded text-red-400 hover:bg-red-50 dark:hover:bg-red-950 transition-colors flex-shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'tasks' && (
          taskLoading ? <SkeletonList /> :
          !taskData?.data.length ? <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>No closed tasks</p> :
          <div className="space-y-2">
            {taskData.data.map(t => (
              <div key={t.id} className="rounded-lg border px-4 py-3 flex items-center gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                <button className="flex items-center gap-3 flex-1 min-w-0 text-left" onClick={() => navigate(`/tasks/${t.id}`)}>
                  <span className="flex-1 text-sm truncate" style={{ color: 'var(--text-primary)' }}>{t.title}</span>
                  <StatusBadge status={t.status} />
                  {t.dueDate && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(t.dueDate)}</span>}
                </button>
                <button onClick={() => setConfirmDelete({ kind: 'tasks', id: t.id, name: t.title })} disabled={deleteTaskMutation.isPending} title="Move to trash" className="p-1.5 rounded text-red-400 hover:bg-red-50 dark:hover:bg-red-950 transition-colors flex-shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'clients' && (
          clientLoading ? <SkeletonList /> :
          !clientData?.data.length ? <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>No archived clients</p> :
          <div className="space-y-2">
            {clientData.data.map(c => (
              <div key={c.id} className="rounded-lg border px-4 py-3 flex items-center gap-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
                <button className="flex-1 min-w-0 text-left" onClick={() => navigate(`/clients/${c.id}`)}>
                  <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</p>
                  {c.company && <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>{c.company}</p>}
                </button>
                <button onClick={() => setConfirmDelete({ kind: 'clients', id: c.id, name: c.name })} disabled={deleteClientMutation.isPending} title="Move to trash" className="p-1.5 rounded text-red-400 hover:bg-red-50 dark:hover:bg-red-950 transition-colors flex-shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'meetings' && (
          meetingLoading ? <SkeletonList /> :
          !meetingData?.data.length ? <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>No archived meetings</p> :
          <div className="space-y-2">
            {meetingData.data.map(m => {
              const project = m.mainProject ?? m.subProject?.mainProject
              return (
                <div
                  key={m.id}
                  className="rounded-lg border px-4 py-3 flex items-center gap-3"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                >
                  {project && <ColorDot colorTag={project.colorTag} />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{m.title}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</p>
                  </div>
                  <button
                    onClick={() => restoreMeetingMutation.mutate(m.id)}
                    disabled={restoreMeetingMutation.isPending}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg transition-colors"
                    style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
                  >
                    Restore
                  </button>
                  <button
                    onClick={() => setConfirmDelete({ kind: 'meetings', id: m.id, name: m.title })}
                    disabled={deleteMeetingMutation.isPending}
                    className="p-1.5 rounded text-red-400 hover:bg-red-50 dark:hover:bg-red-950 transition-colors"
                    title="Move to trash"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (!confirmDelete) return
          const { kind, id } = confirmDelete
          const map = {
            projects: deleteProjectMutation,
            tasks: deleteTaskMutation,
            clients: deleteClientMutation,
            meetings: deleteMeetingMutation,
          } as const
          map[kind].mutate(id)
          setConfirmDelete(null)
        }}
        title="Move to Recently Deleted"
        description={confirmDelete
          ? `Move ${confirmDelete.kind.slice(0, -1)} “${confirmDelete.name}” to Recently Deleted? You can restore it from there for the next 30 days.`
          : ''}
        confirmLabel="Move to trash"
        destructive
      />
    </div>
  )
}
