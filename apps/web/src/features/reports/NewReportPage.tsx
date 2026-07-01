import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { reportsApi, mainProjectsApi, subProjectsApi } from '@/lib/api'
import { keys, invalidateReportRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { Wand2 } from "lucide-react"
import { BackButton } from "@/components/BackButton"

export function NewReportPage() {
  usePageTitle('New Report')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [mainProjectId, setMainProjectId] = useState(params.get('mainProjectId') ?? '')
  const [subProjectId, setSubProjectId] = useState(params.get('subProjectId') ?? '')
  const [generating, setGenerating] = useState(false)

  const { data: projectsData } = useQuery({ queryKey: keys.mainProjects.list({}), queryFn: () => mainProjectsApi.list() })
  const { data: subData } = useQuery({ queryKey: keys.subProjects.list(mainProjectId), queryFn: () => subProjectsApi.list(mainProjectId), enabled: !!mainProjectId })

  const mutation = useMutation({
    mutationFn: () => reportsApi.create({ title, body, mainProjectId: mainProjectId || undefined, subProjectId: subProjectId || undefined }),
    onSuccess: (res) => {
      invalidateReportRelatedCaches(qc)
      navigate(`/reports/${res.data.id}`)
      toast.success('Report created')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const canGenerate = !!(mainProjectId || subProjectId)

  const generateDraft = async () => {
    if (!canGenerate) { toast.error('Select a project first'); return }
    if (body.trim()) {
      const ok = window.confirm('Replace current content with generated draft?')
      if (!ok) return
    }
    setGenerating(true)
    try {
      const res = await reportsApi.draft({ mainProjectId: mainProjectId || undefined, subProjectId: subProjectId || undefined })
      setBody(res.data.body)
      if (!title) setTitle(res.data.suggestedTitle ?? '')
      toast.success('Draft generated')
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <BackButton />
        <h1 className="text-xl font-semibold mt-2" style={{ color: 'var(--text-primary)' }}>New Report</h1>
      </div>

      <form onSubmit={e => { e.preventDefault(); if (!title.trim() || !body.trim()) { toast.error('Title and body required'); return } mutation.mutate() }} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Project</label>
            <select value={mainProjectId} onChange={e => { setMainProjectId(e.target.value); setSubProjectId('') }} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}>
              <option value="">No project</option>
              {projectsData?.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          {mainProjectId && subData?.data && subData.data.length > 0 && (
            <div>
              <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Sub-project</label>
              <select value={subProjectId} onChange={e => setSubProjectId(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}>
                <option value="">None</option>
                {subData.data.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="text-sm font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Title *</label>
          <input value={title} onChange={e => setTitle(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} placeholder="Report title" />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>Body *</label>
            <button
              type="button"
              onClick={generateDraft}
              disabled={generating || !canGenerate}
              title={!canGenerate ? 'Select a project first' : undefined}
              className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md transition-colors disabled:opacity-40"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
            >
              <Wand2 className="w-3 h-3" />
              {generating ? 'Generating…' : 'Generate draft'}
            </button>
          </div>
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={16} className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-y font-mono" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} placeholder="Report content…" />
        </div>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-sm rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}>Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
            {mutation.isPending ? 'Saving…' : 'Save Report'}
          </button>
        </div>
      </form>
    </div>
  )
}
