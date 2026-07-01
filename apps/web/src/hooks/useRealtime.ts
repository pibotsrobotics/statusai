import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { keys } from '@/lib/query'
import { apiUrl } from '@/lib/api'

/**
 * Listen to the API's SSE channel and invalidate matching React Query keys
 * when underlying tables change in Supabase.
 *
 * Browser → /api/v1/realtime (SSE) ← API ← Supabase postgres_changes
 *
 * EventSource handles reconnection on its own (exponential backoff), so this
 * hook stays minimal. The `connected` state surfaces the channel health to
 * the connection-status indicator so the user can tell "Live (cached only)"
 * vs "Live (realtime active)" at a glance.
 */

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected'

type RealtimeServerEvent =
  | { type: 'change'; table: string; op: 'INSERT' | 'UPDATE' | 'DELETE'; id: string | null; ts: number }
  | { type: 'hello'; clientId: string; ts: number }
  | { type: 'ping'; ts: number }

/**
 * Map a changed table name to the query keys we should invalidate.
 * Most pages compose multiple keys; we cast a wide net rather than a narrow
 * one — invalidation is cheap, missing a relevant key means staleness.
 *
 * Keep this map roughly in sync with `keys` in lib/query.ts. When you add a
 * new feature with new query keys, add the relevant invalidation here.
 */
function invalidationsForTable(table: string): readonly (readonly unknown[])[] {
  switch (table) {
    case 'main_projects':
      return [keys.mainProjects.all, keys.dashboard, keys.search('')]
    case 'sub_projects':
      return [keys.subProjects.all, keys.mainProjects.all, keys.dashboard]
    case 'tasks':
      return [keys.tasks.all, keys.dashboard, keys.mainProjects.all, keys.subProjects.all]
    case 'task_updates':
      return [keys.tasks.all]
    case 'task_links':
      return [keys.tasks.all]
    case 'meetings':
      return [keys.meetings.all, keys.dashboard, keys.mainProjects.all, keys.subProjects.all]
    case 'reports':
      return [keys.reports.all, keys.dashboard, keys.mainProjects.all, keys.subProjects.all]
    case 'clients':
      return [keys.clients.all, keys.mainProjects.all, keys.subProjects.all]
    case 'client_users':
      return [keys.clients.all]
    case 'client_requests':
      return [keys.clientRequests.all, keys.clientRequests.pendingCount, keys.dashboard]
    case 'calendar_inbox_items':
      return [keys.calendar.account, keys.calendar.inboxCount, ['calendar', 'inbox']]
    case 'project_clients':
      return [keys.mainProjects.all, keys.subProjects.all, keys.clients.all]
    case 'google_calendar_accounts':
      return [keys.calendar.account]
    case 'entity_counters':
      return [] // No frontend view — server-only sequence.
    default:
      return []
  }
}

export function useRealtime() {
  const qc = useQueryClient()
  const [status, setStatus] = useState<RealtimeStatus>('connecting')
  const [lastEventAt, setLastEventAt] = useState<number | null>(null)
  const esRef = useRef<EventSource | null>(null)

  useEffect(() => {
    // Real-time SSE is disabled for Vercel deployment due to serverless constraints.
    setStatus('disconnected')
  }, [qc])

  return { status, lastEventAt }
}
