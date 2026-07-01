import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { portalApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { ColorDot } from '@/components/ColorDot'
import { StatusBadge } from '@/components/StatusBadge'
import { formatDate } from '@/lib/utils'
import { FolderOpen, Layers, ChevronRight } from 'lucide-react'
import { usePageTitle } from '@/hooks/usePageTitle'

export function PortalProjectsPage() {
  usePageTitle('My Projects')
  const navigate = useNavigate()

  const { data, isLoading } = useQuery({
    queryKey: keys.portal.projects,
    queryFn: () => portalApi.projects(),
  })

  const projects: any[] = data?.data ?? []

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 rounded animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
        {[...Array(3)].map((_, i) => (
          <div key={i} className="h-24 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Your Projects</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          Projects you are linked to. Click any project to view details.
        </p>
      </div>

      {projects.length === 0 ? (
        <div className="text-center py-20 rounded-xl border border-dashed" style={{ borderColor: 'var(--border-default)' }}>
          <FolderOpen className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>No projects yet</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>You'll see projects here once they're shared with you.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {projects.map(p => (
            <button
              key={p.id}
              onClick={() => navigate(`/portal/projects/${p.id}`)}
              className="w-full text-left rounded-xl border p-5 flex items-start gap-4 transition-all hover:shadow-sm hover:border-zinc-300 dark:hover:border-zinc-600"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            >
              <ColorDot colorTag={p.colorTag} className="mt-0.5 w-3 h-3 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{p.name}</p>
                  <StatusBadge status={p.status} />
                </div>
                {p.subProjects && p.subProjects.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap mt-1.5">
                    <Layers className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                    {p.subProjects.slice(0, 3).map((s: any) => (
                      <span key={s.id} className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {s.name}
                        {p.subProjects.indexOf(s) < p.subProjects.length - 1 && p.subProjects.indexOf(s) < 2 && ' · '}
                      </span>
                    ))}
                    {p.subProjects.length > 3 && (
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>+{p.subProjects.length - 3} more</span>
                    )}
                  </div>
                )}
                <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>Updated {formatDate(p.updatedAt)}</p>
              </div>
              <ChevronRight className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
