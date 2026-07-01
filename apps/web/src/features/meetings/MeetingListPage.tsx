import { usePageTitle } from '@/hooks/usePageTitle'
import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { meetingsApi, mainProjectsApi, type Meeting } from '@/lib/api'
import { keys } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { SkeletonList } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { MeetingCreateEditDialog } from './MeetingCreateEditDialog'
import { Dialog } from '@/components/Dialog'
import { formatDate } from '@/lib/utils'
import { NotebookPen, Search, Plus } from 'lucide-react'
import { RefBadge } from '@/components/RefBadge'

export function MeetingListPage() {
  usePageTitle('Meetings')
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [mainProjectFilter, setMainProjectFilter] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const handleSearchChange = (val: string) => {
    setSearch(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedSearch(val), 300)
  }

  const { data: projectsData } = useQuery({
    queryKey: keys.mainProjects.list({}),
    queryFn: () => mainProjectsApi.list(),
  })

  const filters: Record<string, string | undefined> = {
    search: debouncedSearch || undefined,
    mainProjectId: mainProjectFilter || undefined,
  }

  const { data, isLoading } = useQuery({
    queryKey: keys.meetings.list(filters),
    queryFn: () => meetingsApi.list(filters),
  })

  const meetings = data?.data ?? []

  const handleCreateSuccess = (meeting: Meeting) => {
    setCreateOpen(false)
    navigate(`/meetings/${meeting.id}`)
  }

  return (
    <div className="space-y-5 pb-20 md:pb-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Meetings</h1>
        <button
          onClick={() => setCreateOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md transition-colors"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-4 h-4" />
          New Meeting
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          <input
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            placeholder="Search meetings…"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
        </div>
        <select
          value={mainProjectFilter}
          onChange={e => setMainProjectFilter(e.target.value)}
          className="text-sm rounded-lg border px-3 py-2 outline-none"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        >
          <option value="">All projects</option>
          {projectsData?.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {/* List */}
      {isLoading ? (
        <SkeletonList count={5} />
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title={debouncedSearch ? 'No meetings match' : 'Welcome to Meetings'}
          description={debouncedSearch
            ? 'Try a different search term.'
            : 'Log meeting notes, attendees, and action items — everything stays linked to its project.'}
          actionLabel={debouncedSearch ? undefined : 'New Meeting'}
          onAction={debouncedSearch ? undefined : () => setCreateOpen(true)}
        />
      ) : (
        <div className="space-y-2">
          {meetings.map(m => {
            const project = m.mainProject ?? m.subProject?.mainProject
            return (
              <button
                key={m.id}
                onClick={() => navigate(`/meetings/${m.id}`)}
                className="w-full text-left rounded-lg border px-4 py-3 flex items-start gap-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              >
                {/* Color bar */}
                {project && (
                  <div className="mt-0.5 flex-shrink-0">
                    <ColorDot colorTag={project.colorTag} />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{m.title}</p>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <RefBadge refId={m.refId} />
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {formatDate(m.meetingDate)}
                      </span>
                    </div>
                  </div>
                  {project && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {project.name}{m.subProject ? ` → ${m.subProject.name}` : ''}
                    </p>
                  )}
                  {m.attendees && (
                    <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      {m.attendees}
                    </p>
                  )}
                  {/* Snippet from search */}
                  {m.snippet && (
                    <p
                      className="text-xs mt-1 line-clamp-2"
                      style={{ color: 'var(--text-muted)' }}
                      dangerouslySetInnerHTML={{ __html: m.snippet }}
                    />
                  )}
                </div>
              </button>
            )
          })}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} title="New Meeting" size="lg">
        <MeetingCreateEditDialog
          onSuccess={handleCreateSuccess}
          onCancel={() => setCreateOpen(false)}
        />
      </Dialog>
    </div>
  )
}
