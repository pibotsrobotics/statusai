import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { portalApi, type ClientRequest } from '@/lib/api'
import { keys } from '@/lib/query'
import { formatDate, cn } from '@/lib/utils'
import { MessageSquare, Plus, ChevronLeft, Clock, CheckCircle, XCircle, Loader2, CheckSquare, Calendar, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { usePageTitle } from '@/hooks/usePageTitle'

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.FC<any> }> = {
  pending:     { label: 'Pending',     color: '#f59e0b', icon: Clock },
  accepted:    { label: 'Accepted',    color: '#3b82f6', icon: CheckCircle },
  in_progress: { label: 'In Progress', color: '#8b5cf6', icon: Loader2 },
  completed:   { label: 'Completed',   color: '#10b981', icon: CheckCircle },
  rejected:    { label: 'Declined',    color: '#ef4444', icon: XCircle },
}

const TYPE_LABELS: Record<string, string> = {
  task: 'Task request', meeting: 'Meeting request', report: 'Report request',
  question: 'Question', other: 'Other',
}

function RequestCard({ req }: { req: ClientRequest }) {
  const cfg = STATUS_CONFIG[req.status] ?? STATUS_CONFIG.pending
  const Icon = cfg.icon
  return (
    <div className="rounded-xl border p-4 space-y-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{req.title}</p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {TYPE_LABELS[req.requestType] ?? req.requestType}
            {req.mainProject && ` · ${req.mainProject.name}`}
          </p>
        </div>
        <span className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-full font-medium flex-shrink-0"
          style={{ backgroundColor: `${cfg.color}18`, color: cfg.color }}>
          <Icon className="w-3 h-3" />
          {cfg.label}
        </span>
      </div>
      {req.description && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{req.description}</p>
      )}
      {(req as any).linkedTask && (
        <div className="rounded-lg p-3 text-xs flex items-center gap-2" style={{ backgroundColor: '#eff6ff', color: '#1e40af' }}>
          <CheckSquare className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#3b82f6' }} />
          <span><span className="font-medium">Task created:</span> {(req as any).linkedTask.title}</span>
          <span className="ml-auto capitalize px-1.5 py-0.5 rounded text-xs font-medium" style={{ backgroundColor: '#dbeafe', color: '#1d4ed8' }}>
            {(req as any).linkedTask.status.replace('_', ' ')}
          </span>
        </div>
      )}
      {(req as any).linkedMeeting && (
        <div className="rounded-lg p-3 text-xs flex items-center gap-2" style={{ backgroundColor: '#f0fdf4', color: '#166534' }}>
          <Calendar className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#22c55e' }} />
          <span><span className="font-medium">Meeting scheduled:</span> {(req as any).linkedMeeting.title}</span>
          <span className="ml-auto px-1.5 py-0.5 rounded text-xs font-medium" style={{ backgroundColor: '#dcfce7', color: '#15803d' }}>
            {formatDate((req as any).linkedMeeting.meetingDate)}
          </span>
        </div>
      )}
      {(req as any).linkedReport && (
        <div className="rounded-lg p-3 text-xs flex items-center gap-2" style={{ backgroundColor: '#faf5ff', color: '#6b21a8' }}>
          <FileText className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#a855f7' }} />
          <span><span className="font-medium">Report created:</span> {(req as any).linkedReport.title}</span>
        </div>
      )}
      {req.adminNotes && (
        <div className="rounded-lg p-3 text-xs" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}>
          <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Response: </span>
          {req.adminNotes}
        </div>
      )}
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Submitted {formatDate(req.createdAt)}</p>
    </div>
  )
}

