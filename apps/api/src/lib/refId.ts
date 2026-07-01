/**
 * Atomic sequential ref ID generation.
 * Uses a single row-level upsert+increment inside a Prisma transaction
 * so concurrent creates never collide.
 *
 *   TSK-0001  Task
 *   RPT-0001  Report
 *   MTG-0001  Meeting
 */
import { prisma } from './prisma'

export type RefIdType = 'TSK' | 'RPT' | 'MTG'

export async function nextRefId(type: RefIdType): Promise<string> {
  const counter = await prisma.entityCounter.upsert({
    where: { type },
    create: { type, seq: 1 },
    update: { seq: { increment: 1 } },
  })
  return `${type}-${String(counter.seq).padStart(4, '0')}`
}
