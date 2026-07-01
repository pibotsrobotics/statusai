import { useEffect, useState } from 'react'
import { useIsFetching } from '@tanstack/react-query'

/**
 * Returns true only when a TanStack Query fetch has been in flight for
 * longer than `delayMs`. Filters out fast background polls (sidebar badges,
 * inbox counts, backup status, etc. — usually <500ms) so they don't trigger
 * any "refreshing…" UX, while still surfacing real user-facing refetches
 * which take 2-3s on Render free tier + Supabase.
 *
 * Default delay is conservative: 800ms is comfortably above typical poll
 * latency and well below a normal navigation refetch.
 */
export function useSlowFetch(delayMs = 800): boolean {
  const fetching = useIsFetching({ fetchStatus: 'fetching' })
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (fetching === 0) {
      setSlow(false)
      return
    }
    const timer = setTimeout(() => setSlow(true), delayMs)
    return () => clearTimeout(timer)
  }, [fetching, delayMs])

  return slow
}
