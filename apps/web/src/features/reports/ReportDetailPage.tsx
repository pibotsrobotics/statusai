import { useParams, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { usePageTitle } from '@/hooks/usePageTitle'
import { reportsApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { formatDate } from '@/lib/utils'
import { FileText } from 'lucide-react'
import { RefBadge } from '@/components/RefBadge'
import { BackButton } from '@/components/BackButton'
import { MarkdownRenderer } from '@/components/MarkdownRenderer'

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>()

  const { data, isLoading } = useQuery({
    queryKey: keys.reports.detail(id!),
    queryFn: () => reportsApi.get(id!),
    enabled: !!id,
  })
  usePageTitle(data?.data?.title ?? 'Report')

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={FileText} title="Report not found" />

  const r = data.data

  return (
    <div className="space-y-6 max-w-3xl">
      <BackButton to="/reports" />
      <div>
        <div className="flex items-center gap-3 flex-wrap text-sm" style={{ color: 'var(--text-muted)' }}>
          {r.mainProject && <span>{r.mainProject.name}</span>}
          {r.subProject && <><span>→</span><span>{r.subProject.name}</span></>}
          <span>{formatDate(r.createdAt)}</span>
        </div>
        <div className="flex items-center gap-2 mt-2">
          <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{r.title}</h1>
          <RefBadge refId={r.refId} size="sm" copyable />
        </div>
      </div>

      <div
        className="rounded-lg border p-6"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
      >
        <MarkdownRenderer content={r.body} />
      </div>
    </div>
  )
}
