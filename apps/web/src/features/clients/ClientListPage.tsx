import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { clientsApi, recentlyDeletedApi } from '@/lib/api'
import { keys, invalidateClientRelatedCaches } from '@/lib/query'
import { EmptyState } from '@/components/EmptyState'
import { SkeletonList } from '@/components/skeletons'
import { Users, Plus, Search, Archive, Trash2, Globe, FolderOpen, Mail, Phone, MessageSquare, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/utils'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from 'sonner'

export function ClientListPage() {
  usePageTitle('Clients')
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.clients.list({}),
    queryFn: () => clientsApi.list(),
    placeholderData: keepPreviousData,
  })

  const listKey = keys.clients.list({})
  const unarchiveClient = (id: string, name: string) =>
    clientsApi.unarchive(id)
      .then(() => { toast.success(`Restored "${name}"`); invalidateClientRelatedCaches(qc) })
      .catch(() => toast.error('Failed to undo archive'))

  const restoreDeletedClient = (id: string, name: string) =>
    recentlyDeletedApi.restore('client', id)
      .then(() => { toast.success(`Restored "${name}"`); invalidateClientRelatedCaches(qc); qc.invalidateQueries({ queryKey: keys.recentlyDeleted }) })
      .catch(() => toast.error('Failed to undo delete'))

  const toggleSelected = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }
  const clearSelection = () => setSelected(new Set())

  const bulkArchive = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBulkBusy(true)
    const previous = qc.getQueryData(listKey)
    qc.setQueryData(listKey, (old: any) => {
      if (!old?.data) return old
      return {
        ...old,
        data: old.data.map((c: any) => selected.has(c.id) ? { ...c, archivedAt: new Date().toISOString() } : c),
      }
    })
    try {
      const results = await Promise.allSettled(ids.map(id => clientsApi.archive(id)))
      const ok = results.filter(r => r.status === 'fulfilled').length
      const failed = results.length - ok
      if (failed > 0) {
        qc.setQueryData(listKey, previous)
        toast.error(`Failed to archive ${failed} of ${ids.length} client${ids.length === 1 ? '' : 's'}`)
      } else {
        toast.success(`Archived ${ok} client${ok === 1 ? '' : 's'}`, {
          action: {
            label: 'Undo',
            onClick: () => Promise.allSettled(ids.map(id => clientsApi.unarchive(id)))
              .then(() => { toast.success(`Restored ${ids.length} client${ids.length === 1 ? '' : 's'}`); invalidateClientRelatedCaches(qc) }),
          },
        })
      }
    } finally {
      invalidateClientRelatedCaches(qc)
      clearSelection()
      setBulkBusy(false)
    }
  }

  const bulkSoftDelete = async () => {
    const ids = Array.from(selected)
    if (!ids.length) return
    setBulkBusy(true)
    const previous = qc.getQueryData(listKey)
    qc.setQueryData(listKey, (old: any) => {
      if (!old?.data) return old
      return { ...old, data: old.data.filter((c: any) => !selected.has(c.id)) }
    })
    try {
      const results = await Promise.allSettled(ids.map(id => clientsApi.softDelete(id)))
      const ok = results.filter(r => r.status === 'fulfilled').length
      const failed = results.length - ok
      if (failed > 0) {
        qc.setQueryData(listKey, previous)
        toast.error(`Failed to delete ${failed} of ${ids.length} client${ids.length === 1 ? '' : 's'}`)
      } else {
        toast.success(`${ok} client${ok === 1 ? '' : 's'} moved to Recently Deleted`, {
          action: {
            label: 'Undo',
            onClick: () => Promise.allSettled(ids.map(id => recentlyDeletedApi.restore('client', id)))
              .then(() => { toast.success(`Restored ${ids.length} client${ids.length === 1 ? '' : 's'}`); invalidateClientRelatedCaches(qc); qc.invalidateQueries({ queryKey: keys.recentlyDeleted }) }),
          },
        })
      }
    } finally {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
      clearSelection()
      setBulkBusy(false)
      setBulkDeleteOpen(false)
    }
  }

  const archiveMutation = useMutation({
    mutationFn: (id: string) => clientsApi.archive(id),
    onMutate: async (id) => {
      // Optimistically stamp archivedAt so the badge appears instantly.
      await qc.cancelQueries({ queryKey: listKey })
      const previous = qc.getQueryData(listKey)
      const target = (previous as any)?.data?.find?.((c: any) => c.id === id)
      qc.setQueryData(listKey, (old: any) => {
        if (!old?.data) return old
        return {
          ...old,
          data: old.data.map((c: any) =>
            c.id === id ? { ...c, archivedAt: new Date().toISOString() } : c
          ),
        }
      })
      return { previous, name: target?.name ?? 'Client' }
    },
    onSuccess: (_data, id, context: any) => {
      const name = context?.name ?? 'Client'
      toast.success(`Archived "${name}"`, {
        action: { label: 'Undo', onClick: () => unarchiveClient(id, name) },
      })
    },
    onError: (_e, _id, context: any) => {
      if (context?.previous) qc.setQueryData(listKey, context.previous)
    },
    onSettled: () => {
      // Clients show up on project-client lists + dashboard activity.
      qc.invalidateQueries({ queryKey: keys.clients.all })
      qc.invalidateQueries({ queryKey: keys.mainProjects.all })
      qc.invalidateQueries({ queryKey: keys.dashboard })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => clientsApi.softDelete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: listKey })
      const previous = qc.getQueryData(listKey)
      const target = (previous as any)?.data?.find?.((c: any) => c.id === id)
      qc.setQueryData(listKey, (old: any) => {
        if (!old?.data) return old
        return { ...old, data: old.data.filter((c: any) => c.id !== id) }
      })
      return { previous, name: target?.name ?? 'Client' }
    },
    onSuccess: (_data, id, context: any) => {
      setDeleteTarget(null)
      const name = context?.name ?? 'Client'
      toast.success(`"${name}" moved to Recently Deleted`, {
        action: { label: 'Undo', onClick: () => restoreDeletedClient(id, name) },
      })
    },
    onError: (_e, _id, context: any) => {
      if (context?.previous) qc.setQueryData(listKey, context.previous)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: keys.clients.all })
      qc.invalidateQueries({ queryKey: keys.mainProjects.all })
      qc.invalidateQueries({ queryKey: keys.dashboard })
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  const filtered = data?.data.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.email?.toLowerCase().includes(search.toLowerCase()) ||
    c.company?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-4 pb-20 md:pb-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Clients</h1>
        <button
          onClick={() => navigate('/clients/new')}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-4 h-4" /> New Client
        </button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--text-muted)' }} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search clients…"
          className="w-full text-sm rounded-lg border pl-9 pr-3 py-2 outline-none"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        />
      </div>

      {selected.size > 0 && (
        <div className="sticky top-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-3 py-2 rounded-none sm:rounded-lg border flex items-center gap-2 flex-wrap shadow-sm"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {selected.size} selected
          </span>
          <button
            onClick={bulkArchive}
            disabled={bulkBusy}
            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-50"
            style={{ color: '#d97706' }}
          >
            <Archive className="w-3.5 h-3.5" /> Archive
          </button>
          <button
            onClick={() => setBulkDeleteOpen(true)}
            disabled={bulkBusy}
            className="flex items-center gap-1 px-2.5 py-1 text-xs rounded-md transition-colors hover:bg-red-50 dark:hover:bg-red-950 disabled:opacity-50"
            style={{ color: '#dc2626' }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
          <button
            onClick={clearSelection}
            disabled={bulkBusy}
            className="ml-auto flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3 h-3" /> Clear
          </button>
        </div>
      )}

      {isLoading ? <SkeletonList /> : !filtered?.length ? (
        search ? (
          <EmptyState icon={Users} title="No clients match" description="Try a different search term." />
        ) : (
          <EmptyState
            icon={Users}
            title="Welcome to Clients"
            description="Keep track of the people you work for. Add a client to link them to projects, meetings, and requests."
            actionLabel="New Client"
            onAction={() => navigate('/clients/new')}
          />
        )
      ) : (
        <div className="space-y-2">
          {filtered.map(c => {
            const projectCount = c._count?.projectClients ?? 0
            const requestCount = c._count?.requests ?? 0
            // API returns portalUser (singular, one-to-one) — truthy if linked
            const hasPortal = Boolean(c.portalUser?.id)
            const isSelected = selected.has(c.id)
            return (
              <div
                key={c.id}
                className={cn(
                  'group rounded-lg border overflow-hidden transition-colors hover:border-zinc-300 dark:hover:border-zinc-600 flex',
                  isSelected ? 'ring-2 ring-blue-400' : ''
                )}
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
              >
                <label
                  className={cn(
                    'flex items-start pl-2 pt-3.5 cursor-pointer transition-opacity',
                    isSelected || selected.size > 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                  )}
                  onClick={e => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelected(c.id)}
                    className="w-4 h-4 rounded cursor-pointer"
                    aria-label={isSelected ? 'Deselect client' : 'Select client'}
                  />
                </label>
                <div className="flex-1 min-w-0">
                {/* Main clickable area */}
                <button
                  onClick={() => navigate(`/clients/${c.id}`)}
                  className="w-full text-left px-4 pt-3 pb-2"
                >
                  {/* Top row: name + badges */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{c.name}</p>
                      {hasPortal && (
                        // var(--tag-sky) resolves to #0ea5e9 (sky-500). Using
                        // it for BOTH bg + text painted the badge a solid block.
                        // Light bg + dark text follows the convention used for
                        // the "X requests pending" chip elsewhere.
                        <span
                          className="flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full font-medium flex-shrink-0"
                          style={{ backgroundColor: '#e0f2fe', color: '#0369a1' }}
                          title="This client has a portal login"
                        >
                          <Globe className="w-3 h-3" /> Portal
                        </span>
                      )}
                      {c.archivedAt && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full font-medium flex-shrink-0"
                          style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                          Archived
                        </span>
                      )}
                    </div>
                    <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {formatDate(c.createdAt)}
                    </span>
                  </div>

                  {/* Company */}
                  {c.company && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{c.company}</p>
                  )}

                  {/* Contact row */}
                  <div className="flex items-center gap-4 mt-2 flex-wrap">
                    {c.email && (
                      <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <Mail className="w-3 h-3" />{c.email}
                      </span>
                    )}
                    {c.phone && (
                      <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <Phone className="w-3 h-3" />{c.phone}
                      </span>
                    )}
                  </div>

                  {/* Stats row */}
                  <div className="flex items-center gap-4 mt-2 flex-wrap">
                    <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <FolderOpen className="w-3 h-3" />
                      {projectCount} {projectCount === 1 ? 'project' : 'projects'}
                    </span>
                    <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <MessageSquare className="w-3 h-3" />
                      {requestCount} {requestCount === 1 ? 'request' : 'requests'}
                    </span>
                  </div>
                </button>

                {/* Quick actions bar — always visible on mobile, hover on desktop */}
                <div className="flex items-center gap-1 px-4 pb-2 pt-1 border-t opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                  style={{ borderColor: 'var(--border-default)' }}>
                  <span className="text-xs mr-auto" style={{ color: 'var(--text-muted)' }}>Quick actions</span>
                  {!c.archivedAt && (
                    <button
                      onClick={e => { e.stopPropagation(); archiveMutation.mutate(c.id) }}
                      className="flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors hover:bg-amber-50 dark:hover:bg-amber-950"
                      style={{ color: 'var(--text-muted)' }}
                      title="Archive client"
                    >
                      <Archive className="w-3.5 h-3.5" /> Archive
                    </button>
                  )}
                  <button
                    onClick={e => { e.stopPropagation(); setDeleteTarget({ id: c.id, name: c.name }) }}
                    className="flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors hover:bg-red-50 dark:hover:bg-red-950 text-red-500"
                    title="Delete client"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={bulkSoftDelete}
        title="Delete selected clients"
        description={`Move ${selected.size} client${selected.size === 1 ? '' : 's'} to Recently Deleted? You can restore them within 30 days.`}
        confirmLabel="Delete"
        destructive
        loading={bulkBusy}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete client"
        description={`Move "${deleteTarget?.name}" to Recently Deleted? You can restore it within 30 days.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  )
}
