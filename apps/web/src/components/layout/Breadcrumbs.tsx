import { Link, useMatches } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

interface BreadcrumbMatch {
  handle?: { crumb?: (data: unknown) => string }
  data?: unknown
  pathname: string
}

export function Breadcrumbs() {
  const matches = useMatches() as BreadcrumbMatch[]
  const allCrumbs = matches
    .filter(m => m.handle?.crumb)
    .map(m => ({ label: m.handle!.crumb!(m.data), path: m.pathname }))

  if (allCrumbs.length <= 1) return null

  // On mobile show only last 2 crumbs; on desktop show all
  return (
    <nav className="flex items-center gap-1 text-sm overflow-hidden">
      {/* Mobile: last 2 crumbs only */}
      <span className="flex md:hidden items-center gap-1 min-w-0">
        {allCrumbs.length > 2 && (
          <>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>…</span>
            <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
          </>
        )}
        {allCrumbs.slice(-2).map((crumb, i, arr) => (
          <span key={crumb.path} className="flex items-center gap-1 min-w-0">
            {i > 0 && <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />}
            {i < arr.length - 1 ? (
              <Link to={crumb.path} className="truncate max-w-[80px] hover:underline" style={{ color: 'var(--text-secondary)' }}>
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate max-w-[120px] font-medium" style={{ color: 'var(--text-primary)' }}>
                {crumb.label}
              </span>
            )}
          </span>
        ))}
      </span>

      {/* Desktop: all crumbs */}
      <span className="hidden md:flex items-center gap-1 min-w-0">
        {allCrumbs.map((crumb, i) => (
          <span key={crumb.path} className="flex items-center gap-1 min-w-0">
            {i > 0 && <ChevronRight className="w-3 h-3 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />}
            {i < allCrumbs.length - 1 ? (
              <Link to={crumb.path} className="truncate hover:underline transition-colors" style={{ color: 'var(--text-secondary)' }}>
                {crumb.label}
              </Link>
            ) : (
              <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                {crumb.label}
              </span>
            )}
          </span>
        ))}
      </span>
    </nav>
  )
}
