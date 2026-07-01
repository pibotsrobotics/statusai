import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { tasksApi, searchApi } from '@/lib/api'
import type { TaskLink } from '@/lib/api'
import { keys, invalidateTaskRelatedCaches } from '@/lib/query'
import { StatusBadge } from './StatusBadge'
import { ColorDot } from './ColorDot'
import { Dialog } from './Dialog'
import { ConfirmDialog } from './ConfirmDialog'
import { formatDate } from '@/lib/utils'
import { toast } from 'sonner'
import { Link2, X, Loader2, ArrowRight, ArrowLeft, GitBranch, Copy, Plus, Circle, CircleDot, AlertCircle, Ban, RefreshCw, ExternalLink } from 'lucide-react'
import { cn } from '@/lib/utils'

type LinkType = 'related' | 'blocks' | 'blocked_by' | 'duplicate' | 'continues_in'

const LINK_TYPE_META: Record<Exclude<LinkType, 'continues_in'>, { label: string; outLabel: string; inLabel: string; Icon: React.FC<{ className?: string }> }> = {
  blocks: {
    label: 'Blocks',
    outLabel: 'Blocks →',
    inLabel: '← Blocked by',
    Icon: ({ className }) => <ArrowRight className={className} />,
  },
  blocked_by: {
    label: 'Blocked by',
    outLabel: 'Blocked by →',
    inLabel: '← Blocks',
    Icon: ({ className }) => <ArrowLeft className={className} />,
  },
  related: {
    label: 'Related to',
    outLabel: 'Related →',
    inLabel: '← Related',
    Icon: ({ className }) => <GitBranch className={className} />,
  },
  duplicate: {
    label: 'Duplicate of',
    outLabel: 'Duplicate →',
    inLabel: '← Duplicate',
    Icon: ({ className }) => <Copy className={className} />,
  },
}

const LINK_TYPES: Exclude<LinkType, 'continues_in'>[] = ['blocks', 'blocked_by', 'related', 'duplicate']
const ALL_LINK_TYPES: LinkType[] = ['blocks', 'blocked_by', 'related', 'duplicate', 'continues_in']

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
]

// Groups: outgoing (this task is source) and incoming (this task is target)
// Excludes continues_in — those are shown in the chain timeline
function groupLinks(taskId: string, links: { linksFrom: TaskLink[]; linksTo: TaskLink[] }) {
  const groups: Array<{
    type: Exclude<LinkType, 'continues_in'>
    direction: 'from' | 'to'
    label: string
    items: TaskLink[]
  }> = []

  const seen = new Set<string>()

  for (const lt of LINK_TYPES) {
    const outgoing = links.linksFrom.filter(l => l.linkType === lt)
    if (outgoing.length) {
      const key = `${lt}-from`
      if (!seen.has(key)) {
        seen.add(key)
        groups.push({ type: lt, direction: 'from', label: LINK_TYPE_META[lt].outLabel, items: outgoing })
      }
    }
    const incoming = links.linksTo.filter(l => l.linkType === lt)
    if (incoming.length) {
      const key = `${lt}-to`
      if (!seen.has(key)) {
        seen.add(key)
        groups.push({ type: lt, direction: 'to', label: LINK_TYPE_META[lt].inLabel, items: incoming })
      }
    }
  }

  return groups
}

