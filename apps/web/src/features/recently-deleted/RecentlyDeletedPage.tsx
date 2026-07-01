import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { recentlyDeletedApi, type DeletedItem } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches, invalidateMeetingRelatedCaches, invalidateClientRelatedCaches } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { SkeletonList } from '@/components/skeletons'
import { formatRelative, cn } from '@/lib/utils'
import { Trash2, RotateCcw, FolderOpen, Layers, CheckSquare, Users, NotebookPen } from 'lucide-react'
import { toast } from 'sonner'

const TYPE_LABELS: Record<DeletedItem['type'], string> = {
  main_project: 'Project',
  sub_project: 'Sub-project',
  task: 'Task',
  client: 'Client',
  meeting: 'Meeting',
}

const TYPE_ICONS: Record<DeletedItem['type'], React.FC<{ className?: string }>> = {
  main_project: FolderOpen,
  sub_project: Layers,
  task: CheckSquare,
  client: Users,
  meeting: NotebookPen,
}

export function RecentlyDeletedPage() {
  usePageTitle('Recently Deleted')
  const qc = useQueryClient()
  const [confirmForever, setConfirmForever] = useState<DeletedItem | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: keys.recentlyDeleted,
    queryFn: () => recentlyDeletedApi.list(),
  })

  const rdListKey = keys.recentlyDeleted

  const restoreMutation = useMutation({
    mutationFn: (item: DeletedItem) => recentlyDeletedApi.restore(item.type, item.id),
    onMutate: async (item) => {
      await qc.cancelQueries({ queryKey: rdListKey })
      const previous = qc.getQueryData(rdListKey)
      qc.setQueryData(rdListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => !(x.id === item.id && x.type === item.type))
        return { ...old, data: (old.data ?? []).filter((x: any) => !(x.id === item.id && x.type === item.type)) }
      })
      return { previous }
    },
    onError: (_err, _item, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(rdListKey, ctx.previous)
      toast.error('Failed to restore item')
    },
    onSettled: (_data, _err, item) => {
      if (!_err) toast.success(`${TYPE_LABELS[item.type]} restored`)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      const type = item.type
      if (type === 'task') {
        invalidateTaskRelatedCaches(qc)
      } else if (type === 'meeting') {
        invalidateMeetingRelatedCaches(qc)
      } else if (type === 'client') {
        invalidateClientRelatedCaches(qc)
      } else {
        // main_project / sub_project — affects task counts
        invalidateTaskRelatedCaches(qc)
      }
    },
  })

  const deleteForeverMutation = useMutation({
    mutationFn: (item: DeletedItem) => recentlyDeletedApi.deleteForever(item.type, item.id),
    onMutate: async (item) => {
      await qc.cancelQueries({ queryKey: rdListKey })
      const previous = qc.getQueryData(rdListKey)
      qc.setQueryData(rdListKey, (old: any) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter((x: any) => !(x.id === item.id && x.type === item.type))
        return { ...old, data: (old.data ?? []).filter((x: any) => !(x.id === item.id && x.type === item.type)) }
      })
      return { previous }
    },
    onError: (_err, _item, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(rdListKey, ctx.previous)
      toast.error('Failed to permanently delete item')
    },
    onSettled: (_data, _err, item) => {
      if (!_err) {
        toast.success(`${TYPE_LABELS[item.type]} permanently deleted`)
        setConfirmForever(null)
      }
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const items = data?.data ?? []

  return (
    <div className="space-y-5 pb-20 md:pb-4">
      <div className="flex items-center gap-2">
        <Trash2 className="w-5 h-5" style={{ color: 'var(--text-muted)' }} />
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Recently Deleted</h1>
      </div>

      <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
        Items deleted within the last 30 days. After 30 days they are permanently removed.
      </p>

      {isLoading ? (
        <SkeletonList count={5} />
      ) : items.length === 0 ? (
        <div className="py-16 text-center">
          <Trash2 className="w-8 h-8 mx-auto mb-3" style={{ color: 'var(--text-muted)', opacity: 0.4 }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>Nothing in the trash</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Deleted items appear here for 30 days before being permanently removed.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map(item => {
            const Icon = TYPE_ICONS[item.type]
            const urgent = item.daysRemaining <= 3
            return (
              <div
                key={`${item.type}-${item.id}`}
                className="rounded-lg border px-4 py-3 flex items-center gap-3"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              >
                <div className="flex items-center gap-2 flex-shrink-0">
                  <ColorDot colorTag={item.colorTag} />
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-1.5 py-0.5 rounded font-medium" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                      {TYPE_LABELS[item.type]}
                    </span>
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{item.name}</p>
                  </div>
                  {item.projectName && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{item.projectName}</p>
                  )}
                  <p className={cn('text-xs mt-0.5', urgent ? 'text-red-500' : '')} style={urgent ? undefined : { color: 'var(--text-muted)' }}>
                    Deleted {formatRelative(item.deletedAt)} · {item.daysRemaining} {item.daysRemaining === 1 ? 'day' : 'days'} until permanent deletion
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => restoreMutation.mutate(item)}
                    disabled={restoreMutation.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors"
                    style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                  <button
                    onClick={() => setConfirmForever(item)}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete Forever
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Delete Forever confirmation */}
      {confirmForever && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: '#fef2f2' }}>
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Delete Forever</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>This cannot be undone.</p>
              </div>
            </div>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Permanently delete <strong>{confirmForever.name}</strong>? This action is irreversible.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setConfirmForever(null)}
                className="px-4 py-2 text-sm rounded-lg"
                style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
              >
                Cancel
              </button>
              <button
                onClick={() => deleteForeverMutation.mutate(confirmForever)}
                disabled={deleteForeverMutation.isPending}
                className="px-4 py-2 text-sm font-medium rounded-lg text-white disabled:opacity-60"
                style={{ backgroundColor: '#ef4444' }}
              >
                {deleteForeverMutation.isPending ? 'Deleting…' : 'Delete Forever'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
