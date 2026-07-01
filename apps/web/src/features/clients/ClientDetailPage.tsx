import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useState } from 'react'
import { clientsApi, portalAccessApi, recentlyDeletedApi } from '@/lib/api'
import { keys, invalidateClientRelatedCaches } from '@/lib/query'
import { StatusBadge } from '@/components/StatusBadge'
import { ColorDot } from '@/components/ColorDot'
import { SkeletonDetail } from '@/components/skeletons'
import { EmptyState } from '@/components/EmptyState'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Users, KeyRound, Trash2, RefreshCw, Eye, EyeOff, CheckCircle, Archive } from 'lucide-react'
import { BackButton } from '@/components/BackButton'
import { toast } from 'sonner'
import { formatDate } from '@/lib/utils'

function PortalAccessSection({ clientId }: { clientId: string }) {
  const qc = useQueryClient()
  const [showCreate, setShowCreate] = useState(false)
  const [showReset, setShowReset] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.portalAccess(clientId),
    queryFn: () => portalAccessApi.get(clientId),
  })

  const access = data?.data

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: keys.portalAccess(clientId) })
  }

  const createMutation = useMutation({
    mutationFn: () => portalAccessApi.create(clientId, { email, password }),
    onSuccess: () => { toast.success('Portal login created'); setShowCreate(false); setEmail(''); setPassword(''); invalidate() },
    onError: (e: any) => toast.error(e?.message ?? 'Failed to create login'),
  })

  const resetMutation = useMutation({
    mutationFn: () => portalAccessApi.resetPassword(clientId, newPassword),
    onSuccess: () => { toast.success('Password reset'); setShowReset(false); setNewPassword(''); invalidate() },
    onError: () => toast.error('Failed to reset password'),
  })

  const revokeMutation = useMutation({
    mutationFn: () => portalAccessApi.revoke(clientId),
    onSuccess: () => { toast.success('Portal access revoked'); setConfirmRevoke(false); invalidate() },
    onError: () => toast.error('Failed to revoke access'),
  })

  if (isLoading) return <div className="h-20 rounded-xl animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />

  return (
    <div className="rounded-xl border p-5 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-center gap-2">
        <KeyRound className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Client Portal Access</h2>
      </div>

      {access ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500" />
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>Active — <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{access.email}</span></span>
          </div>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Created {formatDate(access.createdAt)}</p>

          {showReset ? (
            <div className="space-y-2 pt-1">
              <label className="text-xs font-medium block" style={{ color: 'var(--text-secondary)' }}>New password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="New password…"
                  className="w-full text-sm rounded-lg border px-3 py-2 pr-9 outline-none"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                />
                <button type="button" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute right-2.5 top-2.5 focus-visible:ring-2 focus-visible:ring-zinc-400/50 rounded" style={{ color: 'var(--text-muted)' }}>
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { if (!newPassword) { toast.error('Password required'); return } resetMutation.mutate() }} disabled={resetMutation.isPending} className="px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-60" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
                  {resetMutation.isPending ? 'Saving…' : 'Save'}
                </button>
                <button onClick={() => setShowReset(false)} className="px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>Cancel</button>
              </div>
            </div>
          ) : confirmRevoke ? (
            <div className="space-y-2 pt-1">
              <p className="text-xs" style={{ color: '#ef4444' }}>Revoking access will delete the login and sign the client out. Continue?</p>
              <div className="flex gap-2">
                <button onClick={() => revokeMutation.mutate()} disabled={revokeMutation.isPending} className="px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-60" style={{ backgroundColor: '#ef4444', color: '#fff' }}>
                  {revokeMutation.isPending ? 'Revoking…' : 'Yes, Revoke'}
                </button>
                <button onClick={() => setConfirmRevoke(false)} className="px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setShowReset(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}>
                <RefreshCw className="w-3 h-3" /> Reset password
              </button>
              <button onClick={() => setConfirmRevoke(true)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: '#fee2e2', color: '#b91c1c' }}>
                <Trash2 className="w-3 h-3" /> Revoke access
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No portal login yet. Create one to let this client access their projects.</p>
          {showCreate ? (
            <div className="space-y-3 pt-1">
              <div>
                <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full text-sm rounded-lg border px-3 py-2 outline-none"
                  style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                />
              </div>
              <div>
                <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>Password</label>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Min. 8 characters"
                    className="w-full text-sm rounded-lg border px-3 py-2 pr-9 outline-none"
                    style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
                  />
                  <button type="button" onClick={() => setShowPw(v => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute right-2.5 top-2.5 focus-visible:ring-2 focus-visible:ring-zinc-400/50 rounded" style={{ color: 'var(--text-muted)' }}>
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { if (!email || !password) { toast.error('Email and password required'); return } createMutation.mutate() }}
                  disabled={createMutation.isPending}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg disabled:opacity-60"
                  style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
                >
                  {createMutation.isPending ? 'Creating…' : 'Create Login'}
                </button>
                <button onClick={() => { setShowCreate(false); setEmail(''); setPassword('') }} className="px-3 py-1.5 text-xs rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>Cancel</button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg"
              style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
            >
              <KeyRound className="w-3.5 h-3.5" /> Create Portal Login
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [confirmDelete, setConfirmDelete] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: keys.clients.detail(id!),
    queryFn: () => clientsApi.get(id!),
    enabled: !!id,
  })

  usePageTitle(data?.data?.name ?? 'Client')

  const archiveMutation = useMutation({
    mutationFn: () => clientsApi.archive(id!),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: keys.clients.detail(id!) })
      const previous = qc.getQueryData(keys.clients.detail(id!))
      qc.setQueryData(keys.clients.detail(id!), (old: any) =>
        old ? { ...old, data: { ...old.data, archivedAt: new Date().toISOString() } } : old
      )
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.clients.detail(id!), ctx.previous)
      toast.error('Failed to archive client')
    },
    onSettled: () => {
      invalidateClientRelatedCaches(qc)
    },
    onSuccess: () => {
      const name = data?.data?.name ?? 'Client'
      toast.success(`Archived "${name}"`, {
        action: {
          label: 'Undo',
          onClick: () => clientsApi.unarchive(id!)
            .then(() => { toast.success(`Restored "${name}"`); invalidateClientRelatedCaches(qc) })
            .catch(() => toast.error('Failed to undo archive')),
        },
      })
    },
  })

  const unarchiveMutation = useMutation({
    mutationFn: () => clientsApi.unarchive(id!),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: keys.clients.detail(id!) })
      const previous = qc.getQueryData(keys.clients.detail(id!))
      qc.setQueryData(keys.clients.detail(id!), (old: any) =>
        old ? { ...old, data: { ...old.data, archivedAt: null } } : old
      )
      return { previous }
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.previous) qc.setQueryData(keys.clients.detail(id!), ctx.previous)
      toast.error('Failed to unarchive client')
    },
    onSettled: () => {
      invalidateClientRelatedCaches(qc)
    },
    onSuccess: () => {
      toast.success('Client unarchived')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => clientsApi.softDelete(id!),
    onSuccess: () => {
      const name = data?.data?.name ?? 'Client'
      toast.success(`"${name}" moved to Recently Deleted`, {
        action: {
          label: 'Undo',
          onClick: () => recentlyDeletedApi.restore('client', id!)
            .then(() => {
              toast.success(`Restored "${name}"`)
              invalidateClientRelatedCaches(qc)
              qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
              navigate(`/clients/${id}`)
            })
            .catch(() => toast.error('Failed to undo delete')),
        },
      })
      navigate('/clients')
    },
    onSettled: () => {
      invalidateClientRelatedCaches(qc)
      qc.invalidateQueries({ queryKey: keys.recentlyDeleted })
    },
  })

  if (isLoading) return <SkeletonDetail />
  if (!data?.data) return <EmptyState icon={Users} title="Client not found" />

  const c = data.data

  return (
    <div className="space-y-6">
      <BackButton to="/clients" />
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>{c.name}</h1>
            {c.archivedAt && (
              <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                Archived
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {c.email && <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{c.email}</span>}
            {c.phone && <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{c.phone}</span>}
            {c.company && <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{c.company}</span>}
          </div>
          {c.notes && <p className="text-sm mt-2" style={{ color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>{c.notes}</p>}
        </div>
        {/* Actions */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {c.archivedAt ? (
            <button
              onClick={() => unarchiveMutation.mutate()}
              disabled={unarchiveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg disabled:opacity-50 transition-colors"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
            >
              <Archive className="w-4 h-4" /> Unarchive
            </button>
          ) : (
            <button
              onClick={() => archiveMutation.mutate()}
              disabled={archiveMutation.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg disabled:opacity-50 transition-colors"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
            >
              <Archive className="w-4 h-4" /> Archive
            </button>
          )}
          <button
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors text-red-500 hover:bg-red-50 dark:hover:bg-red-950"
          >
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      </div>

      {/* Portal access */}
      <PortalAccessSection clientId={id!} />

      {/* Linked projects */}
      {c.projectClients && c.projectClients.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold mb-3" style={{ color: 'var(--text-secondary)' }}>Linked Projects</h2>
          <div className="space-y-2">
            {c.projectClients.map((pc: any) => {
              const isMain = !!pc.mainProject
              const proj = pc.mainProject ?? pc.subProject
              if (!proj) return null
              const to = isMain ? `/projects/${proj.id}` : `/projects/${proj.mainProjectId}/sub/${proj.id}`
              return (
                <button
                  key={pc.id}
                  onClick={() => navigate(to)}
                  className="w-full text-left rounded-lg border overflow-hidden flex transition-colors hover:border-zinc-300 dark:hover:border-zinc-600"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
                >
                  {isMain && proj.colorTag && (
                    <div className="w-1.5 self-stretch flex-shrink-0" style={{ backgroundColor: `var(--tag-${proj.colorTag}, var(--border-default))` }} />
                  )}
                  <div className="flex-1 px-4 py-3 min-w-0">
                    <div className="flex items-center gap-2">
                      {isMain && <ColorDot colorTag={proj.colorTag} />}
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{proj.name}</p>
                      <StatusBadge status={proj.status} />
                      {!isMain && (
                        <span className="text-xs px-1.5 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                          Sub-project
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                      {pc.role && (
                        <span className="text-xs capitalize" style={{ color: 'var(--text-muted)' }}>
                          Role: {pc.role}
                        </span>
                      )}
                      {proj.description && (
                        <span className="text-xs truncate max-w-xs" style={{ color: 'var(--text-muted)' }}>
                          {proj.description}
                        </span>
                      )}
                      {proj.targetDate && (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Due {formatDate(proj.targetDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete client"
        description={`Move "${c.name}" to Recently Deleted? You can restore it within 30 days.`}
        confirmLabel="Delete"
        destructive
        loading={deleteMutation.isPending}
      />
    </div>
  )
}
