/**
 * Realtime broadcaster.
 *
 * Subscribes to Supabase `postgres_changes` on every table we publish, and
 * fans incoming events out to each connected SSE client.
 *
 *   Supabase                           API                     Browser
 *   ────────                           ───                     ───────
 *   INSERT t1 ────postgres_changes──▶  broadcaster ──SSE──▶   useRealtime
 *                                          │                      │
 *                                          └─every connected─┐    └─invalidates
 *                                             SSE writer ───┘      query keys
 *
 * Why API-mediated (not direct from the browser to Supabase Realtime)?
 *   The frontend uses our custom session-cookie auth, not Supabase Auth.
 *   Going browser-direct would either require RLS-with-custom-claims work,
 *   or hand the anon key the ability to subscribe to all changes. Routing
 *   through the API piggybacks on the existing session auth, keeps
 *   service_role server-only, and lets us add per-user filtering later
 *   without touching the client.
 */

import ws from 'ws'
if (!globalThis.WebSocket) {
  globalThis.WebSocket = ws as any
}

import { createClient, type RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { env } from '../lib/env'

/** Tables the realtime broadcaster watches. Mirrors what's in the
 *  supabase_realtime publication; keep these in sync. Excludes sessions
 *  (sensitive) and audit_logs (no frontend view). */
export const REALTIME_TABLES = [
  'main_projects',
  'sub_projects',
  'tasks',
  'task_updates',
  'task_links',
  'meetings',
  'reports',
  'clients',
  'client_users',
  'client_requests',
  'calendar_inbox_items',
  'project_clients',
  'google_calendar_accounts',
  'entity_counters',
] as const

export type RealtimeTable = (typeof REALTIME_TABLES)[number]
export type RealtimeEvent =
  | { type: 'change'; table: RealtimeTable; op: 'INSERT' | 'UPDATE' | 'DELETE'; id: string | null; ts: number }
  | { type: 'hello'; clientId: string; ts: number }
  | { type: 'ping'; ts: number }

type Writer = (event: RealtimeEvent) => void

class RealtimeBroadcaster {
  private supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  private subscribers = new Map<string, Writer>()
  private channel: ReturnType<typeof this.supabase.channel> | null = null
  // Heartbeat ping keeps proxies/CDNs from killing idle SSE connections.
  private heartbeat: NodeJS.Timeout | null = null
  private startedAt = 0

  start() {
    if (this.channel) return
    this.startedAt = Date.now()
    const ch = this.supabase.channel('machine-realtime')
    for (const table of REALTIME_TABLES) {
      ch.on(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        'postgres_changes' as any,
        { event: '*', schema: 'public', table },
        (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
          this.broadcastChange(table, payload)
        },
      )
    }
    ch.subscribe(status => {
      // status is 'SUBSCRIBED' on success; logging only on join state changes
      // keeps logs quiet during the steady state.
      // eslint-disable-next-line no-console
      console.log(`[realtime] channel status: ${status}`)
    })
    this.channel = ch

    // Every 25s, push a ping to every subscriber. SSE clients also use this
    // as a liveness signal — if pings stop, the client reconnects.
    this.heartbeat = setInterval(() => {
      this.broadcast({ type: 'ping', ts: Date.now() })
    }, 25_000)
  }

  async stop() {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = null
    if (this.channel) {
      await this.supabase.removeChannel(this.channel)
      this.channel = null
    }
    for (const [, w] of this.subscribers) {
      // Best-effort; ignore errors from already-closed streams.
      try { w({ type: 'ping', ts: Date.now() }) } catch { /* noop */ }
    }
    this.subscribers.clear()
  }

  subscribe(writer: Writer): { id: string; close: () => void } {
    const id = crypto.randomUUID()
    this.subscribers.set(id, writer)
    writer({ type: 'hello', clientId: id, ts: Date.now() })
    return {
      id,
      close: () => { this.subscribers.delete(id) },
    }
  }

  stats() {
    return {
      running: this.channel !== null,
      startedAt: this.startedAt,
      subscriberCount: this.subscribers.size,
      tables: REALTIME_TABLES.length,
    }
  }

  private broadcastChange(
    table: RealtimeTable,
    payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
  ) {
    // `new`/`old` are present depending on op; extract id without leaking the
    // whole row to the browser (the browser will re-fetch through the normal
    // auth-gated API anyway — we just tell it what changed).
    const row = (payload.new ?? payload.old) as Record<string, unknown> | undefined
    const id = (row?.id as string | undefined) ?? null
    this.broadcast({
      type: 'change',
      table,
      op: payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE',
      id,
      ts: Date.now(),
    })
  }

  private broadcast(event: RealtimeEvent) {
    for (const [id, writer] of this.subscribers) {
      try {
        writer(event)
      } catch {
        // Writer threw — assume the connection is gone, drop the subscriber.
        this.subscribers.delete(id)
      }
    }
  }
}

export const realtimeBroadcaster = new RealtimeBroadcaster()
