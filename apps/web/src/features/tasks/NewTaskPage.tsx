import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tasksApi, mainProjectsApi, subProjectsApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { toast } from 'sonner'
import { BackButton } from '@/components/BackButton'

const PRIORITIES = ['urgent', 'high', 'medium', 'low']

export function NewTaskPage() {
  usePageTitle('New Task')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const qc = useQueryClient()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [mainProjectId, setMainProjectId] = useState(params.get('mainProjectId') ?? '')
  const [subProjectId, setSubProjectId] = useState(params.get('subProjectId') ?? '')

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
    mutationFn: () => tasksApi.create({
      title,
      description: description || undefined,
      priority,
      dueDate: dueDate || undefined,
      mainProjectId: mainProjectId || undefined,
      subProjectId: subProjectId || undefined,
    }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: keys.tasks.list({}) })
      navigate(`/tasks/${res.data.id}`)
      toast.success('Task created')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) { toast.error('Title is required'); return }
    mutation.mutate()
  }

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <BackButton />
        <h1 className="text-xl font-semibold mt-2" style={{ color: 'var(--text-primary)' }}>New Task</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Title *</label>
          <input
            autoFocus
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            placeholder="Task title"
          />
        </div>

        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Description</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={3}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            placeholder="Optional description"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Priority</label>
            <select
              value={priority}
              onChange={e => setPriority(e.target.value)}
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              {PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
            </select>
          </div>
          <div>
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Due Date</label>
            <input
              type="date"
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
          </div>
        </div>

        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Project</label>
          <select
            value={mainProjectId}
            onChange={e => { setMainProjectId(e.target.value); setSubProjectId('') }}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            <option value="">No project</option>
            {projectsData?.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        {mainProjectId && subData?.data && subData.data.length > 0 && (
          <div>
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Sub-project</label>
            <select
              value={subProjectId}
              onChange={e => setSubProjectId(e.target.value)}
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              <option value="">None</option>
              {subData.data.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
            {mutation.isPending ? 'Creating…' : 'Create Task'}
          </button>
        </div>
      </form>
    </div>
  )
}
