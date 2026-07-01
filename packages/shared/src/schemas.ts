import { z } from 'zod'

// ── Auth ──────────────────────────────────────────────────────────────────

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

export const ChangePasswordSchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string().min(8),
})

// ── Main Projects ─────────────────────────────────────────────────────────

export const CreateMainProjectSchema = z.object({
  name: z.string().min(1).max(200),
  colorTag: z.string().default('sky'),
  status: z.enum(['active', 'on_hold', 'completed']).default('active'),
  holdReason: z.string().max(2000).optional(),
  notes: z.string().optional(),
  description: z.string().optional(),
  startDate: z.string().date().optional(),
  dueDate: z.string().date().optional(),
})

export const UpdateMainProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  colorTag: z.string().optional(),
  status: z.enum(['active', 'on_hold', 'completed']).optional(),
  holdReason: z.string().max(2000).optional().nullable(),
  notes: z.string().optional(),
  description: z.string().optional().nullable(),
  startDate: z.string().date().optional().nullable(),
  dueDate: z.string().date().optional().nullable(),
  updatedAt: z.string().datetime(),
})

export const ListMainProjectsQuerySchema = z.object({
  status: z.enum(['active', 'on_hold', 'completed']).optional(),
  includeArchived: z.coerce.boolean().default(false),
  archived: z.coerce.boolean().default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['name', 'created_at', 'updated_at']).default('created_at'),
  order: z.enum(['asc', 'desc']).default('desc'),
})

// ── Sub-Projects ──────────────────────────────────────────────────────────

export const CreateSubProjectSchema = z.object({
  name: z.string().min(1).max(200),
  status: z.enum(['active', 'on_hold', 'completed']).default('active'),
  holdReason: z.string().max(2000).optional(),
  notes: z.string().optional(),
  startDate: z.string().date().optional(),
  targetDate: z.string().date().optional(),
})

export const UpdateSubProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  status: z.enum(['active', 'on_hold', 'completed']).optional(),
  holdReason: z.string().max(2000).optional().nullable(),
  notes: z.string().optional(),
  startDate: z.string().date().optional().nullable(),
  targetDate: z.string().date().optional().nullable(),
  updatedAt: z.string().datetime(),
})

export const ListSubProjectsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().default(false),
})

// ── Project Clients ───────────────────────────────────────────────────────

export const LinkClientSchema = z.object({
  clientId: z.string().cuid(),
  role: z.enum(['owner', 'stakeholder', 'viewer']).default('stakeholder'),
})

export const UpdateClientRoleSchema = z.object({
  role: z.enum(['owner', 'stakeholder', 'viewer']),
})

export const PromoteOwnerSchema = z.object({
  newOwnerId: z.string().cuid(),
})

// ── Clients ───────────────────────────────────────────────────────────────

export const CreateClientSchema = z.object({
  name: z.string().min(1).max(200),
  company: z.string().max(200).optional(),
  email: z.string().email().optional(),
  phone: z.string().max(50).optional(),
  notes: z.string().optional(),
})

export const UpdateClientSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  company: z.string().max(200).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(50).optional().nullable(),
  notes: z.string().optional().nullable(),
  updatedAt: z.string().datetime(),
})

export const ListClientsQuerySchema = z.object({
  search: z.string().optional(),
  includeArchived: z.coerce.boolean().default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(['name', 'company', 'created_at']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
})

// ── Tasks ─────────────────────────────────────────────────────────────────

export const TaskStatusEnum = z.enum(['open', 'in_progress', 'done', 'closed', 'monitoring', 'linked_out'])
export const TaskPriorityEnum = z.enum(['low', 'medium', 'high', 'urgent'])

export const CreateTaskSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().optional(),
  priority: TaskPriorityEnum.default('medium'),
  assignedClientId: z.string().cuid().optional(),
  dueDate: z.string().date().optional(),
})

export const UpdateTaskSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().optional().nullable(),
  priority: TaskPriorityEnum.optional(),
  assignedClientId: z.string().cuid().optional().nullable(),
  dueDate: z.string().date().optional().nullable(),
  updatedAt: z.string().datetime(),
})

export const TransitionTaskSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('open') }),
  z.object({ status: z.literal('in_progress') }),
  z.object({ status: z.literal('done') }),
  z.object({ status: z.literal('linked_out') }),
  z.object({
    status: z.literal('closed'),
    closeReason: z.string().min(1).max(1000),
  }),
  z.object({
    status: z.literal('monitoring'),
    monitoringIntervalDays: z.number().int().min(1).max(365),
    monitoringNextCheck: z.string().date(),
  }),
])

export const MonitoringCheckSchema = z.object({
  action: z.enum(['nothing_to_report', 'needs_action']),
  note: z.string().min(1).max(5000),
})

export const BulkTransitionSchema = z.object({
  taskIds: z.array(z.string().cuid()).min(1).max(50),
  status: TaskStatusEnum,
})

export const ReorderTaskSchema = z.object({
  orderIndex: z.number().int().min(0),
})

export const ListTasksQuerySchema = z.object({
  status: TaskStatusEnum.optional(),
  priority: TaskPriorityEnum.optional(),
  includeResolved: z.coerce.boolean().default(false),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

// ── Task Updates ──────────────────────────────────────────────────────────

export const CreateTaskUpdateSchema = z.object({
  body: z.string().min(1).max(10000),
  followUpDate: z.string().date().optional().nullable(),
})

export const EditTaskUpdateSchema = z.object({
  body: z.string().min(1).max(10000),
})

// ── Task Links ────────────────────────────────────────────────────────────

export const CreateTaskLinkSchema = z.object({
  targetTaskId: z.string().cuid(),
  linkType: z.enum(['related', 'blocks', 'blocked_by', 'duplicate']).default('related'),
})

// ── Reports ───────────────────────────────────────────────────────────────

export const CreateReportSchema = z.object({
  title: z.string().min(1).max(500),
  body: z.string().min(1),
  periodStart: z.string().date().optional(),
  periodEnd: z.string().date().optional(),
})

export const UpdateReportSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  body: z.string().min(1).optional(),
  periodStart: z.string().date().optional().nullable(),
  periodEnd: z.string().date().optional().nullable(),
})

export const ReportDraftQuerySchema = z.object({
  mainProjectId: z.string().cuid().optional(),
  subProjectId: z.string().cuid().optional(),
  periodStart: z.string().date().optional(),
  periodEnd: z.string().date().optional(),
}).refine(
  (d) => !!(d.mainProjectId || d.subProjectId) && !(d.mainProjectId && d.subProjectId),
  { message: 'Exactly one of mainProjectId or subProjectId must be provided' }
)

// ── My Focus (dashboard) ──────────────────────────────────────────────────

export const MyFocusQuerySchema = z.object({
  date: z.string().date().optional(), // defaults to today
})
