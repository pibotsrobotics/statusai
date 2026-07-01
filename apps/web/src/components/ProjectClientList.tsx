import { useState, useRef, useEffect, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { mainProjectsApi, subProjectsApi, clientsApi } from '@/lib/api'
import type { Client } from '@/lib/api'
import { keys, invalidateClientRelatedCaches } from '@/lib/query'
import { ConfirmDialog } from './ConfirmDialog'
import { toast } from 'sonner'
import { UserPlus, X, ChevronDown, Check, Plus, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type ProjectType = 'main' | 'sub'
type Role = 'owner' | 'stakeholder'

const ROLES: { value: Role; label: string }[] = [
  { value: 'owner', label: 'Owner' },
  { value: 'stakeholder', label: 'Stakeholder' },
]

// ── Initials avatar ──────────────────────────────────────────────────────────
function Avatar({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('')
  return (
    <div
      className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0"
      style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
    >
      {initials}
    </div>
  )
}

// ── Role badge ───────────────────────────────────────────────────────────────
function RoleBadge({
  role,
  editable,
  onChange,
}: {
  role: string
  editable: boolean
  onChange: (r: Role) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const isOwner = role === 'owner'
  const badge = (
    <span
      className={cn(
        'text-xs px-2 py-0.5 rounded-full font-medium transition-colors',
        isOwner ? 'bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900' : 'border',
      )}
      style={!isOwner ? { borderColor: 'var(--border-default)', color: 'var(--text-secondary)' } : undefined}
    >
      {isOwner ? 'Owner' : 'Stakeholder'}
    </span>
  )

  if (!editable) return badge

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-0.5 group"
        aria-label="Change role"
      >
        {badge}
        <ChevronDown className="w-3 h-3 opacity-0 group-hover:opacity-60 transition-opacity" style={{ color: 'var(--text-muted)' }} />
      </button>
      {open && (
        <div
          className="absolute top-full mt-1 left-0 rounded-lg shadow-lg border py-1 z-20 min-w-[130px]"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
        >
          {ROLES.map(r => (
            <button
              key={r.value}
              onClick={() => { onChange(r.value); setOpen(false) }}
              className="flex items-center gap-2 w-full px-3 py-2 text-xs transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
              style={{ color: 'var(--text-primary)' }}
            >
              <Check className={cn('w-3 h-3', role === r.value ? 'opacity-100' : 'opacity-0')} />
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Add Client Popover ────────────────────────────────────────────────────────
function AddClientPopover({
  projectType,
  projectId,
  projectName,
  linkedClientIds,
  onClose,
  onLinked,
}: {
  projectType: ProjectType
  projectId: string
  projectName: string
  linkedClientIds: string[]
  onClose: () => void
  onLinked: () => void
}) {
  const qc = useQueryClient()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [selected, setSelected] = useState<Client | null>(null)
  const [role, setRole] = useState<Role>('stakeholder')
  const [mode, setMode] = useState<'search' | 'create'>('search')
  // create fields
  const [newName, setNewName] = useState('')
  const [newCompany, setNewCompany] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), 200)
    return () => clearTimeout(t)
  }, [query])

  const { data: results, isFetching } = useQuery({
    queryKey: ['client-search', debouncedQuery],
    queryFn: () => clientsApi.list({ search: debouncedQuery }),
    enabled: debouncedQuery.length > 0 && mode === 'search',
    staleTime: 5000,
  })

  const filteredResults = results?.data.filter(c => !linkedClientIds.includes(c.id)) ?? []
  const hasExactMatch = filteredResults.some(c => c.name.toLowerCase() === query.toLowerCase())

  const linkApi = projectType === 'main' ? mainProjectsApi : subProjectsApi

  const linkMutation = useMutation({
    mutationFn: (clientId: string) =>
      linkApi.linkClient(projectId, { clientId, role }),
    onSuccess: () => {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.mainProjects.detail(projectId) })
      onLinked()
      toast.success(`Client linked`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const createAndLinkMutation = useMutation({
    mutationFn: async () => {
      const created = await clientsApi.create({
        name: newName.trim(),
        company: newCompany || undefined,
        email: newEmail || undefined,
      })
      await linkApi.linkClient(projectId, { clientId: created.data.id, role })
      return created.data.name
    },
    onSuccess: (name) => {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.mainProjects.detail(projectId) })
      onLinked()
      toast.success(`${name} created and linked`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (mode === 'create') {
    return (
      <div className="space-y-3">
        <button
          onClick={() => setMode('search')}
          className="text-xs flex items-center gap-1"
          style={{ color: 'var(--text-muted)' }}
        >
          ← Back
        </button>
        <div>
          <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Name *</label>
          <input
            autoFocus
            value={newName}
            onChange={e => setNewName(e.target.value)}
            className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
            style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            placeholder="Client name"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Company</label>
            <input value={newCompany} onChange={e => setNewCompany(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2 outline-none" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
          </div>
          <div>
            <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Email</label>
            <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2 outline-none" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
          </div>
        </div>
        <div>
          <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Role</label>
          <div className="flex gap-2">
            {ROLES.map(r => (
              <label key={r.value} className="flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                <input type="radio" name="role-create" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} className="accent-current" />
                {r.label}
              </label>
            ))}
          </div>
        </div>
        <button
          onClick={() => { if (!newName.trim()) { toast.error('Name required'); return } createAndLinkMutation.mutate() }}
          disabled={createAndLinkMutation.isPending}
          className="w-full py-2 text-sm font-medium rounded-lg"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          {createAndLinkMutation.isPending ? 'Creating…' : 'Create & Link'}
        </button>
      </div>
    )
  }

  if (selected) {
    return (
      <div className="space-y-3">
        <button onClick={() => setSelected(null)} className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
          ← Back
        </button>
        <div className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
          <Avatar name={selected.name} />
          <div className="min-w-0">
            <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{selected.name}</p>
            {selected.company && <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{selected.company}</p>}
          </div>
        </div>
        <div>
          <label className="text-xs font-medium block mb-2" style={{ color: 'var(--text-secondary)' }}>Role</label>
          <div className="flex gap-4">
            {ROLES.map(r => (
              <label key={r.value} className="flex items-center gap-1.5 text-sm cursor-pointer" style={{ color: 'var(--text-primary)' }}>
                <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} className="accent-current" />
                {r.label}
              </label>
            ))}
          </div>
        </div>
        <button
          onClick={() => linkMutation.mutate(selected.id)}
          disabled={linkMutation.isPending}
          className="w-full py-2 text-sm font-medium rounded-lg"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          {linkMutation.isPending ? 'Linking…' : 'Link'}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <input
          ref={inputRef}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search clients…"
          className="w-full text-sm rounded-lg border px-3 py-2 outline-none pr-7"
          style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
        {isFetching && <Loader2 className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin" style={{ color: 'var(--text-muted)' }} />}
      </div>

      {debouncedQuery.length > 0 && (
        <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
          {filteredResults.length === 0 && !isFetching && (
            <p className="text-xs px-3 py-2" style={{ color: 'var(--text-muted)' }}>No clients found</p>
          )}
          {filteredResults.map(c => (
            <button
              key={c.id}
              onClick={() => setSelected(c)}
              className="w-full text-left flex items-center gap-2 px-3 py-2.5 border-b last:border-0 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <Avatar name={c.name} />
              <div className="min-w-0">
                <p className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</p>
                {c.company && <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{c.company}</p>}
              </div>
            </button>
          ))}
          {!hasExactMatch && query.trim().length > 0 && (
            <button
              onClick={() => { setNewName(query.trim()); setMode('create') }}
              className="w-full text-left flex items-center gap-2 px-3 py-2.5 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800"
              style={{ color: 'var(--text-primary)' }}
            >
              <Plus className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
              <span className="text-sm">Create "<strong>{query.trim()}</strong>"</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Main exported component ───────────────────────────────────────────────────
interface ProjectClientListProps {
  projectType: ProjectType
  projectId: string
  projectName: string
  /** Already-linked clients with role info, passed in from the parent's query data */
  linkedClients: Array<{ id: string; clientId: string; client: Client; role: string }>
}

export function ProjectClientList({ projectType, projectId, projectName, linkedClients }: ProjectClientListProps) {
  const qc = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)
  const [unlinkTarget, setUnlinkTarget] = useState<{ id: string; name: string; clientId: string } | null>(null)
  const addRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!addOpen) return
    const handler = (e: MouseEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) setAddOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [addOpen])

  const cacheKey = projectType === 'main' ? keys.mainProjects.detail(projectId) : keys.subProjects.detail(projectId)
  const linkApi = projectType === 'main' ? mainProjectsApi : subProjectsApi

  const roleMutation = useMutation({
    mutationFn: ({ clientId, role }: { clientId: string; role: Role }) =>
      linkApi.updateClientRole(projectId, clientId, role),
    onMutate: async ({ clientId, role }) => {
      await qc.cancelQueries({ queryKey: cacheKey })
      const previous = qc.getQueryData(cacheKey)
      qc.setQueryData(cacheKey, (old: any) => {
        if (!old?.data) return old
        const clients = (old.data.clients ?? []).map((c: any) =>
          c.clientId === clientId ? { ...c, role } : c
        )
        return { ...old, data: { ...old.data, clients } }
      })
      return { previous }
    },
    onError: (e: Error, _vars, context: any) => {
      if (context?.previous) qc.setQueryData(cacheKey, context.previous)
      toast.error(e.message)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: cacheKey })
      invalidateClientRelatedCaches(qc)
    },
  })

  const unlinkMutation = useMutation({
    mutationFn: (clientId: string) => linkApi.unlinkClient(projectId, clientId),
    onSuccess: (_, clientId) => {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.mainProjects.detail(projectId) })
      const name = unlinkTarget?.name ?? 'Client'
      setUnlinkTarget(null)
      toast.success(`${name} removed`, {
        action: {
          label: 'Undo',
          onClick: () => {
            linkApi.linkClient(projectId, { clientId, role: 'stakeholder' })
              .then(() => {
                invalidateClientRelatedCaches(qc)
                qc.invalidateQueries({ queryKey: cacheKey })
              })
              .catch(() => toast.error('Undo failed'))
          },
        },
        duration: 5000,
      })
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Clients ({linkedClients.length})
        </h3>
        <div ref={addRef} className="relative">
          <button
            onClick={() => setAddOpen(o => !o)}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
          >
            <UserPlus className="w-3.5 h-3.5" /> Add Client
          </button>
          {addOpen && (
            <div
              className="absolute top-full right-0 mt-1.5 w-72 rounded-xl shadow-xl border p-3 z-30"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
            >
              <AddClientPopover
                projectType={projectType}
                projectId={projectId}
                projectName={projectName}
                linkedClientIds={linkedClients.map(c => c.clientId)}
                onClose={() => setAddOpen(false)}
                onLinked={() => setAddOpen(false)}
              />
            </div>
          )}
        </div>
      </div>

      {/* Client rows */}
      {linkedClients.length === 0 ? (
        <div
          className="rounded-lg border border-dashed flex flex-col items-center justify-center py-8 gap-2"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No clients linked</p>
          <button
            onClick={() => setAddOpen(true)}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md font-medium"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
          >
            <Plus className="w-3 h-3" /> Add Client
          </button>
        </div>
      ) : (
        <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--border-default)' }}>
          {linkedClients.map((lc, i) => (
            <div
              key={lc.id}
              className={cn(
                'flex items-center gap-3 px-4 py-3 group',
                i < linkedClients.length - 1 ? 'border-b' : '',
              )}
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}
            >
              <Avatar name={lc.client.name} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{lc.client.name}</p>
                {lc.client.company && (
                  <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>{lc.client.company}</p>
                )}
              </div>
              <RoleBadge
                role={lc.role}
                editable
                onChange={role => roleMutation.mutate({ clientId: lc.clientId, role })}
              />
              <button
                onClick={() => setUnlinkTarget({ id: lc.id, name: lc.client.name, clientId: lc.clientId })}
                className="p-1 rounded transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-red-50 dark:hover:bg-red-950 min-w-[32px] min-h-[32px] flex items-center justify-center"
                aria-label={`Remove ${lc.client.name}`}
              >
                <X className="w-3.5 h-3.5 text-red-400" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Unlink confirm */}
      <ConfirmDialog
        open={!!unlinkTarget}
        title="Remove client"
        description={`Remove ${unlinkTarget?.name ?? 'this client'} from ${projectName}? The client record will be kept.`}
        confirmLabel="Remove"
        destructive
        onConfirm={() => unlinkTarget && unlinkMutation.mutate(unlinkTarget.clientId)}
        onClose={() => setUnlinkTarget(null)}
        loading={unlinkMutation.isPending}
      />
    </div>
  )
}
