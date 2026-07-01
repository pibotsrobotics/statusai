import { useSlowFetch } from '@/hooks/useSlowFetch'

/**
 * Thin top-of-viewport progress bar shown whenever a TanStack Query has been
 * fetching for more than ~800ms. Mirrors RouteProgress styling with an amber
 * tint so route loads (primary) and slow refetches (amber) stay visually
 * distinct. Reuses the `machine-route-progress` keyframe from styles/index.css.
 *
 * The delay filters out the fast background polls (sidebar pending-count,
 * inbox count, sync-error badge, backup status) so an idle browser doesn't
 * see the bar flicker every 30s.
 */
export function GlobalFetchProgress() {
  const isSlow = useSlowFetch()
  if (!isSlow) return null

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 2,
        zIndex: 9998,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          height: '100%',
          width: '40%',
          background:
            'linear-gradient(90deg, transparent, #f59e0b, transparent)',
          opacity: 0.7,
          animation: 'machine-route-progress 1.1s ease-in-out infinite',
        }}
      />
    </div>
  )
}
