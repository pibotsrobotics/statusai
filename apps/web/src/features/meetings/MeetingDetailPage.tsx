import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePageTitle } from '@/hooks/usePageTitle'
import { meetingsApi } from '@/lib/api'
import { keys, invalidateMeetingRelatedCaches } from '@/lib/query'
import { MarkdownRenderer } from '@/components/MarkdownRenderer'
import { ColorDot } from '@/components/ColorDot'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { Dialog } from '@/components/Dialog'
import { MeetingCreateEditDialog } from './MeetingCreateEditDialog'
import { formatDate, formatRelative } from '@/lib/utils'
import { toast } from 'sonner'
import { NotebookPen, Calendar, Users, Pencil, Archive } from 'lucide-react'
import { BackButton } from '@/components/BackButton'
import { RefBadge } from '@/components/RefBadge'
import type { Meeting } from '@/lib/api'

export function MeetingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.meetings.detail(id!),
    queryFn: () => meetingsApi.get(id!),
    enabled: !!id,
  })

  const archiveMutation = useMutation({
    mutationFn: () => meetingsApi.archive(id!),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: keys.meetings.detail(id!) })
      const previous = qc.getQueryData(keys.meetings.detail(id!))
      qc.setQueryData(keys.meetings.detail(id!), (old: any) =>
        old ? { ...old, data: { ...old.data, archivedAt: new Date().toISOString() } } : old
      )
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.meetings.detail(id!), ctx.previous)
      toast.error('Failed to archive meeting')
    },
    onSuccess: () => {
      const title = data?.data?.title ?? 'Meeting'
      toast.success(`Archived "${title}"`, {
        action: {
          label: 'Undo',
          onClick: () => meetingsApi.restore(id!)
            .then(() => {
              toast.success(`Restored "${title}"`)
              invalidateMeetingRelatedCaches(qc)
              navigate(`/meetings/${id}`)
            })
            .catch(() => toast.error('Failed to undo archive')),
        },
      })
      navigate('/meetings')
    },
    onSettled: () => {
      invalidateMeetingRelatedCaches(qc)
    },
  })

  usePageTitle(data?.data?.title ?? 'Meeting')

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={NotebookPen} title="Meeting not found" />

  const meeting = data.data
  const project = meeting.mainProject ?? meeting.subProject?.mainProject
  const colorTag = project?.colorTag ?? 'zinc'

  const handleEditSuccess = (updated: Meeting) => {
    setEditOpen(false)
    qc.invalidateQueries({ queryKey: keys.meetings.detail(id!) })
    qc.invalidateQueries({ queryKey: keys.meetings.all })
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <BackButton to="/meetings" />
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
        <Link to="/meetings" style={{ color: 'var(--text-secondary)' }} className="hover:underline">Meetings</Link>
        <span>/</span>
        {project && (
          <>
            <ColorDot colorTag={colorTag} />
            <Link
              to={meeting.mainProjectId ? `/projects/${meeting.mainProjectId}` : `/projects/${meeting.subProject?.mainProject?.id ?? ''}`}
              className="hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              {project.name}
            </Link>
            {meeting.subProject && (
              <>
                <span>→</span>
                <span style={{ color: 'var(--text-secondary)' }}>{meeting.subProject.name}</span>
              </>
            )}
          </>
        )}
      </div>

      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{meeting.title}</h1>
            <RefBadge refId={meeting.refId} size="sm" copyable />
            {(meeting as any).syncStatus && (meeting as any).syncStatus !== 'local' && (
              <span className="text-xs px-2 py-0.5 rounded-full flex-shrink-0" style={{
                backgroundColor: (meeting as any).syncStatus === 'synced' ? '#f0fdf4' : (meeting as any).syncStatus === 'error' ? '#fef2f2' : '#fefce8',
                color: (meeting as any).syncStatus === 'synced' ? '#15803d' : (meeting as any).syncStatus === 'error' ? '#dc2626' : '#92400e',
              }}>
                {(meeting as any).syncStatus === 'synced' ? '✓ Synced to Google' : (meeting as any).syncStatus === 'error' ? `⚠ Sync error: ${(meeting as any).syncError ?? 'unknown'}` : '⏳ Syncing…'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setEditOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
            <button
              onClick={() => {
                if (confirm('Archive this meeting?')) archiveMutation.mutate()
              }}
              disabled={archiveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}
            >
              <Archive className="w-3.5 h-3.5" />
              Archive
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <span className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
            {formatDate(meeting.meetingDate)}
          </span>
          {meeting.attendees && (
            <span className="flex items-center gap-1.5">
              <Users className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
              {meeting.attendees}
            </span>
          )}
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Added {formatRelative(meeting.createdAt)}
          </span>
        </div>
      </div>

      {/* Content */}
      <div
        className="rounded-lg border p-5"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
      >
        {meeting.content ? (
          <MarkdownRenderer content={meeting.content} />
        ) : (
          <p className="text-sm italic" style={{ color: 'var(--text-muted)' }}>No notes recorded.</p>
        )}
      </div>

      {/* Edit dialog */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} title="Edit Meeting" size="lg">
        <MeetingCreateEditDialog
          meeting={meeting}
          onSuccess={handleEditSuccess}
          onCancel={() => setEditOpen(false)}
        />
      </Dialog>
    </div>
  )
}
