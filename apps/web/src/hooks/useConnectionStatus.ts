import { useEffect, useState, useSyncExternalStore } from 'react'
import { onlineManager, useQueryClient, useIsMutating } from '@tanstack/react-query'
import { apiUrl } from '@/lib/api'

/**
 * Connection status for the dual-DB (browser → API → Supabase) chain.
 *
 * Three terminal states surface to the UI:
 *   'live'        — browser online AND last /health probe succeeded.
 *                   Implies API + Supabase reachable (health runs SELECT 1).
 *   'offline'     — navigator.onLine === false. No internet at all.
 *                   Reads served from persisted cache; mutations queued.
 *   'unreachable' — browser online but /health failing.
 *                   API or Supabase down despite browser having internet.
 *
 * Plus a transitional 'checking' state while the first probe is in flight.
 *
 * The hook also returns `pendingMutations` (count of mutations that ran while
 * offline and are waiting to replay) so the UI can surface the queue size.
 */

export type ConnectionState = 'live' | 'offline' | 'unreachable' | 'checking'

interface UseConnectionStatusOptions {
  /** Health endpoint URL. */
  url?: string
  /** Probe interval when believed live (ms). */
  liveIntervalMs?: number
  /** Probe interval when degraded (ms) — faster, to detect recovery. */
  degradedIntervalMs?: number
}

// navigator.onLine subscribed via the official online/offline events. We
// route through TanStack's onlineManager so query/mutation pausing stays in
// lockstep with whatever the hook reports.
function subscribeOnline(cb: () => void) {
  return onlineManager.subscribe(() => cb())
}
function getOnlineSnapshot() {
  return onlineManager.isOnline()
}

export function useConnectionStatus(opts: UseConnectionStatusOptions = {}) {
  // Probe /api/v1/health (NOT plain /health). Same handler — runs
  // `prisma.$queryRaw SELECT 1` so a 200 proves browser → API → Supabase.
  // We avoid /health because Brave Shields / uBlock Origin / AdBlock all
  // block that pattern as a common tracking endpoint, producing
  // ERR_BLOCKED_BY_CLIENT in prod (silently, the page just shows "Server
  // down" forever). /api/v1/health isn't on any tracker list.
  const url = opts.url ?? apiUrl('/health')
  const liveIntervalMs = opts.liveIntervalMs ?? 30_000
  const degradedIntervalMs = opts.degradedIntervalMs ?? 5_000

  const browserOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true)
  const [serverOk, setServerOk] = useState<boolean | null>(null) // null = not yet probed
  const [lastChecked, setLastChecked] = useState<Date | null>(null)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  // Timestamp of the first failed probe in the current degraded streak.
  // Used by the UI to render a cold-start countdown — Render Free
  // hibernates idle services for ~30s on first wake. Cleared the moment
  // we go healthy again.
  const [unreachableSince, setUnreachableSince] = useState<number | null>(null)

  // Pending mutations = queued offline writes waiting to replay.
  const pendingMutations = useIsMutating({ predicate: m => m.state.status === 'pending' && m.state.isPaused })

  useEffect(() => {
    let cancelled = false

    async function probe() {
      if (!browserOnline) {
        // No network at all — skip the probe (it would just time out)
        setServerOk(null)
        return
      }
      const start = performance.now()
      try {
        const res = await fetch(url, {
          method: 'GET',
          credentials: 'include',
          // 8s timeout — covers the Render free-tier API (Oregon) talking to
          // Supabase (Mumbai) when the user is far from either. Health responses
          // are typically 1.5-3s; tighter timeouts gave false "Server down"
          // reports from geographically distant clients.
          signal: AbortSignal.timeout(8000),
        })
        if (cancelled) return
        setLatencyMs(Math.round(performance.now() - start))
        setLastChecked(new Date())
        setServerOk(res.ok)
        if (res.ok) setUnreachableSince(null)
        else setUnreachableSince(prev => prev ?? Date.now())
      } catch {
        if (cancelled) return
        setLatencyMs(null)
        setLastChecked(new Date())
        setServerOk(false)
        setUnreachableSince(prev => prev ?? Date.now())
      }
    }

    // Initial probe immediately, then schedule
    probe()
    const interval = serverOk === false ? degradedIntervalMs : liveIntervalMs
    const id = window.setInterval(probe, interval)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
    // serverOk in deps so we shorten the interval the moment we go degraded
  }, [url, browserOnline, serverOk, liveIntervalMs, degradedIntervalMs])

  let state: ConnectionState
  if (!browserOnline) state = 'offline'
  else if (serverOk === null) state = 'checking'
  else if (serverOk) state = 'live'
  else state = 'unreachable'

  return {
    state,
    browserOnline,
    serverOk,
    lastChecked,
    latencyMs,
    pendingMutations,
    unreachableSince,
  }
}

/**
 * One-time wiring: when the browser comes back online, ask TanStack to
 * resume any mutations that were paused while offline. The cache persister
 * stores them, so this also catches refresh-while-offline scenarios.
 */
export function useResumePausedMutationsOnReconnect() {
  const qc = useQueryClient()
  useEffect(() => {
    return onlineManager.subscribe(online => {
      if (online) {
        qc.resumePausedMutations().catch(() => { /* surfaced via per-mutation error handlers */ })
      }
    })
  }, [qc])
}
