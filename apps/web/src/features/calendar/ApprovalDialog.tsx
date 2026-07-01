import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { calendarApi, mainProjectsApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches, invalidateMeetingRelatedCaches } from '@/lib/query'
import { formatDate } from '@/lib/utils'
import { toast } from 'sonner'
import { X, Calendar, CheckSquare } from 'lucide-react'

interface Props {
  item: any
  onClose: () => void
  onApproved: () => void
}

export function ApprovalDialog({ item, onClose, onApproved }: Props) {
  const [approveAs, setApproveAs] = useState<'meeting' | 'task'>('meeting')
  const [mainProjectId, setMainProjectId] = useState('')
  const [priority, setPriority] = useState('medium')
  const qc = useQueryClient()

  const { data: projectsData } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
  })
  const projects = (projectsData as any)?.data ?? []

  const approveMutation = useMutation({
    mutationFn: () => calendarApi.approveInboxItem(item.id, {
      as: approveAs,
      mainProjectId: mainProjectId || undefined,
      priority,
    }),
    onSuccess: () => {
      if (approveAs === 'meeting') {
        invalidateMeetingRelatedCaches(qc)
      } else {
        invalidateTaskRelatedCaches(qc)
      }
      qc.invalidateQueries({ queryKey: keys.calendar.inboxCount })
      qc.invalidateQueries({ queryKey: keys.calendar.inbox('pending') })
      toast.success(`Added as ${approveAs}`)
      onApproved()
    },
    onError: () => toast.error('Failed to approve item'),
  })

  const dismissMutation = useMutation({
    mutationFn: () => calendarApi.dismissInboxItem(item.id),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: keys.calendar.inbox('pending') })
      const previous = qc.getQueryData(keys.calendar.inbox('pending'))
      qc.setQueryData(keys.calendar.inbox('pending'), (old: any) => {
        if (!old?.data) return old
        return { ...old, data: old.data.filter((i: any) => i.id !== item.id) }
      })
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.calendar.inbox('pending'), ctx.previous)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.calendar.inboxCount })
      qc.invalidateQueries({ queryKey: keys.calendar.inbox('pending') })
    },
    onSuccess: () => {
      toast.success('Dismissed')
      onClose()
    },
  })

  const raw = (() => { try { return JSON.parse(item.rawPayload) } catch { return {} } })()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
      <div className="rounded-xl shadow-2xl w-full max-w-md space-y-4 p-6" style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}>
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
              📥 From Google {item.source === 'tasks' ? 'Tasks' : 'Calendar'}
            </p>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{item.title}</h3>
            {item.startsAt && (
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {formatDate(item.startsAt)}
                {item.endsAt && ` → ${formatDate(item.endsAt)}`}
              </p>
            )}
            {raw.description && (
              <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>{raw.description}</p>
            )}
          </div>
          <button onClick={onClose} className="p-1 rounded" style={{ color: 'var(--text-muted)' }}><X className="w-4 h-4" /></button>
        </div>

        {/* Approve as toggle */}
        <div>
          <p className="text-xs font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>Add to Machine as:</p>
          <div className="grid grid-cols-2 gap-2">
            {(['meeting', 'task'] as const).map(type => (
              <button
                key={type}
                onClick={() => setApproveAs(type)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors"
                style={{
                  borderColor: approveAs === type ? 'var(--text-primary)' : 'var(--border-default)',
                  backgroundColor: approveAs === type ? 'var(--bg-surface-hover)' : 'transparent',
                  color: 'var(--text-primary)',
                }}
              >
                {type === 'meeting' ? <Calendar className="w-3.5 h-3.5" /> : <CheckSquare className="w-3.5 h-3.5" />}
                {type === 'meeting' ? 'Meeting' : 'Task'}
              </button>
            ))}
          </div>
        </div>

        {/* Project picker */}
        <div>
          <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Project (optional)</label>
          <select
            value={mainProjectId}
            onChange={e => setMainProjectId(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <option value="">No project</option>
            {projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {/* Priority — only for task */}
        {approveAs === 'task' && (
          <div>
            <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Priority</label>
            <select
              value={priority}
              onChange={e => setPriority(e.target.value)}
              className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2 justify-end pt-1">
          <button onClick={() => dismissMutation.mutate()} disabled={dismissMutation.isPending} className="px-3 py-1.5 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
            Dismiss
          </button>
          <button onClick={() => approveMutation.mutate()} disabled={approveMutation.isPending} className="px-4 py-1.5 text-sm font-medium rounded-lg text-white" style={{ backgroundColor: '#10b981' }}>
            {approveMutation.isPending ? 'Adding…' : `Add as ${approveAs}`}
          </button>
        </div>
      </div>
    </div>
  )
}
