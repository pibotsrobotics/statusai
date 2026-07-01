import { useEffect, useRef } from 'react'
import { useQueryClient, onlineManager } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api'

/**
 * Dual-DB error handling — all the things that can go wrong with
 * Supabase-primary + offline-queue and how the UI reacts.
 *
 * What this covers:
 *
 * 1. **Online → offline transitions.** The connection-status hook already
 *    flips the UI; here we make sure no toast spam fires while offline.
 *    Errors that happen while offline are silenced (they'll be retried).
 *
 * 2. **Offline → online transitions.** When the browser reconnects, we:
 *      a) resume paused mutations (handled by useResumePausedMutationsOnReconnect)
 *      b) invalidate ALL queries so users see fresh data, not stale cache
 *      c) toast a confirmation once the queue drains.
 *
 * 3. **Mutation replay failures.** When a queued mutation replays and the
 *    server rejects it (409 stale write, 401 expired session, 422 validation
 *    drift), we classify and show an actionable toast.
 *
 * 4. **Database-down (API up, Supabase down).** Surfaced as 500 errors; we
 *    don't spam toasts — the connection banner is enough.
 */

interface ClassifiedError {
  category: 'auth-expired' | 'conflict' | 'validation' | 'rate-limit' | 'server' | 'network' | 'unknown'
  userMessage: string
  retriable: boolean
}

function classifyError(err: unknown): ClassifiedError {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return {
        category: 'auth-expired',
        userMessage: 'Your session expired. Please log in again.',
        retriable: false,
      }
    }
    if (err.status === 409) {
      return {
        category: 'conflict',
        userMessage: 'Someone else changed this item while you were offline. Reload to see the latest.',
        retriable: false,
      }
    }
    if (err.status === 422 || err.status === 400) {
      return {
        category: 'validation',
        userMessage: err.message || 'The change was rejected by the server.',
        retriable: false,
      }
    }
    if (err.status === 429) {
      return { category: 'rate-limit', userMessage: 'Too many requests — slow down.', retriable: true }
    }
    if (err.status >= 500) {
      return {
        category: 'server',
        userMessage: 'The server hit an error. We saved your change locally and will retry.',
        retriable: true,
      }
    }
  }
  // TypeError: Failed to fetch is the classic network-error shape.
  if (err instanceof TypeError) {
    return { category: 'network', userMessage: 'Network error.', retriable: true }
  }
  return { category: 'unknown', userMessage: (err as Error)?.message || 'Something went wrong.', retriable: false }
}

export function useDualDbErrorHandling() {
  const qc = useQueryClient()
  // Track whether we're currently online to suppress toast spam during offline
  // periods (every fetch fails offline, no point shouting about each one).
  const wasOnlineRef = useRef(onlineManager.isOnline())
  const draining = useRef(false)

  useEffect(() => {
    // Wire global mutation observer.
    const cache = qc.getMutationCache()
    const unsub = cache.subscribe(event => {
      if (event.type !== 'updated') return
      const mut = event.mutation
      if (mut.state.status === 'error' && mut.state.error) {
        // Skip toast when offline — the user already sees the banner, and
        // these are typically the same paused mutation re-erroring on retry.
        if (!onlineManager.isOnline()) return
        const c = classifyError(mut.state.error)
        if (c.category === 'auth-expired') {
          toast.error(c.userMessage, { id: 'auth-expired' })
          // Redirect handled by the api client's 401 path; just surface.
        } else if (c.category === 'conflict') {
          toast.warning(c.userMessage, {
            action: { label: 'Reload', onClick: () => qc.invalidateQueries() },
          })
        } else if (c.category === 'network' && mut.state.isPaused) {
          // Already paused — banner already says "queued"; no toast.
        } else if (c.category !== 'unknown') {
          toast.error(c.userMessage)
        }
      }
    })
    return () => unsub()
  }, [qc])

  useEffect(() => {
    // React to browser online/offline transitions at the network level.
    const unsub = onlineManager.subscribe(online => {
      const wasOnline = wasOnlineRef.current
      wasOnlineRef.current = online

      if (online && !wasOnline) {
        // Came back online. After resuming paused mutations (done by the
        // sibling hook), invalidate everything so the UI shows fresh data —
        // not the possibly-hours-old cache snapshot.
        draining.current = true
        qc.invalidateQueries()
          .then(() => {
            const pending = qc.getMutationCache().getAll().filter(m => m.state.isPaused).length
            if (pending === 0 && draining.current) {
              toast.success("You're back online — data refreshed.", { duration: 2500 })
            }
            draining.current = false
          })
          .catch(() => { draining.current = false })
      } else if (!online && wasOnline) {
        toast.info("You're offline. Changes will sync when you reconnect.", {
          id: 'went-offline',
          duration: 3500,
        })
      }
    })
    return () => unsub()
  }, [qc])
}
