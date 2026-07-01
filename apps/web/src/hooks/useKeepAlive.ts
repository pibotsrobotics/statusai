import { useEffect } from 'react'
import { apiUrl } from '@/lib/api'

/**
 * Keep-alive ping for free-tier hosts that hibernate idle servers
 * (Render Free spins down after ~15 minutes with no traffic). While the
 * user has a tab open AND is logged in AND the tab is visible, we fire a
 * lightweight request every 10 minutes to keep the API warm — so the next
 * real interaction doesn't pay the ~30s cold-start cost.
 *
 * Guards (each one matters):
 *
 *  - **Visibility**: skip pings when the tab is backgrounded. The 750
 *    free instance-hours/month limit means we shouldn't keep the API hot
 *    just because someone has a tab in another window.
 *  - **Authentication**: caller decides; we just expose an `enabled` flag.
 *    The hook only runs `apiUrl('/health')` calls when enabled, and that
 *    endpoint is cheap (SELECT 1).
 *  - **Idempotency**: a single `setInterval` per mount, cleared on unmount;
 *    visibility changes restart cleanly so backgrounded→foregrounded works.
 *
 * Endpoint: /api/v1/health — same one the connection-status hook probes.
 * It's already cheap and the only thing that can keep the *DB* connection
 * pool warm too (SELECT 1 hits Supabase).
 */

interface UseKeepAliveOptions {
  /** Master switch. Pass `false` to disable (e.g. user not logged in). */
  enabled: boolean
  /** Interval in ms. Render's free idle timeout is ~15 min; 10 min is a
   *  comfortable margin. */
  intervalMs?: number
}

export function useKeepAlive({ enabled, intervalMs = 10 * 60 * 1000 }: UseKeepAliveOptions) {
  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let intervalId: number | null = null

    const ping = () => {
      // Fire-and-forget. Failures are surfaced by the connection-status
      // pill already; no point doubling up the noise.
      if (document.visibilityState !== 'visible') return
      fetch(apiUrl('/health'), { credentials: 'include', method: 'GET' }).catch(() => {})
    }

    const start = () => {
      if (intervalId != null) return
      // Ping once on (re)start so we re-warm immediately when the tab
      // becomes visible after being backgrounded for a while.
      ping()
      intervalId = window.setInterval(ping, intervalMs)
    }

    const stop = () => {
      if (intervalId != null) {
        window.clearInterval(intervalId)
        intervalId = null
      }
    }

    const onVisibilityChange = () => {
      if (cancelled) return
      if (document.visibilityState === 'visible') start()
      else stop()
    }

    // Bootstrap based on current visibility, then react to changes.
    onVisibilityChange()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      cancelled = true
      stop()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, intervalMs])
}
