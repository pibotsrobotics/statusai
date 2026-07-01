import { prisma } from './prisma'

interface AuditParams {
  entityType: string
  entityId: string
  entityName?: string | null
  action: string
  actorUserId?: string | null
  before?: unknown
  after?: unknown
}

export async function writeAudit(params: AuditParams) {
  await prisma.auditLog.create({
    data: {
      entityType: params.entityType,
      entityId: params.entityId,
      entityName: params.entityName ?? null,
      action: params.action,
      actorUserId: params.actorUserId ?? null,
      beforeJson: params.before ? JSON.stringify(params.before) : null,
      afterJson: params.after ? JSON.stringify(params.after) : null,
    },
  })
}
