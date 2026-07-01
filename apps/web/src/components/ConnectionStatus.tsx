import { useEffect, useState } from 'react'
import { Cloud, CloudOff, AlertTriangle, Loader2 } from 'lucide-react'
import { useConnectionStatus, type ConnectionState } from '@/hooks/useConnectionStatus'
import { useSlowFetch } from '@/hooks/useSlowFetch'

// Render Free hibernates after ~15 min idle and takes ~30s to wake on the
// next request. When the pill flips unreachable, if it's been less than
// COLD_START_WINDOW_MS, we treat it as a probable cold start and show a
// gentle countdown ("Server waking up: ~24s") instead of an alarming
// "Server unreachable." After the window, we assume it's a real outage.
const COLD_START_WINDOW_MS = 40_000

interface StateMeta {
  label: string
  fullLabel: string
  bg: string
  fg: string
  icon: typeof Cloud
  tooltip: (latency: number | null, pending: number) => string
}

const META: Record<ConnectionState, StateMeta> = {
  live: {
    label: 'Live',
    fullLabel: 'Live (Supabase)',
    bg: '#dcfce7',  // green-100
    fg: '#15803d',  // green-700
    icon: Cloud,
    tooltip: latency =>
      `Connected to Supabase via the API.${latency != null ? ` Health probe ${latency}ms.` : ''}`,
  },
  offline: {
    label: 'Offline',
    fullLabel: 'Offline (cached)',
    bg: '#fef3c7',  // amber-100
    fg: '#a16207',  // amber-700
    icon: CloudOff,
    tooltip: (_, pending) =>
      `No internet. Showing cached data.${pending > 0 ? ` ${pending} change${pending === 1 ? '' : 's'} queued — will sync when back online.` : ''}`,
  },
  unreachable: {
    label: 'Server down',
    fullLabel: 'Server unreachable',
    bg: '#fee2e2',  // red-100
    fg: '#b91c1c',  // red-700
    icon: AlertTriangle,
    tooltip: () =>
      `Internet OK, but the API/Supabase is not responding. Retrying every 5s.`,
  },
  checking: {
    label: 'Checking…',
    fullLabel: 'Checking connection…',
    bg: '#f1f5f9',  // slate-100
    fg: '#475569',  // slate-600
    icon: Loader2,
    tooltip: () => 'Probing API health…',
  },
}

/**
 * Compact pill for the TopBar. Always visible so the user can tell at a
 * glance whether they're hitting Supabase or running on cached data.
 */
