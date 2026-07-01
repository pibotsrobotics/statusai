import type { FastifyInstance } from 'fastify'
import { requireAdmin } from '../middleware/auth'
import { prisma } from '../lib/prisma'

// Read-only listing of backup_log rows. Writes come exclusively from the Pi
// script via direct psql — we never expose a POST/PATCH here because we don't
// want anyone to be able to forge a "success" row through the web app.
export async function backupRoutes(app: FastifyInstance) {
  // GET /api/v1/backups?limit=90
  app.get('/', { preHandler: requireAdmin }, async (req, reply) => {
    const q = req.query as { limit?: string }
    const limit = Math.min(Math.max(parseInt(q.limit ?? '90', 10) || 90, 1), 500)

    const rows = await prisma.backupLog.findMany({
      orderBy: { startedAt: 'desc' },
      take: limit,
    })

    // Latest successful run drives the green/amber/red banner on the UI.
    const latestSuccess = rows.find(r => r.status === 'success') ?? null

    return reply.send({
      data: rows,
      meta: {
        total: rows.length,
        latestSuccessAt: latestSuccess?.finishedAt ?? latestSuccess?.startedAt ?? null,
      },
    })
  })

  // GET /api/v1/backups/status — PUBLIC, returns aggregate health only.
  //
  // Safe to expose without auth: no row contents, no emails, no project names
  // — just a single status word and a timestamp. Intended for external
  // dashboards (Glance, Uptime Kuma, etc.). Same green/amber/red bucket math
  // as the Settings → Backups banner so the dashboard matches the UI.
  app.get('/status', async (_req, reply) => {
    const latest = await prisma.backupLog.findFirst({
      where: { status: 'success' },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true, finishedAt: true, durationMs: true },
    })

    if (!latest) {
      return reply.send({
        status: 'missing',
        latestSuccessAt: null,
        hoursAgo: null,
        lastDurationMs: null,
      })
    }

    const lastTs = (latest.finishedAt ?? latest.startedAt).getTime()
    const hoursAgo = (Date.now() - lastTs) / 3_600_000
    const state =
      hoursAgo < 30 ? 'healthy' :
      hoursAgo < 72 ? 'stale'  :
                      'critical'

    return reply.send({
      status: state,
      latestSuccessAt: new Date(lastTs).toISOString(),
      hoursAgo: Math.round(hoursAgo * 10) / 10,
      lastDurationMs: latest.durationMs ?? null,
    })
  })
}
