/**
 * purge.ts — Hard-delete records that have been soft-deleted for > 30 days.
 *
 * Entities purged: MainProject, SubProject, Task, Client, Meeting
 * Each purge writes an AuditLog entry with action: 'hard_delete' and the
 * final state in before_json before removing the record.
 * All operations run in a transaction per entity type batch.
 *
 * Usage:
 *   pnpm db:purge
 *   DATABASE_URL="file:/path/to/data.db" pnpm db:purge
 *   DRY_RUN=1 pnpm db:purge     ← prints what would be purged, deletes nothing
 */

import path from 'path'

// Set DATABASE_URL before importing Prisma
process.env.DATABASE_URL ??= `file:${path.resolve(__dirname, '../../../data.db')}`

// Use the Prisma client generated specifically for this package
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — monorepo path
import { PrismaClient } from '../node_modules/.prisma/client/default.js'

const prisma = new PrismaClient()
const DRY_RUN = process.env.DRY_RUN === '1'
const THIRTY_DAYS_AGO = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

function log(msg: string) { console.log(`[purge] ${msg}`) }

// Write a hard_delete audit log entry in a transaction context
async function writeHardDeleteAudit(
  tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>,
  entityType: string,
  entityId: string,
  entityName: string | null,
  beforeJson: string
) {
  await (tx as any).auditLog.create({
    data: {
      entityType,
      entityId,
      entityName,
      action: 'hard_delete',
      beforeJson,
    },
  })
}

async function main() {
  log(DRY_RUN ? 'DRY RUN — nothing will be deleted' : 'Starting purge of records deleted > 30 days ago')
  log(`Cutoff date: ${THIRTY_DAYS_AGO.toISOString()}`)
  log('')

  let totalPurged = 0

  // ── Tasks ─────────────────────────────────────────────────────────────────
  const tasks = await prisma.task.findMany({
    where: { deletedAt: { lt: THIRTY_DAYS_AGO } },
    select: { id: true, title: true, deletedAt: true },
  })
  log(`Tasks to purge: ${tasks.length}`)
  if (tasks.length > 0 && !DRY_RUN) {
    await prisma.$transaction(async tx => {
      for (const t of tasks) {
        await writeHardDeleteAudit(tx, 'Task', t.id, t.title, JSON.stringify(t))
        await (tx as any).task.delete({ where: { id: t.id } })
        log(`  Purged Task: ${t.id} "${t.title}"`)
      }
    })
    totalPurged += tasks.length
  } else {
    tasks.forEach(t => log(`  [dry] Would purge Task: ${t.id} "${t.title}"`))
  }

  // ── SubProjects ───────────────────────────────────────────────────────────
  const subProjects = await prisma.subProject.findMany({
    where: { deletedAt: { lt: THIRTY_DAYS_AGO } },
    select: { id: true, name: true, deletedAt: true, mainProjectId: true },
  })
  log(`Sub-projects to purge: ${subProjects.length}`)
  if (subProjects.length > 0 && !DRY_RUN) {
    await prisma.$transaction(async tx => {
      for (const sp of subProjects) {
        await writeHardDeleteAudit(tx, 'SubProject', sp.id, sp.name, JSON.stringify(sp))
        await (tx as any).subProject.delete({ where: { id: sp.id } })
        log(`  Purged SubProject: ${sp.id} "${sp.name}"`)
      }
    })
    totalPurged += subProjects.length
  } else {
    subProjects.forEach(sp => log(`  [dry] Would purge SubProject: ${sp.id} "${sp.name}"`))
  }

  // ── MainProjects ──────────────────────────────────────────────────────────
  const mainProjects = await prisma.mainProject.findMany({
    where: { deletedAt: { lt: THIRTY_DAYS_AGO } },
    select: { id: true, name: true, deletedAt: true, status: true },
  })
  log(`Main projects to purge: ${mainProjects.length}`)
  if (mainProjects.length > 0 && !DRY_RUN) {
    await prisma.$transaction(async tx => {
      for (const p of mainProjects) {
        await writeHardDeleteAudit(tx, 'MainProject', p.id, p.name, JSON.stringify(p))
        await (tx as any).mainProject.delete({ where: { id: p.id } })
        log(`  Purged MainProject: ${p.id} "${p.name}"`)
      }
    })
    totalPurged += mainProjects.length
  } else {
    mainProjects.forEach(p => log(`  [dry] Would purge MainProject: ${p.id} "${p.name}"`))
  }

  // ── Clients ───────────────────────────────────────────────────────────────
  const clients = await prisma.client.findMany({
    where: { deletedAt: { lt: THIRTY_DAYS_AGO } },
    select: { id: true, name: true, company: true, email: true, deletedAt: true },
  })
  log(`Clients to purge: ${clients.length}`)
  if (clients.length > 0 && !DRY_RUN) {
    await prisma.$transaction(async tx => {
      for (const c of clients) {
        await writeHardDeleteAudit(tx, 'Client', c.id, c.name, JSON.stringify(c))
        await (tx as any).client.delete({ where: { id: c.id } })
        log(`  Purged Client: ${c.id} "${c.name}"`)
      }
    })
    totalPurged += clients.length
  } else {
    clients.forEach(c => log(`  [dry] Would purge Client: ${c.id} "${c.name}"`))
  }

  // ── Meetings ──────────────────────────────────────────────────────────────
  const meetings = await prisma.meeting.findMany({
    where: { deletedAt: { lt: THIRTY_DAYS_AGO } },
    select: { id: true, title: true, meetingDate: true, deletedAt: true },
  })
  log(`Meetings to purge: ${meetings.length}`)
  if (meetings.length > 0 && !DRY_RUN) {
    await prisma.$transaction(async tx => {
      for (const m of meetings) {
        await writeHardDeleteAudit(tx, 'Meeting', m.id, m.title, JSON.stringify(m))
        await (tx as any).meeting.delete({ where: { id: m.id } })
        log(`  Purged Meeting: ${m.id} "${m.title}"`)
      }
    })
    totalPurged += meetings.length
  } else {
    meetings.forEach(m => log(`  [dry] Would purge Meeting: ${m.id} "${m.title}"`))
  }

  log('')
  if (DRY_RUN) {
    log(`DRY RUN complete. Would have purged ${tasks.length + subProjects.length + mainProjects.length + clients.length + meetings.length} records.`)
  } else {
    log(`Purge complete. ${totalPurged} records permanently deleted.`)
  }
}

main()
  .catch(e => { console.error('[purge] Unexpected error:', e); process.exit(1) })
  .finally(() => prisma.$disconnect())