export function ConnectionStatusPill() {
  const { state, latencyMs, pendingMutations, unreachableSince } = useConnectionStatus()
  // useSlowFetch returns true only when a fetch has been in flight >800ms,
  // which filters out fast background polls (sidebar pending-count, inbox
  // count, sync-error badge, backup status) so the pill doesn't flicker
  // every 30s when the user is idle.
  const isSlowFetching = useSlowFetch()
  const meta = META[state]

  // Cold-start re-label: during the first ~40s of being unreachable, treat
  // it as a likely Render-Free wake-up (much nicer than "Server down").
  const inColdWindow =
    state === 'unreachable' &&
    unreachableSince != null &&
    Date.now() - unreachableSince < 40_000

  // While live, if a fetch has been running long enough that the user is
  // likely waiting (>800ms), surface a soft amber "Refreshing…" pill with a
  // spinner. Fast polls don't trigger this.
  const isRefreshing = state === 'live' && isSlowFetching

  const Icon = isRefreshing ? Loader2 : meta.icon
  const label = inColdWindow
    ? 'Waking up…'
    : isRefreshing
      ? 'Refreshing…'
      : meta.label
  const bg = inColdWindow
    ? '#fef3c7'
    : isRefreshing
      ? '#fef3c7' // amber-100
      : meta.bg
  const fg = inColdWindow
    ? '#92400e'
    : isRefreshing
      ? '#92400e' // amber-800
      : meta.fg
  const tooltip = inColdWindow
    ? 'Render free-tier server hibernated. Waking up — usually ~30 seconds.'
    : isRefreshing
      ? `Refreshing data in the background…${latencyMs != null ? ` Health probe ${latencyMs}ms.` : ''}`
      : meta.tooltip(latencyMs, pendingMutations)

  return (
    <span
      title={tooltip}
      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium select-none"
      style={{ backgroundColor: bg, color: fg }}
      data-connection-state={state}
    >
      <Icon className={`w-3 h-3 ${state === 'checking' || inColdWindow || isRefreshing ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">{label}</span>
      {pendingMutations > 0 && (
        <span className="ml-0.5 px-1 rounded text-[10px] font-semibold"
          style={{ backgroundColor: meta.fg, color: meta.bg }}>
          {pendingMutations}
        </span>
      )}
    </span>
  )
}

/**
 * Prominent banner for the Dashboard. Only renders when the state is NOT
 * 'live' — when everything's fine, nothing distracts the user. When
 * something's wrong (offline / server down) or work is queued, it surfaces
 * loudly.
 */
export function ConnectionStatusBanner() {
  const { state, lastChecked, latencyMs, pendingMutations, unreachableSince } = useConnectionStatus()

  // 1Hz tick so the cold-start countdown counts down smoothly. Only runs
  // while we're actively unreachable AND within the cold-start window —
  // outside that, no extra renders.
  const [, forceTick] = useState(0)
  const inColdWindow =
    state === 'unreachable' &&
    unreachableSince != null &&
    Date.now() - unreachableSince < COLD_START_WINDOW_MS
  useEffect(() => {
    if (!inColdWindow) return
    const id = window.setInterval(() => forceTick(t => t + 1), 1000)
    return () => window.clearInterval(id)
  }, [inColdWindow])

  // When everything's healthy AND no queued work, render nothing — the
  // TopBar pill is enough. The banner only earns its space during incidents.
  if (state === 'live' && pendingMutations === 0) return null
  if (state === 'checking') return null

  const meta = META[state]
  const Icon = meta.icon

  // Special-case 'live' WITH queue still draining (rare but real moment):
  // show a softer banner to confirm the queue is being processed.
  const isDraining = state === 'live' && pendingMutations > 0

  // Cold-start treatment: switch palette + message to something
  // reassuring rather than alarming, and surface a live countdown.
  const isColdStart = inColdWindow
  const coldRemainingSec = unreachableSince != null
    ? Math.max(0, Math.ceil((COLD_START_WINDOW_MS - (Date.now() - unreachableSince)) / 1000))
    : 0

  const palette = isColdStart
    ? { bg: '#fef3c7', border: '#f59e0b', fg: '#92400e' }  // amber — informative, not alarming
    : isDraining
      ? { bg: '#dbeafe', border: '#93c5fd', fg: '#1e40af' } // blue — recovering
      : { bg: meta.bg, border: meta.fg, fg: meta.fg }       // state's own colors

  return (
    <div
      className="rounded-lg border px-3 py-2 flex items-center gap-2 text-sm"
      style={{ backgroundColor: palette.bg, borderColor: palette.border, color: palette.fg }}
      role="status"
    >
      <Icon className={`w-4 h-4 flex-shrink-0 ${state === 'checking' || isColdStart ? 'animate-spin' : ''}`} />
      <div className="flex-1 min-w-0">
        <p className="font-medium">
          {isColdStart
            ? `Server waking up — ~${coldRemainingSec}s`
            : isDraining
              ? `Reconnected — syncing ${pendingMutations} pending change${pendingMutations === 1 ? '' : 's'}…`
              : meta.fullLabel}
        </p>
        <p className="text-xs opacity-80">
          {isColdStart && (
            `Render free-tier services hibernate after 15 min idle. First request after wakes the server (~30s). Your data will load momentarily.`
          )}
          {!isColdStart && state === 'offline' && (
            pendingMutations > 0
              ? `${pendingMutations} change${pendingMutations === 1 ? '' : 's'} will sync when you're back online.`
              : 'Reads served from cache. New changes will queue and sync automatically.'
          )}
          {!isColdStart && state === 'unreachable' && (
            `Retrying every 5s. ${lastChecked ? `Last check: ${lastChecked.toLocaleTimeString()}.` : ''}`
          )}
          {isDraining && latencyMs != null && `Supabase reachable (${latencyMs}ms).`}
        </p>
      </div>
    </div>
  )
}
