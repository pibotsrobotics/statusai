import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, Link } from 'react-router-dom'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { clientRequestsApi, type ClientRequest } from '@/lib/api'
import { keys } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { formatDate, cn } from '@/lib/utils'
import { MessageSquare, ChevronDown, ChevronUp, Users, CheckSquare, ExternalLink, Calendar, FileText } from 'lucide-react'
import { toast } from 'sonner'

const STATUS_CONFIG: Record<string, { label: string; color: string; next: string[] }> = {
  pending:     { label: 'Pending',     color: '#f59e0b', next: ['accepted', 'in_progress', 'rejected'] },
  accepted:    { label: 'Accepted',    color: '#3b82f6', next: ['in_progress', 'completed', 'rejected'] },
  in_progress: { label: 'In Progress', color: '#8b5cf6', next: ['completed', 'rejected'] },
  completed:   { label: 'Completed',   color: '#10b981', next: [] },
  rejected:    { label: 'Declined',    color: '#ef4444', next: [] },
}

const TYPE_LABELS: Record<string, string> = {
  task: 'Task', meeting: 'Meeting', report: 'Report', question: 'Question', other: 'Other',
}

const ALL_STATUSES = ['all', 'pending', 'accepted', 'in_progress', 'completed', 'rejected']

function RequestRow({ req, onUpdate }: { req: ClientRequest; onUpdate: (id: string, body: any) => void }) {
  const [expanded, setExpanded] = useState(false)
  const [adminNotes, setAdminNotes] = useState(req.adminNotes ?? '')
  const cfg = STATUS_CONFIG[req.status] ?? STATUS_CONFIG.pending
  const linkedTask = (req as any).linkedTask
  const linkedMeeting = (req as any).linkedMeeting
  const linkedReport = (req as any).linkedReport

  return (
    <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      {/* Row header */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full text-left px-4 py-3 flex items-center gap-3"
      >
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: cfg.color }} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{req.title}</p>
            <span className="text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
              {TYPE_LABELS[req.requestType] ?? req.requestType}
            </span>
            {linkedTask && (
              <span className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: '#eff6ff', color: '#3b82f6' }}>
                <CheckSquare className="w-3 h-3" /> Task created
              </span>
            )}
            {linkedMeeting && (
              <span className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: '#f0fdf4', color: '#16a34a' }}>
                <Calendar className="w-3 h-3" /> Meeting created
              </span>
            )}
            {linkedReport && (
              <span className="flex items-center gap-1 text-xs px-1.5 py-0.5 rounded" style={{ backgroundColor: '#faf5ff', color: '#9333ea' }}>
                <FileText className="w-3 h-3" /> Report created
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
            <span className="text-xs font-medium" style={{ color: cfg.color }}>{cfg.label}</span>
            {req.client && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>· {req.client.name}{req.client.company && ` (${req.client.company})`}</span>}
            {req.mainProject && (
              <>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>·</span>
                <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  <ColorDot colorTag={req.mainProject.colorTag} />
                  {req.mainProject.name}
                </span>
              </>
            )}
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>· {formatDate(req.createdAt)}</span>
          </div>
        </div>

        {expanded ? <ChevronUp className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} /> : <ChevronDown className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />}
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t px-4 py-4 space-y-4" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-primary)' }}>
          {req.description && (
            <div>
              <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>Client message</p>
              <p className="text-sm" style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{req.description}</p>
            </div>
          )}

          {/* Linked task */}
          {linkedTask && (
            <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3" style={{ borderColor: '#bfdbfe', backgroundColor: '#eff6ff' }}>
              <CheckSquare className="w-4 h-4 flex-shrink-0" style={{ color: '#3b82f6' }} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium" style={{ color: '#1e40af' }}>Linked Task</p>
                <p className="text-sm truncate font-medium" style={{ color: '#1e3a8a' }}>{linkedTask.title}</p>
              </div>
              <StatusBadge status={linkedTask.status} />
              <Link
                to={`/tasks/${linkedTask.id}`}
                onClick={e => e.stopPropagation()}
                className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded"
                style={{ backgroundColor: '#3b82f6', color: '#fff' }}
              >
                <ExternalLink className="w-3 h-3" /> Open
              </Link>
            </div>
          )}

          {/* Linked Meeting */}
          {linkedMeeting && (
            <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3" style={{ borderColor: '#bbf7d0', backgroundColor: '#f0fdf4' }}>
              <Calendar className="w-4 h-4 flex-shrink-0" style={{ color: '#22c55e' }} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium" style={{ color: '#166534' }}>Linked Meeting</p>
                <p className="text-sm truncate font-medium" style={{ color: '#14532d' }}>{linkedMeeting.title}</p>
              </div>
              <span className="text-xs" style={{ color: '#16a34a' }}>{formatDate(linkedMeeting.meetingDate)}</span>
            </div>
          )}

          {/* Linked Report */}
          {linkedReport && (
            <div className="rounded-lg border px-3 py-2.5 flex items-center gap-3" style={{ borderColor: '#e9d5ff', backgroundColor: '#faf5ff' }}>
              <FileText className="w-4 h-4 flex-shrink-0" style={{ color: '#a855f7' }} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium" style={{ color: '#6b21a8' }}>Linked Report</p>
                <p className="text-sm truncate font-medium" style={{ color: '#581c87' }}>{linkedReport.title}</p>
              </div>
            </div>
          )}

          {!linkedTask && !linkedMeeting && !linkedReport && req.mainProject && ['accepted', 'in_progress'].includes(req.status) && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No item linked yet — accepting/progressing will create one automatically.</p>
          )}

          {!req.mainProject && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No project linked — assign a project to auto-create items when accepting.</p>
          )}

          <div>
            <p className="text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>Your response / notes</p>
            <textarea
              value={adminNotes}
              onChange={e => setAdminNotes(e.target.value)}
              rows={3}
              placeholder="Add a note or response for the client…"
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {cfg.next.length > 0 && cfg.next.map(nextStatus => {
              const nextCfg = STATUS_CONFIG[nextStatus]
              const hasLinkedEntity = linkedTask || linkedMeeting || linkedReport
              const willCreate = ['accepted', 'in_progress'].includes(nextStatus) && !hasLinkedEntity && req.mainProject && ['task', 'meeting', 'report'].includes(req.requestType)
              const createLabel = req.requestType === 'meeting' ? ' + Create Meeting' : req.requestType === 'report' ? ' + Create Report' : ' + Create Task'
              return (
                <button
                  key={nextStatus}
                  onClick={() => onUpdate(req.id, { status: nextStatus, adminNotes: adminNotes || undefined })}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg transition-colors"
                  style={{ backgroundColor: `${nextCfg.color}18`, color: nextCfg.color, border: `1px solid ${nextCfg.color}40` }}
                >
                  Mark as {nextCfg.label}
                  {willCreate && createLabel}
                </button>
              )
            })}

            <button
              onClick={() => onUpdate(req.id, { adminNotes })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg ml-auto"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
            >
              Save notes
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function ClientRequestsPage() {
  usePageTitle('Client Requests')
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState('all')

  const { data, isLoading } = useQuery({
    queryKey: keys.clientRequests.list(statusFilter !== 'all' ? { status: statusFilter } : undefined),
    queryFn: () => clientRequestsApi.list(statusFilter !== 'all' ? { status: statusFilter } : undefined),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) => clientRequestsApi.update(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.clientRequests.all })
      qc.invalidateQueries({ queryKey: keys.clientRequests.pendingCount })
      qc.invalidateQueries({ queryKey: keys.tasks.all })
      qc.invalidateQueries({ queryKey: keys.mainProjects.all })
      toast.success('Request updated')
    },
    onError: () => toast.error('Failed to update request'),
  })

  const requests: ClientRequest[] = data?.data ?? []

  const { data: allData } = useQuery({
    queryKey: keys.clientRequests.list(),
    queryFn: () => clientRequestsApi.list(),
  })
  const allRequests: ClientRequest[] = allData?.data ?? []
  const counts: Record<string, number> = { all: allRequests.length }
  for (const r of allRequests) counts[r.status] = (counts[r.status] ?? 0) + 1

  return (
    <div className="space-y-5 pb-20 md:pb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5" style={{ color: 'var(--text-muted)' }} />
          <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Client Requests</h1>
          {counts.pending > 0 && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full" style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>
              {counts.pending} pending
            </span>
          )}
        </div>
        <button
          onClick={() => navigate('/clients')}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg"
          style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}
        >
          <Users className="w-3.5 h-3.5" /> Manage Clients
        </button>
      </div>

      <div className="flex gap-1 flex-wrap">
        {ALL_STATUSES.map(s => {
          const cfg = s !== 'all' ? STATUS_CONFIG[s] : null
          const count = counts[s] ?? 0
          return (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={cn('px-2.5 py-1 text-xs rounded-full font-medium transition-colors capitalize')}
              style={statusFilter === s
                ? { backgroundColor: cfg?.color ?? 'var(--text-primary)', color: cfg ? '#fff' : 'var(--bg-primary)' }
                : { backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }
              }
            >
              {s === 'all' ? 'All' : STATUS_CONFIG[s]?.label ?? s}
              {count > 0 && ` ${count}`}
            </button>
          )
        })}
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="h-16 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />)}
        </div>
      ) : requests.length === 0 ? (
        <div className="text-center py-16" style={{ color: 'var(--text-muted)' }}>
          <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">
            {statusFilter === 'all' ? 'No client requests yet' : `No ${STATUS_CONFIG[statusFilter]?.label.toLowerCase() ?? statusFilter} requests`}
          </p>
          {statusFilter === 'all' && (
            <p className="text-xs mt-1">Requests submitted through the client portal will appear here.</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {requests.map(req => (
            <RequestRow
              key={req.id}
              req={req}
              onUpdate={(id, body) => updateMutation.mutate({ id, body })}
            />
          ))}
        </div>
      )}
    </div>
  )
}