export function PortalRequestsPage() {
  usePageTitle('My Requests')
  const { data, isLoading } = useQuery({
    queryKey: keys.portal.requests,
    queryFn: () => portalApi.requests(),
  })
  const requests: ClientRequest[] = data?.data ?? []

  const pending = requests.filter(r => r.status === 'pending')
  const active = requests.filter(r => ['accepted', 'in_progress'].includes(r.status))
  const done = requests.filter(r => ['completed', 'rejected'].includes(r.status))

  if (isLoading) return (
    <div className="space-y-4">
      {[...Array(3)].map((_, i) => (
        <div key={i} className="h-24 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
      ))}
    </div>
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>My Requests</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Track the status of your submitted requests.</p>
      </div>

      {requests.length === 0 ? (
        <div className="text-center py-20 rounded-xl border border-dashed" style={{ borderColor: 'var(--border-default)' }}>
          <MessageSquare className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>No requests yet</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>Use the "Submit Request" button to ask for a task, meeting, or report.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {pending.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Pending Review ({pending.length})</p>
              <div className="space-y-2">{pending.map(r => <RequestCard key={r.id} req={r} />)}</div>
            </div>
          )}
          {active.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>In Progress ({active.length})</p>
              <div className="space-y-2">{active.map(r => <RequestCard key={r.id} req={r} />)}</div>
            </div>
          )}
          {done.length > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: 'var(--text-muted)' }}>Completed / Declined ({done.length})</p>
              <div className="space-y-2">{done.map(r => <RequestCard key={r.id} req={r} />)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── New Request Form ──────────────────────────────────────────────────────────

const REQUEST_TYPES = [
  { value: 'task', label: '📋 Task', description: 'Ask me to do or track a specific task' },
  { value: 'meeting', label: '📅 Meeting', description: 'Request a meeting or call' },
  { value: 'report', label: '📄 Report', description: 'Request a status or progress report' },
  { value: 'question', label: '❓ Question', description: 'Ask a question or get clarification' },
  { value: 'other', label: '💬 Other', description: 'Any other request' },
]

export function PortalNewRequestPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [requestType, setRequestType] = useState('task')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [mainProjectId, setMainProjectId] = useState('')
  const [refEntityType, setRefEntityType] = useState('')
  const [refEntityId, setRefEntityId] = useState('')

  const { data: projectsData } = useQuery({
    queryKey: keys.portal.projects,
    queryFn: () => portalApi.projects(),
  })
  const projects: any[] = projectsData?.data ?? []

  const { data: entitiesData } = useQuery({
    queryKey: ['portal', 'projectEntities', mainProjectId],
    queryFn: () => portalApi.projectEntities(mainProjectId),
    enabled: !!mainProjectId,
  })
  const entities = entitiesData?.data

  // Reset ref entity when project changes
  const handleProjectChange = (pid: string) => {
    setMainProjectId(pid)
    setRefEntityType('')
    setRefEntityId('')
  }

  const refOptions = entities
    ? [
        ...((entities.tasks ?? []).map((t: any) => ({ type: 'task', id: t.id, label: `📋 ${t.title}` }))),
        ...((entities.meetings ?? []).map((m: any) => ({ type: 'meeting', id: m.id, label: `📅 ${m.title}` }))),
        ...((entities.reports ?? []).map((r: any) => ({ type: 'report', id: r.id, label: `📄 ${r.title}` }))),
      ]
    : []

  const mutation = useMutation({
    mutationFn: () => portalApi.submitRequest({
      requestType,
      title: title.trim(),
      description: description.trim() || undefined,
      mainProjectId: mainProjectId || undefined,
      refEntityType: refEntityType || undefined,
      refEntityId: refEntityId || undefined,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.portal.requests })
      // Admin side may also be open in another tab — refresh its badges too.
      qc.invalidateQueries({ queryKey: keys.clientRequests.all })
      qc.invalidateQueries({ queryKey: keys.clientRequests.pendingCount })
      toast.success('Request submitted')
      navigate('/portal/requests')
    },
    onError: () => toast.error('Failed to submit request'),
  })

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <button onClick={() => navigate('/portal/requests')} className="flex items-center gap-1.5 text-sm mb-4 hover:opacity-80 transition-colors" style={{ color: 'var(--text-muted)' }}>
          <ChevronLeft className="w-4 h-4" /> Back to requests
        </button>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Submit a Request</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Tell me what you need and I'll get back to you.</p>
      </div>

      <div className="space-y-4">
        {/* Type */}
        <div>
          <label className="text-xs font-medium block mb-2" style={{ color: 'var(--text-secondary)' }}>Request type</label>
          <div className="grid grid-cols-1 gap-2">
            {REQUEST_TYPES.map(t => (
              <button
                key={t.value}
                onClick={() => setRequestType(t.value)}
                className={cn('text-left rounded-lg border px-4 py-3 transition-colors', requestType === t.value ? '' : '')}
                style={{
                  borderColor: requestType === t.value ? 'var(--text-primary)' : 'var(--border-default)',
                  backgroundColor: requestType === t.value ? 'var(--bg-surface-hover)' : 'var(--bg-surface)',
                }}
              >
                <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{t.label}</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{t.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Title */}
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Title *</label>
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Brief summary of your request…"
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>

        {/* Description */}
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Details</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            rows={4}
            placeholder="Any additional context, deadline, or specifics…"
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>

        {/* Project */}
        {projects.length > 0 && (
          <div>
            <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Related project (optional)</label>
            <select
              value={mainProjectId}
              onChange={e => handleProjectChange(e.target.value)}
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              <option value="">No specific project</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        )}

        {/* Reference existing item */}
        {mainProjectId && refOptions.length > 0 && (
          <div>
            <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Reference existing item (optional)</label>
            <select
              value={refEntityId}
              onChange={e => {
                const selected = refOptions.find(o => o.id === e.target.value)
                setRefEntityId(e.target.value)
                setRefEntityType(selected?.type ?? '')
              }}
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            >
              <option value="">No specific item</option>
              {refOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            {refEntityId && (
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                This helps your manager understand the context of your request.
              </p>
            )}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            onClick={() => navigate('/portal/requests')}
            className="px-4 py-2.5 text-sm rounded-lg"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            Cancel
          </button>
          <button
            onClick={() => { if (!title.trim()) { toast.error('Title is required'); return } mutation.mutate() }}
            disabled={mutation.isPending}
            className="flex-1 px-4 py-2.5 text-sm font-medium rounded-lg disabled:opacity-60"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            {mutation.isPending ? 'Submitting…' : 'Submit Request'}
          </button>
        </div>
      </div>
    </div>
  )
}