// ── Link Task Dialog ──────────────────────────────────────────────────────────
function LinkTaskDialog({
  taskId,
  taskStatus,
  existingLinkTargetIds,
  onClose,
}: {
  taskId: string
  taskStatus: string
  existingLinkTargetIds: string[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [linkType, setLinkType] = useState<LinkType>('related')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [showTransitionPrompt, setShowTransitionPrompt] = useState(false)
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null)
  const [showCreateForm, setShowCreateForm] = useState(false)

  // Create form state
  const [createTitle, setCreateTitle] = useState('')
  const [createDescription, setCreateDescription] = useState('')
  const [createPriority, setCreatePriority] = useState('medium')
  const [createDueDate, setCreateDueDate] = useState('')

  const inputRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    if (showCreateForm) {
      requestAnimationFrame(() => titleRef.current?.focus())
    }
  }, [showCreateForm])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 200)
    return () => clearTimeout(t)
  }, [query])

  const { data: searchData, isFetching } = useQuery({
    queryKey: ['task-search', debouncedQuery],
    queryFn: () => searchApi.search(debouncedQuery),
    enabled: debouncedQuery.length > 1 && !showCreateForm,
    staleTime: 5000,
  })

  const results = (searchData?.data.tasks ?? []).filter(t =>
    t.id !== taskId && !existingLinkTargetIds.includes(t.id)
  )

  const linkMutation = useMutation({
    mutationFn: (targetTaskId: string) =>
      tasksApi.addLink(taskId, { targetTaskId, linkType }),
    onSuccess: (_, targetTaskId) => {
      qc.invalidateQueries({ queryKey: keys.tasks.detail(taskId) })
      invalidateTaskRelatedCaches(qc)
      if (linkType === 'blocks' && taskStatus === 'in_progress') {
        setLinkedTaskId(targetTaskId)
        setShowTransitionPrompt(true)
      } else {
        toast.success('Task linked')
        onClose()
      }
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const createAndLinkMutation = useMutation({
    mutationFn: () =>
      tasksApi.createAndLink(taskId, {
        linkType,
        title: createTitle,
        description: createDescription || undefined,
        priority: createPriority,
        dueDate: createDueDate || undefined,
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: keys.tasks.detail(taskId) })
      invalidateTaskRelatedCaches(qc)
      const newTaskTitle = (data as any)?.data?.task?.title ?? createTitle
      if (linkType === 'blocks' && taskStatus === 'in_progress') {
        setShowTransitionPrompt(true)
      } else {
        toast.success(`"${newTaskTitle}" created and linked`)
        onClose()
      }
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const transitionMutation = useMutation({
    mutationFn: () => tasksApi.transition(taskId, { status: 'linked_out' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.detail(taskId) })
      invalidateTaskRelatedCaches(qc)
      toast.success('Task linked and moved to Linked Out')
      onClose()
    },
    onError: (e: Error) => { toast.error(e.message); onClose() },
  })

  if (showTransitionPrompt) {
    return (
      <div className="space-y-4 py-2">
        <div className="rounded-lg p-4" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
          <p className="text-sm font-medium mb-1" style={{ color: 'var(--text-primary)' }}>
            Transition this task to "Linked Out"?
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            This task blocks another. You can mark it as Linked Out to indicate the work continues elsewhere.
          </p>
        </div>
        <div className="flex gap-2 justify-end">
          <button
            onClick={() => { toast.success('Task linked'); onClose() }}
            className="px-4 py-2 text-sm rounded-lg"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            Skip
          </button>
          <button
            onClick={() => transitionMutation.mutate()}
            disabled={transitionMutation.isPending}
            className="px-4 py-2 text-sm font-medium rounded-lg"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            {transitionMutation.isPending ? 'Moving…' : 'Move to Linked Out'}
          </button>
        </div>
      </div>
    )
  }

  if (showCreateForm) {
    return (
      <div className="space-y-4">
        {/* Link type (still visible) */}
        <div>
          <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Link type</label>
          <select
            value={linkType}
            onChange={e => setLinkType(e.target.value as LinkType)}
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          >
            {ALL_LINK_TYPES.map(lt => (
              <option key={lt} value={lt}>
                {lt === 'continues_in' ? 'Continues in' : LINK_TYPE_META[lt as Exclude<LinkType, 'continues_in'>].label}
              </option>
            ))}
          </select>
        </div>

        {/* Divider */}
        <div className="border-t" style={{ borderColor: 'var(--border-default)' }} />

        {/* New task form */}
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>New task details</p>

          <div>
            <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Title *</label>
            <input
              ref={titleRef}
              value={createTitle}
              onChange={e => setCreateTitle(e.target.value)}
              placeholder="Task title…"
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
          </div>

          <div>
            <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Description</label>
            <textarea
              value={createDescription}
              onChange={e => setCreateDescription(e.target.value)}
              rows={2}
              placeholder="Optional…"
              className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none resize-none"
              style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Priority</label>
              <select
                value={createPriority}
                onChange={e => setCreatePriority(e.target.value)}
                className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              >
                {PRIORITY_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <div className="flex-1">
              <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Due date</label>
              <input
                type="date"
                value={createDueDate}
                onChange={e => setCreateDueDate(e.target.value)}
                className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
                style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        </div>

        <div className="flex gap-2 justify-end pt-1">
          <button
            onClick={() => setShowCreateForm(false)}
            className="px-4 py-2 text-sm rounded-lg"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            Back
          </button>
          <button
            onClick={() => {
              if (!createTitle.trim()) { toast.error('Title is required'); return }
              createAndLinkMutation.mutate()
            }}
            disabled={createAndLinkMutation.isPending}
            className="px-4 py-2 text-sm font-medium rounded-lg"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            {createAndLinkMutation.isPending ? 'Creating…' : 'Create & Link'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Link type */}
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Link type</label>
        <select
          value={linkType}
          onChange={e => setLinkType(e.target.value as LinkType)}
          className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        >
          {ALL_LINK_TYPES.map(lt => (
            <option key={lt} value={lt}>
              {lt === 'continues_in' ? 'Continues in' : LINK_TYPE_META[lt as Exclude<LinkType, 'continues_in'>].label}
            </option>
          ))}
        </select>
      </div>

      {/* Task search */}
      <div>
        <label className="text-xs font-medium block mb-1.5" style={{ color: 'var(--text-secondary)' }}>Search tasks</label>
        <div className="relative">
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Type to search…"
            className="w-full text-sm rounded-lg border px-3 py-2.5 outline-none pr-8"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
          {isFetching && (
            <Loader2 className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin" style={{ color: 'var(--text-muted)' }} />
          )}
        </div>
      </div>

      {/* Results */}
      {debouncedQuery.length > 1 && (
        <div className="rounded-lg border overflow-hidden max-h-64 overflow-y-auto" style={{ borderColor: 'var(--border-default)' }}>
          {results.length === 0 && !isFetching && (
            <p className="text-xs px-3 py-3" style={{ color: 'var(--text-muted)' }}>No tasks found</p>
          )}
          {results.map(t => (
            <button
              key={t.id}
              onClick={() => linkMutation.mutate(t.id)}
              disabled={linkMutation.isPending}
              className="w-full text-left flex items-start gap-3 px-3 py-3 border-b last:border-0 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <ColorDot colorTag={t.colorTag} />
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{t.title}</p>
                <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>{t.projectName}</p>
              </div>
              <StatusBadge status={t.status} />
            </button>
          ))}
        </div>
      )}

      {/* Create & Link option */}
      <div className="border-t pt-3" style={{ borderColor: 'var(--border-default)' }}>
        <button
          onClick={() => setShowCreateForm(true)}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Plus className="w-4 h-4 flex-shrink-0" />
          Create new task &amp; link
        </button>
      </div>
    </div>
  )
}

// ── Chain Timeline ─────────────────────────────────────────────────────────────
interface ChainItem {
  id: string
  title: string
  status: string
  priority: string
  isCurrent: boolean
  projectName: string | null
  projectColorTag: string | null
  createdAt: string | null
}

const DONE_STATUSES = new Set(['done', 'closed', 'linked_out'])

export function ChainTimeline({ taskId, currentProjectName }: { taskId: string; currentProjectName?: string }) {
  const navigate = useNavigate()

  const { data, isLoading } = useQuery({
    queryKey: ['task-chain', taskId],
    queryFn: () => tasksApi.chain(taskId),
    staleTime: 30_000,
  })

  const chain: ChainItem[] = (data as any)?.data ?? []

  if (isLoading) return (
    <div className="flex items-center justify-center py-4">
      <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--text-muted)' }} />
    </div>
  )

  if (chain.length <= 1) return null

  return (
    <div className="space-y-0 max-h-96 overflow-y-auto">
      {chain.map((item, idx) => {
        const isDone = DONE_STATUSES.has(item.status)
        const isLast = idx === chain.length - 1

        return (
          <div key={item.id} className="flex gap-3">
            {/* Timeline spine */}
            <div className="flex flex-col items-center flex-shrink-0" style={{ width: 20 }}>
              {/* Node */}
              <div className="mt-2.5 flex-shrink-0">
                {item.isCurrent ? (
                  <CircleDot
                    className="w-4 h-4"
                    style={{ color: 'var(--text-primary)' }}
                  />
                ) : (
                  <Circle
                    className="w-3 h-3"
                    style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-secondary)' }}
                  />
                )}
              </div>
              {/* Connector line */}
              {!isLast && (
                <div
                  className="flex-1 w-px mt-1"
                  style={{ minHeight: 16, backgroundColor: 'var(--border-default)' }}
                />
              )}
            </div>

            {/* Content */}
            <div className={cn('pb-3 flex-1 min-w-0', isLast && 'pb-1')}>
              <button
                onClick={() => navigate(`/tasks/${item.id}`)}
                disabled={item.isCurrent}
                className={cn(
                  'flex-1 text-left w-full group',
                  item.isCurrent ? 'cursor-default' : ''
                )}
              >
                <span
                  className={cn(
                    'text-sm leading-tight block',
                    isDone && 'line-through',
                    !item.isCurrent && 'group-hover:underline'
                  )}
                  style={{
                    color: isDone ? 'var(--text-muted)' : item.isCurrent ? 'var(--text-primary)' : 'var(--text-secondary)',
                    fontWeight: item.isCurrent ? 500 : 400,
                  }}
                >
                  {item.title}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <StatusBadge status={item.status} />
                  {item.projectName && (
                    <span className="text-xs truncate max-w-[120px]" style={{ color: 'var(--text-muted)' }}>
                      {item.projectName}
                    </span>
                  )}
                  {item.createdAt && (
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      · {formatDate(item.createdAt)}
                    </span>
                  )}
                </div>
              </button>

              {/* "continues in" label between nodes */}
              {!isLast && (
                <p className="text-xs mt-1 mb-0" style={{ color: 'var(--text-muted)' }}>
                  continues in ↓
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Main panel ────────────────────────────────────────────────────────────────
interface TaskLinkPanelProps {
  taskId: string
  taskStatus: string
  linksFrom: TaskLink[]
  linksTo: TaskLink[]
  currentProjectName?: string
}

export function TaskLinkPanel({ taskId, taskStatus, linksFrom, linksTo, currentProjectName }: TaskLinkPanelProps) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [unlinkTarget, setUnlinkTarget] = useState<{ id: string; title: string } | null>(null)

  // Separate continues_in links from the rest
  const continuesInFrom = linksFrom.filter(l => l.linkType === 'continues_in')
  const continuesInTo = linksTo.filter(l => l.linkType === 'continues_in')
  const hasChainLinks = continuesInFrom.length > 0 || continuesInTo.length > 0

  const otherLinksFrom = linksFrom.filter(l => l.linkType !== 'continues_in')
  const otherLinksTo = linksTo.filter(l => l.linkType !== 'continues_in')
  const groups = groupLinks(taskId, { linksFrom: otherLinksFrom, linksTo: otherLinksTo })
  const totalOtherLinks = otherLinksFrom.length + otherLinksTo.length
  const totalLinks = linksFrom.length + linksTo.length

  const existingTargetIds = [
    ...linksFrom.map(l => l.targetTaskId),
    ...linksTo.map(l => l.sourceTaskId),
  ]

  const deleteMutation = useMutation({
    mutationFn: (linkId: string) => tasksApi.deleteLink(taskId, linkId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.tasks.detail(taskId) })
      qc.invalidateQueries({ queryKey: ['task-chain', taskId] })
      setUnlinkTarget(null)
      toast.success('Link removed')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--border-default)' }}>
        <div className="flex items-center gap-2">
          <Link2 className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
          <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {hasChainLinks ? 'Task Chain' : 'Linked Tasks'}
          </span>
          {totalLinks > 0 && (
            <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
              {totalLinks}
            </span>
          )}
        </div>
        <button
          onClick={() => setDialogOpen(true)}
          className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md border transition-colors"
          style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
        >
          <Link2 className="w-3 h-3" /> Link Task
        </button>
      </div>

      {/* Body */}
      <div className="p-4 max-h-[480px] overflow-y-auto">
        {totalLinks === 0 ? (
          <p className="text-xs text-center py-4" style={{ color: 'var(--text-muted)' }}>No linked tasks</p>
        ) : (
          <div className="space-y-4">
            {/* Chain timeline (if continues_in links exist) */}
            {hasChainLinks && (
              <div>
                <ChainTimeline taskId={taskId} currentProjectName={currentProjectName} />
              </div>
            )}

            {/* Divider between chain and other links */}
            {hasChainLinks && totalOtherLinks > 0 && (
              <div className="border-t" style={{ borderColor: 'var(--border-default)' }} />
            )}

            {/* Other link groups — vertical timeline */}
            {groups.map(group => (
              <div key={`${group.type}-${group.direction}`}>
                <p className="text-xs font-semibold mb-3 uppercase tracking-wide flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  {group.type === 'blocks' && <AlertCircle className="w-3 h-3" />}
                  {group.type === 'blocked_by' && <Ban className="w-3 h-3" />}
                  {group.type === 'related' && <GitBranch className="w-3 h-3" />}
                  {group.type === 'duplicate' && <RefreshCw className="w-3 h-3" />}
                  {group.label}
                </p>
                <div className="space-y-0">
                  {group.items.map((link, idx) => {
                    const linked = group.direction === 'from' ? link.targetTask : link.sourceTask
                    if (!linked) return null
                    const isDone = DONE_STATUSES.has(linked.status)
                    const isLast = idx === group.items.length - 1
                    const t = linked as any
                    return (
                      <div key={link.id} className="flex gap-3">
                        {/* Timeline spine */}
                        <div className="flex flex-col items-center flex-shrink-0" style={{ width: 20 }}>
                          <div className="mt-2.5 flex-shrink-0">
                            <Circle className="w-3 h-3" style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-secondary)' }} />
                          </div>
                          {!isLast && (
                            <div className="flex-1 w-px mt-1" style={{ minHeight: 16, backgroundColor: 'var(--border-default)' }} />
                          )}
                        </div>

                        {/* Content */}
                        <div className={cn('pb-3 flex-1 min-w-0 group', isLast && 'pb-1')}>
                          <div className="flex items-start gap-2">
                            <button
                              className="flex-1 min-w-0 text-left"
                              onClick={() => navigate(`/tasks/${linked.id}`)}
                            >
                              <span
                                className={cn('text-sm leading-tight block group-hover:underline', isDone && 'line-through')}
                                style={{ color: isDone ? 'var(--text-muted)' : 'var(--text-primary)' }}
                              >
                                {t.title}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                <StatusBadge status={linked.status} />
                                {t.priority && (
                                  <span className="text-xs capitalize px-1.5 py-0.5 rounded-full font-medium"
                                    style={{
                                      backgroundColor: t.priority === 'urgent' ? '#fef2f2' : t.priority === 'high' ? '#fff7ed' : 'var(--bg-surface-hover)',
                                      color: t.priority === 'urgent' ? '#dc2626' : t.priority === 'high' ? '#ea580c' : 'var(--text-muted)',
                                    }}
                                  >
                                    {t.priority}
                                  </span>
                                )}
                                {t.mainProject?.name && (
                                  <span className="text-xs truncate max-w-[120px]" style={{ color: 'var(--text-muted)' }}>
                                    · {t.mainProject.name}
                                  </span>
                                )}
                                {t.dueDate && (
                                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                    · Due {formatDate(t.dueDate)}
                                  </span>
                                )}
                              </div>
                            </button>
                            {/* Actions */}
                            <div className="flex items-center gap-1 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">
                              <button
                                onClick={() => navigate(`/tasks/${linked.id}`)}
                                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                aria-label="Open task"
                                title="Open task"
                              >
                                <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                              </button>
                              <button
                                onClick={() => setUnlinkTarget({ id: link.id, title: t.title })}
                                className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950"
                                aria-label="Remove link"
                                title="Remove link"
                              >
                                <X className="w-3.5 h-3.5 text-red-400" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Link dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} title="Link Task" size="md">
        <LinkTaskDialog
          taskId={taskId}
          taskStatus={taskStatus}
          existingLinkTargetIds={existingTargetIds}
          onClose={() => setDialogOpen(false)}
        />
      </Dialog>

      {/* Unlink confirm */}
      <ConfirmDialog
        open={!!unlinkTarget}
        title="Remove link"
        description={unlinkTarget ? `Remove the link to "${unlinkTarget.title}"?` : ''}
        confirmLabel="Remove"
        destructive
        onConfirm={() => unlinkTarget && deleteMutation.mutate(unlinkTarget.id)}
        onClose={() => setUnlinkTarget(null)}
        loading={deleteMutation.isPending}
      />
    </div>
  )
}
