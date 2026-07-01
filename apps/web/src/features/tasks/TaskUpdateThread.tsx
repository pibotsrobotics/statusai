import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { tasksApi, type TaskUpdate } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { formatRelative, formatDate, cn } from '@/lib/utils'
import { SkeletonList } from '@/components/skeletons'
import { Clock, AlertCircle, CheckCircle, Flag, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

interface Props { taskId: string }

function detectType(update: TaskUpdate): string {
  if (update.followUpDate) return 'follow_up'
  if (update.body.startsWith('[Monitoring check')) return 'monitoring'
  if (update.body.startsWith('[Escalation]') || update.body.includes('🚨')) return 'escalation'
  return 'note'
}

export function TaskUpdateThread({ taskId }: Props) {
  const qc = useQueryClient()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: keys.tasks.updates(taskId),
    queryFn: () => tasksApi.updates(taskId),
  })

  const editMutation = useMutation({
    mutationFn: ({ updateId, body }: { updateId: string; body: string }) =>
      tasksApi.editUpdate(taskId, updateId, body),
    onMutate: async ({ updateId, body }) => {
      await qc.cancelQueries({ queryKey: keys.tasks.updates(taskId) })
      const previous = qc.getQueryData(keys.tasks.updates(taskId))
      qc.setQueryData(keys.tasks.updates(taskId), (old: any) => {
        if (!old?.data) return old
        return { ...old, data: old.data.map((u: any) => u.id === updateId ? { ...u, body } : u) }
      })
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.tasks.updates(taskId), ctx.previous)
      toast.error('Failed to update')
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.updates(taskId) })
      invalidateTaskRelatedCaches(qc)
    },
    onSuccess: () => {
      setEditingId(null)
      toast.success('Update edited')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (updateId: string) => tasksApi.deleteUpdate(taskId, updateId),
    onMutate: async (updateId) => {
      await qc.cancelQueries({ queryKey: keys.tasks.updates(taskId) })
      const previous = qc.getQueryData(keys.tasks.updates(taskId))
      qc.setQueryData(keys.tasks.updates(taskId), (old: any) =>
        old ? { ...old, data: old.data.filter((u: any) => u.id !== updateId) } : old
      )
      return { previous }
    },
    onError: (_e, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(keys.tasks.updates(taskId), context.previous)
      toast.error('Failed to delete update')
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.updates(taskId) })
      invalidateTaskRelatedCaches(qc)
    },
  })

  if (isLoading) return <SkeletonList count={3} />
  if (!data?.data.length) return (
    <div className="text-sm py-4 text-center" style={{ color: 'var(--text-muted)' }}>No updates yet</div>
  )

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>Updates</h3>
      {data.data.map(update => {
        const type = detectType(update)
        const isEditing = editingId === update.id
        const isOverdueFollowUp = update.followUpDate && new Date(update.followUpDate) < new Date()

        return (
          <div
            key={update.id}
            id={`update-${update.id}`}
            className={cn(
              'rounded-lg border-l-2 px-4 py-3 relative group',
              type === 'follow_up' ? (isOverdueFollowUp ? 'border-l-red-500' : 'border-l-amber-400') : '',
              type === 'escalation' ? 'border-l-red-500' : '',
              type === 'monitoring' ? 'border-l-blue-400' : '',
              type === 'note' ? 'border-l-transparent' : '',
            )}
            style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)', borderLeftWidth: '2px' }}
          >
            {/* Type indicator */}
            {type === 'follow_up' && (
              <div className={cn('flex items-center gap-1.5 text-xs mb-2 font-medium', isOverdueFollowUp ? 'text-red-500' : 'text-amber-600 dark:text-amber-400')}>
                <Clock className="w-3.5 h-3.5" />
                Follow up by {formatDate(update.followUpDate)}
                {isOverdueFollowUp && <span className="text-red-500 font-semibold">· Overdue</span>}
              </div>
            )}
            {type === 'escalation' && (
              <div className="flex items-center gap-1.5 text-xs mb-2 font-medium text-red-500">
                <Flag className="w-3.5 h-3.5" /> Escalation
              </div>
            )}
            {type === 'monitoring' && (
              <div className="flex items-center gap-1.5 text-xs mb-2 font-medium" style={{ color: 'var(--text-muted)' }}>
                <CheckCircle className="w-3.5 h-3.5" /> Monitoring check
              </div>
            )}

            {isEditing ? (
              <div className="space-y-2">
                <textarea
                  value={editBody}
                  onChange={e => setEditBody(e.target.value)}
                  rows={3}
                  className="w-full text-sm rounded border px-3 py-2 outline-none resize-none"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                />
                <div className="flex gap-2">
                  <button onClick={() => setEditingId(null)} className="text-xs px-2 py-1 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
                  <button onClick={() => editMutation.mutate({ updateId: update.id, body: editBody })} className="text-xs px-2 py-1 rounded font-medium" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>Save</button>
                </div>
              </div>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>{update.body}</p>
            )}

            <div className="flex items-center justify-between mt-2">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }} title={new Date(update.createdAt).toLocaleString()}>
                {formatRelative(update.createdAt)}
                {update.editedAt && <span className="ml-1">(edited)</span>}
              </span>
              {!isEditing && (
                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                  <button onClick={() => { setEditingId(update.id); setEditBody(update.body) }} aria-label="Edit update" className="p-1 rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50">
                    <Pencil className="w-3 h-3" style={{ color: 'var(--text-muted)' }} />
                  </button>
                  <button onClick={() => deleteMutation.mutate(update.id)} aria-label="Delete update" className="p-1 rounded transition-colors hover:bg-red-50 dark:hover:bg-red-950 focus-visible:ring-2 focus-visible:ring-red-400/50">
                    <Trash2 className="w-3 h-3 text-red-400" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
