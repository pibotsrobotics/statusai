import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { tasksApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { Send } from 'lucide-react'

interface Props { taskId: string }

type UpdateType = 'note' | 'follow_up' | 'result' | 'escalation'

const TYPES: { value: UpdateType; label: string }[] = [
  { value: 'note', label: 'Note' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'result', label: 'Result' },
  { value: 'escalation', label: 'Escalation' },
]

export function TaskUpdateForm({ taskId }: Props) {
  const qc = useQueryClient()
  const [type, setType] = useState<UpdateType>('note')
  const [body, setBody] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')

  const mutation = useMutation({
    mutationFn: () => {
      let finalBody = body.trim()
      if (type === 'escalation' && !finalBody.startsWith('[Escalation]')) {
        finalBody = `[Escalation] ${finalBody}`
      }
      return tasksApi.addUpdate(taskId, {
        body: finalBody,
        followUpDate: type === 'follow_up' && followUpDate ? followUpDate : undefined,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.updates(taskId) })
      // Task cards on list/project pages show the latest update preview,
      // so the lists must refresh too.
      qc.invalidateQueries({ queryKey: keys.tasks.detail(taskId) })
      qc.invalidateQueries({ queryKey: keys.tasks.list({}) })
      setBody('')
      setFollowUpDate('')
      toast.success('Update added')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) { toast.error('Update body is required'); return }
    if (type === 'follow_up' && !followUpDate) { toast.error('Follow-up date is required'); return }
    mutation.mutate()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {/* Type tabs */}
      <div className="flex gap-1 p-1 rounded-lg w-fit" style={{ backgroundColor: 'var(--bg-surface)' }}>
        {TYPES.map(t => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={cn('px-3 py-1 text-xs font-medium rounded-md transition-colors', type === t.value ? '' : '')}
            style={type === t.value
              ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }
              : { color: 'var(--text-muted)' }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {type === 'follow_up' && (
        <div>
          <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Follow-up date</label>
          <input
            type="date"
            value={followUpDate}
            onChange={e => setFollowUpDate(e.target.value)}
            className="text-sm rounded border px-3 py-1.5 outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>
      )}

      <div className="relative">
        <textarea
          value={body}
          onChange={e => setBody(e.target.value)}
          placeholder={
            type === 'note' ? 'Add a note…'
            : type === 'follow_up' ? 'What needs to be followed up?'
            : type === 'result' ? 'What was the outcome?'
            : '🚨 Describe the escalation…'
          }
          rows={3}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit(e as any) }}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none pr-10"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
        <button
          type="submit"
          disabled={mutation.isPending || !body.trim()}
          className="absolute bottom-2.5 right-2.5 p-1.5 rounded-md transition-colors disabled:opacity-40"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>⌘↵ to submit</p>
    </form>
  )
}
