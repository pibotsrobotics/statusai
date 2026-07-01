import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { meetingsApi, mainProjectsApi, subProjectsApi, type Meeting } from '@/lib/api'
import { keys, invalidateMeetingRelatedCaches } from '@/lib/query'
import { toast } from 'sonner'
import { Eye, Edit2 } from 'lucide-react'
import { MarkdownRenderer } from '@/components/MarkdownRenderer'

interface Props {
  meeting?: Meeting
  initialMainProjectId?: string
  initialSubProjectId?: string
  onSuccess: (meeting: Meeting) => void
  onCancel: () => void
}

export function MeetingCreateEditDialog({
  meeting,
  initialMainProjectId = '',
  initialSubProjectId = '',
  onSuccess,
  onCancel,
}: Props) {
  const qc = useQueryClient()
  const isEdit = !!meeting

  const [title, setTitle] = useState(meeting?.title ?? '')
  const [meetingDate, setMeetingDate] = useState(
    meeting?.meetingDate ? meeting.meetingDate.slice(0, 10) : new Date().toISOString().slice(0, 10)
  )
  const [attendees, setAttendees] = useState(meeting?.attendees ?? '')
  const [content, setContent] = useState(meeting?.content ?? '')
  const [mainProjectId, setMainProjectId] = useState(meeting?.mainProjectId ?? initialMainProjectId)
  const [subProjectId, setSubProjectId] = useState(meeting?.subProjectId ?? initialSubProjectId)
  const [titleError, setTitleError] = useState('')
  const [preview, setPreview] = useState(false)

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
    mutationFn: () => {
      const body = {
        title: title.trim(),
        meetingDate,
        attendees: attendees || undefined,
        content: content || undefined,
        mainProjectId: mainProjectId || undefined,
        subProjectId: subProjectId || undefined,
      }
      return isEdit
        ? meetingsApi.update(meeting.id, body)
        : meetingsApi.create(body)
    },
    onSuccess: (res) => {
      invalidateMeetingRelatedCaches(qc)
      toast.success(isEdit ? 'Meeting updated' : 'Meeting created')
      onSuccess(res.data)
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
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{
            backgroundColor: 'var(--bg-primary)',
            borderColor: titleError ? '#ef4444' : 'var(--border-default)',
            color: 'var(--text-primary)',
          }}
          placeholder="Meeting title"
        />
        {titleError && <p className="text-xs mt-1" style={{ color: '#ef4444' }}>{titleError}</p>}
      </div>

      {/* Date + Attendees */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Date</label>
          <input
            type="date"
            value={meetingDate}
            onChange={e => setMeetingDate(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Attendees</label>
          <input
            value={attendees}
            onChange={e => setAttendees(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            placeholder="John, Jane, …"
          />
        </div>
      </div>

      {/* Project */}
      <div className="grid grid-cols-2 gap-3">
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
      </div>

      {/* Content with preview toggle */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Notes (markdown)</label>
          <button
            type="button"
            onClick={() => setPreview(p => !p)}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
          >
            {preview ? <Edit2 className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {preview ? 'Edit' : 'Preview'}
          </button>
        </div>
        {preview ? (
          <div
            className="min-h-[300px] rounded-lg border p-3 overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)' }}
          >
            {content ? <MarkdownRenderer content={content} /> : <p className="text-sm italic" style={{ color: 'var(--text-muted)' }}>Nothing to preview.</p>}
          </div>
        ) : (
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            rows={12}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none font-mono"
            style={{
              backgroundColor: 'var(--bg-primary)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
              minHeight: '300px',
            }}
            placeholder="# Meeting notes&#10;&#10;## Agenda&#10;- …&#10;&#10;## Decisions&#10;- …"
          />
        )}
      </div>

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
          {mutation.isPending ? (isEdit ? 'Saving…' : 'Creating…') : (isEdit ? 'Save Changes' : 'Create Meeting')}
        </button>
      </div>
    </form>
  )
}
