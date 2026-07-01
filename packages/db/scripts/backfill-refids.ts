/**
 * Backfill refId for existing Tasks, Reports, Meetings.
 * Safe to run multiple times — skips records that already have a refId.
 */
import { PrismaClient } from '../node_modules/.prisma/client/default.js'

const prisma = new PrismaClient()

async function backfill(
  type: 'TSK' | 'RPT' | 'MTG',
  findMany: () => Promise<{ id: string; refId: string | null; createdAt: Date }[]>,
  update: (id: string, refId: string) => Promise<void>,
) {
  const records = await findMany()
  const needsRefId = records
    .filter(r => !r.refId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())

  if (!needsRefId.length) {
    console.log(`[${type}] Nothing to backfill`)
    return 0
  }

  // Find current max seq for this type
  const existing = records
    .filter(r => r.refId?.startsWith(`${type}-`))
    .map(r => parseInt(r.refId!.split('-')[1], 10))
    .filter(n => !isNaN(n))
  let seq = existing.length ? Math.max(...existing) : 0

  for (const r of needsRefId) {
    seq++
    const refId = `${type}-${String(seq).padStart(4, '0')}`
    await update(r.id, refId)
    console.log(`[${type}] ${r.id.slice(0, 8)}… → ${refId}`)
  }

  return seq
}

async function main() {
  console.log('Backfilling ref IDs…\n')

  const tskSeq = await backfill(
    'TSK',
    () => prisma.task.findMany({ select: { id: true, refId: true, createdAt: true }, where: { deletedAt: null } }),
    (id, refId) => prisma.task.update({ where: { id }, data: { refId } }).then(() => {}),
  )

  const rptSeq = await backfill(
    'RPT',
    () => prisma.report.findMany({ select: { id: true, refId: true, createdAt: true } }),
    (id, refId) => prisma.report.update({ where: { id }, data: { refId } }).then(() => {}),
  )

  const mtgSeq = await backfill(
    'MTG',
    () => prisma.meeting.findMany({ select: { id: true, refId: true, createdAt: true }, where: { deletedAt: null } }),
    (id, refId) => prisma.meeting.update({ where: { id }, data: { refId } }).then(() => {}),
  )

  // Upsert counters to the highest used seq
  await prisma.entityCounter.upsert({ where: { type: 'TSK' }, create: { type: 'TSK', seq: tskSeq }, update: { seq: tskSeq } })
  await prisma.entityCounter.upsert({ where: { type: 'RPT' }, create: { type: 'RPT', seq: rptSeq }, update: { seq: rptSeq } })
  await prisma.entityCounter.upsert({ where: { type: 'MTG' }, create: { type: 'MTG', seq: mtgSeq }, update: { seq: mtgSeq } })

  console.log(`\nCounters set → TSK:${tskSeq} RPT:${rptSeq} MTG:${mtgSeq}`)
  console.log('Done.')
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
