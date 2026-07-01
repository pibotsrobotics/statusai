/**
 * Thin top-of-viewport progress bar shown while a route chunk is loading.
 * Used as the Suspense fallback in router.tsx. When sidebar hover-prefetch
 * has already warmed the chunk this is rarely visible — it's just a guard
 * against the blank-flash that `fallback={null}` produced before.
 */
export function RouteProgress() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 2,
        zIndex: 9999,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          height: '100%',
          width: '40%',
          background:
            'linear-gradient(90deg, transparent, var(--text-primary), transparent)',
          opacity: 0.7,
          animation: 'machine-route-progress 1.1s ease-in-out infinite',
        }}
      />
    </div>
  )
}
