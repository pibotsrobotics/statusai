/**
 * Settings routes — data management (export + wipe).
 *
 * Both endpoints are admin-only.
 *
 *   GET  /api/v1/settings/export
 *       Streams a JSON file containing every business-data table.
 *       Use as: <a href="/api/v1/settings/export">Export</a>
 *
 *   POST /api/v1/settings/wipe
 *       Wipes business data. Requires { confirmation } in body to match
 *       WIPE_CONFIRMATION_PHRASE exactly. Keeps users, sessions, Google
 *       Calendar account links, and entity counters so the admin doesn't
 *       get locked out and OAuth doesn't have to be redone.
 */

import type { FastifyInstance } from 'fastify'
import { prisma } from '../lib/prisma'
import { requireAdmin } from '../middleware/auth'
import { ForbiddenError, ValidationError } from '../lib/errors'

export const WIPE_CONFIRMATION_PHRASE = 'DELETE ALL DATA'

export async function settingsRoutes(app: FastifyInstance) {
  // ── GET /export — download a JSON dump of all business data ─────────────
  app.get('/export', { preHandler: requireAdmin }, async (req, reply) => {
    // Load everything in parallel. Order doesn't matter for the dump — Prisma
    // returns each table's rows independently.
    const [
      mainProjects,
      subProjects,
      tasks,
      taskUpdates,
      taskLinks,
      meetings,
      reports,
      clients,
      projectClients,
      clientRequests,
      calendarInboxItems,
      auditLogs,
    ] = await Promise.all([
      prisma.mainProject.findMany(),
      prisma.subProject.findMany(),
      prisma.task.findMany(),
      prisma.taskUpdate.findMany(),
      prisma.taskLink.findMany(),
      prisma.meeting.findMany(),
      prisma.report.findMany(),
      prisma.client.findMany(),
      prisma.projectClient.findMany(),
      prisma.clientRequest.findMany(),
      prisma.calendarInboxItem.findMany(),
      prisma.auditLog.findMany({ take: 5000, orderBy: { createdAt: 'desc' } }),
    ])

    const dump = {
      meta: {
        exportedAt: new Date().toISOString(),
        exportedBy: req.userId,
        version: 1,
        // Counts make it easy to diff/verify after import:
        counts: {
          mainProjects: mainProjects.length,
          subProjects: subProjects.length,
          tasks: tasks.length,
          taskUpdates: taskUpdates.length,
          taskLinks: taskLinks.length,
          meetings: meetings.length,
          reports: reports.length,
          clients: clients.length,
          projectClients: projectClients.length,
          clientRequests: clientRequests.length,
          calendarInboxItems: calendarInboxItems.length,
          auditLogs: auditLogs.length,
        },
      },
      // Business data
      mainProjects,
      subProjects,
      tasks,
      taskUpdates,
      taskLinks,
      meetings,
      reports,
      clients,
      projectClients,
      clientRequests,
      // Calendar (data, not auth — tokens are deliberately excluded)
      calendarInboxItems,
      // Audit trail (capped to last 5000 entries to keep file size sane)
      auditLogs,
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    reply
      .header('Content-Type', 'application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="machine-export-${timestamp}.json"`)
    return reply.send(dump)
  })

  // ── POST /wipe — wipe business data, gated by confirmation phrase ───────
  app.post('/wipe', { preHandler: requireAdmin }, async (req, reply) => {
    const body = req.body as { confirmation?: string } | undefined
    const confirmation = body?.confirmation ?? ''
    if (confirmation !== WIPE_CONFIRMATION_PHRASE) {
      throw new ForbiddenError(
        `Confirmation phrase mismatch. Type exactly: ${WIPE_CONFIRMATION_PHRASE}`,
      )
    }

    // Use a transaction so we either nuke everything or nothing.
    // Order matters: rows with foreign keys must go before what they reference.
    // Cascade rules cover most cases, but explicit deletion makes the wipe
    // robust against future schema changes.
    //
    // What this preserves (intentional):
    //   - All admin Users (role='admin') + their Sessions — never wiped under
    //     any circumstance. Hard guarantee: `role: 'client'` filter on the
    //     user delete and admin sessions are tied to admin users.
    //   - GoogleCalendarAccount — keep so OAuth doesn't have to be redone.
    //   - BackupLog — operational metadata, kept across handovers.
    //   - IdempotencyKey — request dedupe, harmless to keep.
    //
    // Everything else (business data, client accounts + their portal logins,
    // calendar inbox, audit log, entity counters) gets cleared.
    const summary = await prisma.$transaction(async (tx) => {
      const counts: Record<string, number> = {}

      const tables = [
        // Calendar inbox first (no other rows reference it)
        ['calendarInboxItem',  () => tx.calendarInboxItem.deleteMany({})],
        // Audit logs (no FK dependents)
        ['auditLog',           () => tx.auditLog.deleteMany({})],
        // Task graph
        ['taskUpdate',         () => tx.taskUpdate.deleteMany({})],
        ['taskLink',           () => tx.taskLink.deleteMany({})],
        // Client requests reference task/meeting/report — delete first
        ['clientRequest',      () => tx.clientRequest.deleteMany({})],
        ['task',               () => tx.task.deleteMany({})],
        ['meeting',            () => tx.meeting.deleteMany({})],
        ['report',             () => tx.report.deleteMany({})],
        ['projectClient',      () => tx.projectClient.deleteMany({})],
        // Sub-projects before main projects (FK)
        ['subProject',         () => tx.subProject.deleteMany({})],
        ['mainProject',        () => tx.mainProject.deleteMany({})],
        // Clients — the ClientUser row that links a Client to its portal User
        // cascades via onDelete: Cascade when the Client is removed.
        ['client',             () => tx.client.deleteMany({})],
        // Portal user accounts (role='client') from any previously-provisioned
        // portal logins. Their Sessions cascade via User → Session relation.
        // ADMIN USERS ARE NEVER TOUCHED — the WHERE clause is the hard guard.
        ['portalUser',         () => tx.user.deleteMany({ where: { role: 'client' } })],
        // Entity counters — reset so new entities start at -0001 again
        ['entityCounter',      () => tx.entityCounter.deleteMany({})],
      ] as const

      for (const [name, run] of tables) {
        const res = await run()
        counts[name] = res.count
      }

      return counts
    }, {
      // 15 sequential deleteMany calls over Supabase pgbouncer can comfortably
      // exceed Prisma's default 5s transaction window — bump both knobs.
      // `maxWait` = how long to wait for a connection from the pool before
      // giving up. `timeout` = how long the transaction itself may run.
      maxWait: 15_000,
      timeout: 60_000,
    })

    return reply.send({ data: { wiped: true, counts: summary } })
  })
}
