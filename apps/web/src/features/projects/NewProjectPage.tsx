import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { mainProjectsApi } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { BackButton } from "@/components/BackButton"

const COLOR_TAGS = ['zinc', 'slate', 'rose', 'amber', 'emerald', 'sky', 'violet', 'fuchsia', 'teal']

export function NewProjectPage() {
  usePageTitle('New Project')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [colorTag, setColorTag] = useState('sky')
  const [startDate, setStartDate] = useState('')
  const [dueDate, setDueDate] = useState('')

  const mutation = useMutation({
    mutationFn: () => mainProjectsApi.create({ name, description: description || undefined, colorTag, startDate: startDate || undefined, dueDate: dueDate || undefined }),
    onSuccess: (res) => {
      invalidateTaskRelatedCaches(qc)
      navigate(`/projects/${res.data.id}`)
      toast.success('Project created')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <BackButton />
        <h1 className="text-xl font-semibold mt-2" style={{ color: 'var(--text-primary)' }}>New Project</h1>
      </div>

      <form onSubmit={e => { e.preventDefault(); if (!name.trim()) { toast.error('Name required'); return } mutation.mutate() }} className="space-y-4">
        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Name *</label>
          <input autoFocus value={name} onChange={e => setName(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} placeholder="Project name" />
        </div>
        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Description</label>
          <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} placeholder="Optional" />
        </div>
        <div>
          <label className="text-sm font-medium block mb-2" style={{ color: 'var(--text-secondary)' }}>Color</label>
          <div className="flex gap-2 flex-wrap">
            {COLOR_TAGS.map(c => (
              <button key={c} type="button" onClick={() => setColorTag(c)} className={`w-7 h-7 rounded-full transition-transform ${colorTag === c ? 'ring-2 ring-offset-2 scale-110' : ''}`} style={{ backgroundColor: `var(--tag-${c})` }} title={c} />
            ))}
          </div>
        </div>
        <div className="flex gap-4">
          <div className="flex-1">
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Start date</label>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
          </div>
          <div className="flex-1">
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Due date</label>
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
          </div>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
            {mutation.isPending ? 'Creating…' : 'Create Project'}
          </button>
        </div>
      </form>
    </div>
  )
}
