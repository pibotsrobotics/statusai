/**
 * Reusable task-creation dialog body. Used by:
 *  - QuickAddTask (FAB / c shortcut)
 *  - NewTaskPage (full-page form — still wraps this)
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tasksApi, mainProjectsApi, subProjectsApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'

const PRIORITIES = ['urgent', 'high', 'medium', 'low']

export interface TaskCreateDialogProps {
  /** Pre-selected project ids (from context page). */
  initialMainProjectId?: string
  initialSubProjectId?: string
  /** Called with the new task id after creation. */
  onSuccess: (taskId: string) => void
  onCancel: () => void
}

export function TaskCreateDialog({
  initialMainProjectId = '',
  initialSubProjectId = '',
  onSuccess,
  onCancel,
}: TaskCreateDialogProps) {
  const qc = useQueryClient()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [mainProjectId, setMainProjectId] = useState(initialMainProjectId)
  const [subProjectId, setSubProjectId] = useState(initialSubProjectId)
  const [titleError, setTitleError] = useState('')

  const { data: projectsData } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
  })

  const { data: subData } = useQuery({
    queryKey: keys.subProjects.list(mainProjectId),
    queryFn: () => subProjectsApi.list(mainProjectId),
    enabled: !!mainProjectId,
  })

  const mutation = useMutation({
    mutationFn: () =>
      tasksApi.create({
        title: title.trim(),
        description: description || undefined,
        priority,
        dueDate: dueDate || undefined,
        mainProjectId: mainProjectId || undefined,
        subProjectId: subProjectId || undefined,
      }),
    onSuccess: (res) => {
      // New task changes taskStats on the projects list + dashboard counts.
      invalidateTaskRelatedCaches(qc)
      if (mainProjectId) qc.invalidateQueries({ queryKey: keys.mainProjects.detail(mainProjectId) })
      toast.success('Task created')
      onSuccess(res.data.id)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setTitleError('')
    if (!title.trim()) { setTitleError('Title is required'); return }
    mutation.mutate()
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Title */}
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
          Title <span style={{ color: '#ef4444' }}>*</span>
        </label>
        <input
          autoFocus
          value={title}
          onChange={e => { setTitle(e.target.value); if (titleError) setTitleError('') }}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none transition-colors"
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderColor: titleError ? '#ef4444' : 'var(--border-default)',
            color: 'var(--text-primary)',
          }}
          placeholder="What needs to be done?"
        />
        {titleError && <p className="text-xs mt-1" style={{ color: '#ef4444' }}>{titleError}</p>}
      </div>

      {/* Description */}
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Description</label>
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          rows={2}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          placeholder="Optional context…"
        />
      </div>

      {/* Priority + Due date */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Priority</label>
          <select
            value={priority}
            onChange={e => setPriority(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            {PRIORITIES.map(p => (
              <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Due date</label>
          <input
            type="date"
            value={dueDate}
            onChange={e => setDueDate(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Project */}
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Project</label>
        <select
          value={mainProjectId}
          onChange={e => { setMainProjectId(e.target.value); setSubProjectId('') }}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        >
          <option value="">No project</option>
          {projectsData?.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {mainProjectId && subData?.data && subData.data.length > 0 && (
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Sub-project</label>
          <select
            value={subProjectId}
            onChange={e => setSubProjectId(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <option value="">None</option>
            {subData.data.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-default)' }}>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm rounded-lg transition-colors"
          style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="px-4 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          {mutation.isPending ? 'Creating…' : 'Create Task'}
        </button>
      </div>
    </form>
  )
}
