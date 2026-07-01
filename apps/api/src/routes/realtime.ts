/**
 * SSE endpoint that streams realtime change events to the browser.
 *
 *   GET /api/v1/realtime
 *
 * Each event is JSON encoded as `data: <json>\n\n`. Browsers' built-in
 * EventSource handles reconnection automatically, so the server just needs
 * to keep the connection alive (heartbeat ping every 25s, sent by the
 * broadcaster) and write events as they arrive.
 */

import type { FastifyInstance } from 'fastify'
import { requireAuth } from '../middleware/auth'
import { realtimeBroadcaster, type RealtimeEvent } from '../services/realtime'

export async function realtimeRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: requireAuth }, async (req, reply) => {
    // Set up the SSE stream. Disabling fastify's normal payload handling so
    // we own the response stream.
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Disable buffering on proxies (nginx, cloud LBs).
      'X-Accel-Buffering': 'no',
    })

    // Tiny helper to write an SSE event with a payload.
    const write = (event: RealtimeEvent) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)
    }

    const sub = realtimeBroadcaster.subscribe(write)

    // Clean up on disconnect.
    req.raw.on('close', () => {
      sub.close()
    })
    req.raw.on('error', () => {
      sub.close()
    })

    // Return a never-resolving promise so fastify keeps the response open.
    // Cleanup is done in the `close` handler above.
    return new Promise<void>(() => { /* held open */ })
  })

  // Tiny status endpoint for debugging.
  app.get('/status', { preHandler: requireAuth }, async () => {
    return { data: realtimeBroadcaster.stats() }
  })
}
