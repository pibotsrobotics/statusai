import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { reportsApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { EmptyState } from '@/components/EmptyState'
import { SkeletonList } from '@/components/skeletons'
import { formatDate } from '@/lib/utils'
import { FileText, Plus, Calendar } from 'lucide-react'
import { usePageTitle } from '@/hooks/usePageTitle'
import { RefBadge } from '@/components/RefBadge'

export function ReportListPage() {
  usePageTitle('Reports')
  const navigate = useNavigate()

  const { data, isLoading } = useQuery({
    queryKey: keys.reports.list({}),
    queryFn: () => reportsApi.list(),
  })

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Reports</h1>
        <button onClick={() => navigate('/reports/new')} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
          <Plus className="w-4 h-4" /> New Report
        </button>
      </div>

      {isLoading ? <SkeletonList /> : !data?.data.length ? (
        <EmptyState
          icon={FileText}
          title="Welcome to Reports"
          description="Capture project updates, client recaps, or status summaries — anything worth saving for later."
          actionLabel="New Report"
          onAction={() => navigate('/reports/new')}
        />
      ) : (
        <div className="space-y-2">
          {data.data.map(r => (
            <button
              key={r.id}
              onClick={() => navigate(`/reports/${r.id}`)}
              className="w-full text-left rounded-lg border px-4 py-3 transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{r.title}</p>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <RefBadge refId={r.refId} />
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatDate(r.createdAt)}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                {r.mainProject && (
                  <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{r.mainProject.name}</span>
                )}
                {(r.periodStart || r.periodEnd) && (
                  <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                    <Calendar className="w-3 h-3" />
                    {r.periodStart ? formatDate(r.periodStart) : '—'}
                    {' → '}
                    {r.periodEnd ? formatDate(r.periodEnd) : '—'}
                  </span>
                )}
              </div>
              {r.body && (
                <p className="text-xs mt-2 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                  {r.body.replace(/[#*>`_\[\]]/g, '').slice(0, 160)}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
