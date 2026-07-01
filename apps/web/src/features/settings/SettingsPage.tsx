import { useState, useCallback, useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { usePageTitle } from '@/hooks/usePageTitle'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { authApi, logsApi, backupsApi, type AuditLog, type BackupLog } from '@/lib/api'
import { useTheme } from '@/hooks/useTheme'
import { toast } from 'sonner'
import { useAuth } from '@/features/auth/AuthProvider'
import { formatDate, cn } from '@/lib/utils'
import { Settings, ScrollText, Keyboard, RefreshCw, ChevronLeft, ChevronRight, Search, X, HardDriveDownload, CheckCircle2, AlertTriangle, XCircle, Clock } from 'lucide-react'
import { GoogleCalendarCard } from './GoogleCalendarCard'
import { DataManagementCard } from './DataManagementCard'
import { ShortcutsEditor } from './ShortcutsEditor'

// ── General Tab ───────────────────────────────────────────────────────────────

function GeneralTab() {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const passwordMutation = useMutation({
    mutationFn: () => authApi.changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success('Password changed')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPassword || !newPassword) { toast.error('All fields required'); return }
    if (newPassword !== confirmPassword) { toast.error('Passwords do not match'); return }
    if (newPassword.length < 8) { toast.error('Password must be at least 8 characters'); return }
    passwordMutation.mutate()
  }

  return (
    <div className="space-y-8 max-w-lg">
      {/* Account */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Account</h2>
        <div className="rounded-lg border p-4 space-y-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{user?.name}</p>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{user?.email}</p>
        </div>
      </section>

      {/* Integrations */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Integrations</h2>
        <GoogleCalendarCard />
      </section>

      {/* Appearance */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Appearance</h2>
        <div className="rounded-lg border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>Theme</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Choose your preferred appearance</p>
            </div>
            <div className="flex gap-1 p-1 rounded-lg" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>
              {(['light', 'dark', 'system'] as const).map(t => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  className="px-3 py-1 text-xs rounded-md capitalize transition-colors"
                  style={theme === t ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' } : { color: 'var(--text-muted)' }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Change Password */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Change Password</h2>
        <form onSubmit={handlePasswordSubmit} className="rounded-lg border p-4 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          {[
            { label: 'Current password', value: currentPassword, set: setCurrentPassword },
            { label: 'New password', value: newPassword, set: setNewPassword },
            { label: 'Confirm new password', value: confirmPassword, set: setConfirmPassword },
          ].map(f => (
            <div key={f.label}>
              <label className="text-xs font-medium block mb-1" style={{ color: 'var(--text-secondary)' }}>{f.label}</label>
              <input type="password" value={f.value} onChange={e => f.set(e.target.value)} className="w-full text-sm rounded-lg border px-3 py-2 outline-none" style={{ backgroundColor: 'var(--bg-primary)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }} />
            </div>
          ))}
          <button type="submit" disabled={passwordMutation.isPending} className="px-4 py-2 text-sm font-medium rounded-lg" style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}>
            {passwordMutation.isPending ? 'Saving…' : 'Change Password'}
          </button>
        </form>
      </section>

      {/* Data Management — export + danger-zone wipe */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Data Management</h2>
        <DataManagementCard />
      </section>
    </div>
  )
}

// ── Log Level Colors ──────────────────────────────────────────────────────────

const ACTION_COLORS: Record<string, { bg: string; text: string }> = {
  created:       { bg: '#dcfce7', text: '#15803d' },
  create:        { bg: '#dcfce7', text: '#15803d' },
  update:        { bg: '#dbeafe', text: '#1d4ed8' },
  delete:        { bg: '#fee2e2', text: '#dc2626' },
  'hard-delete': { bg: '#fce7f3', text: '#be185d' },
  restore:       { bg: '#e0e7ff', text: '#4338ca' },
  'restore-deleted': { bg: '#e0e7ff', text: '#4338ca' },
  archive:       { bg: '#fef3c7', text: '#92400e' },
  transition:    { bg: '#f3e8ff', text: '#7e22ce' },
  login:         { bg: '#f0fdf4', text: '#166534' },
  logout:        { bg: '#fff7ed', text: '#9a3412' },
}

function ActionBadge({ action }: { action: string }) {
  const color = ACTION_COLORS[action.toLowerCase()] ?? { bg: 'var(--bg-surface-hover)', text: 'var(--text-muted)' }
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium capitalize whitespace-nowrap"
      style={{ backgroundColor: color.bg, color: color.text }}
    >
      {action}
    </span>
  )
}

function EntityTypeBadge({ type }: { type: string }) {
  return (
    <span
      className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono border"
      style={{ backgroundColor: 'var(--bg-surface-hover)', borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
    >
      {type}
    </span>
  )
}

function LogRow({ log }: { log: AuditLog }) {
  const [expanded, setExpanded] = useState(false)
  const hasDiff = log.beforeJson || log.afterJson

  return (
    <div
      className={cn('border-b last:border-0 transition-colors', hasDiff ? 'cursor-pointer hover:bg-[var(--bg-surface-hover)]' : '')}
      style={{ borderColor: 'var(--border-default)' }}
      onClick={() => hasDiff && setExpanded(e => !e)}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        {/* Timestamp */}
        <span className="text-xs tabular-nums whitespace-nowrap mt-0.5 w-32 flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
          {new Date(log.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
        </span>

        {/* Action badge */}
        <div className="flex-shrink-0 mt-0.5">
          <ActionBadge action={log.action} />
        </div>

        {/* Entity */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <EntityTypeBadge type={log.entityType} />
            {log.entityName && (
              <span className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{log.entityName}</span>
            )}
            {!log.entityName && (
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>{log.entityId.slice(0, 8)}…</span>
            )}
          </div>
          {log.actor && (
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              by {log.actor.name ?? log.actor.email}
            </p>
          )}
        </div>

        {/* Expand hint */}
        {hasDiff && (
          <span className="text-xs flex-shrink-0 mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {expanded ? '▲ hide' : '▼ diff'}
          </span>
        )}
      </div>

      {/* Diff panel */}
      {expanded && hasDiff && (
        <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {log.beforeJson && (
            <div>
              <p className="text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>Before</p>
              <pre
                className="text-xs rounded-lg p-3 overflow-x-auto max-h-48"
                style={{ backgroundColor: '#fee2e2', color: '#991b1b', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
              >
                {JSON.stringify(JSON.parse(log.beforeJson), null, 2)}
              </pre>
            </div>
          )}
          {log.afterJson && (
            <div>
              <p className="text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>After</p>
              <pre
                className="text-xs rounded-lg p-3 overflow-x-auto max-h-48"
                style={{ backgroundColor: '#dcfce7', color: '#166534', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
              >
                {JSON.stringify(JSON.parse(log.afterJson), null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Logs Tab ──────────────────────────────────────────────────────────────────

function LogsTab() {
  const qc = useQueryClient()
  const [page, setPage] = useState(1)
  const [entityType, setEntityType] = useState('all')
  const [action, setAction] = useState('all')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  // Debounce search input
  const handleSearchChange = useCallback((val: string) => {
    setSearch(val)
    clearTimeout((handleSearchChange as any).__t)
    ;(handleSearchChange as any).__t = setTimeout(() => {
      setDebouncedSearch(val)
      setPage(1)
    }, 300)
  }, [])

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['logs', page, entityType, action, debouncedSearch],
    queryFn: () => logsApi.list({ page, entityType, action, search: debouncedSearch || undefined }),
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  })

  const { data: filtersData } = useQuery({
    queryKey: ['logs-filters'],
    queryFn: () => logsApi.filters(),
    staleTime: 60_000,
    // Filter dropdowns enumerate distinct entityTypes / actions ever logged.
    // That set rarely changes; no need to refetch every alt-tab.
    refetchOnWindowFocus: false,
  })

  const logs = data?.data ?? []
  const meta = data?.meta
  const filters = filtersData?.data

  const resetFilters = () => {
    setEntityType('all')
    setAction('all')
    setSearch('')
    setDebouncedSearch('')
    setPage(1)
  }

  const hasFilters = entityType !== 'all' || action !== 'all' || search !== ''

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Search */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
          <input
            value={search}
            onChange={e => handleSearchChange(e.target.value)}
            placeholder="Search logs…"
            className="w-full text-sm rounded-lg border pl-8 pr-3 py-2 outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
          />
          {search && (
            <button onClick={() => handleSearchChange('')} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 focus-visible:ring-2 focus-visible:ring-zinc-400/50 rounded">
              <X className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            </button>
          )}
        </div>

        {/* Entity type filter */}
        <select
          value={entityType}
          onChange={e => { setEntityType(e.target.value); setPage(1) }}
          className="text-sm rounded-lg border px-2.5 py-2 outline-none"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        >
          <option value="all">All entities</option>
          {(filters?.entityTypes ?? []).map(t => <option key={t} value={t}>{t}</option>)}
        </select>

        {/* Action filter */}
        <select
          value={action}
          onChange={e => { setAction(e.target.value); setPage(1) }}
          className="text-sm rounded-lg border px-2.5 py-2 outline-none"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
        >
          <option value="all">All actions</option>
          {(filters?.actions ?? []).map(a => <option key={a} value={a}>{a}</option>)}
        </select>

        {/* Reset */}
        {hasFilters && (
          <button
            onClick={resetFilters}
            className="flex items-center gap-1 text-xs px-2.5 py-2 rounded-lg border"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
          >
            <X className="w-3 h-3" /> Reset
          </button>
        )}

        {/* Refresh */}
        <button
          onClick={() => qc.invalidateQueries({ queryKey: ['logs'] })}
          className={cn('p-2 rounded-lg border transition-colors', isFetching && 'opacity-50 pointer-events-none')}
          style={{ borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
          title="Refresh"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
        </button>
      </div>

      {/* Meta bar */}
      {meta && (
        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>{meta.total.toLocaleString()} log{meta.total !== 1 ? 's' : ''}{hasFilters ? ' (filtered)' : ''}</span>
          <span>Page {meta.page} of {meta.totalPages || 1}</span>
        </div>
      )}

      {/* Log table */}
      <div className="rounded-xl border overflow-hidden" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        {isLoading ? (
          <div className="space-y-0">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3 border-b last:border-0 animate-pulse" style={{ borderColor: 'var(--border-default)' }}>
                <div className="h-3 w-28 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
                <div className="h-5 w-16 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
                <div className="h-3 flex-1 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
              </div>
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-16">
            <ScrollText className="w-10 h-10 mx-auto mb-3 opacity-20" style={{ color: 'var(--text-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{hasFilters ? 'No logs match your filters' : 'No audit logs yet'}</p>
          </div>
        ) : (
          <div>
            {logs.map(log => <LogRow key={log.id} log={log} />)}
          </div>
        )}
      </div>

      {/* Pagination */}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg border disabled:opacity-40"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>

          {/* Page numbers */}
          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(7, meta.totalPages) }, (_, i) => {
              const total = meta.totalPages
              let p: number
              if (total <= 7) p = i + 1
              else if (page <= 4) p = i + 1
              else if (page >= total - 3) p = total - 6 + i
              else p = page - 3 + i
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className="w-8 h-8 text-xs rounded-lg border font-medium"
                  style={page === p
                    ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)', borderColor: 'var(--text-primary)' }
                    : { borderColor: 'var(--border-default)', color: 'var(--text-muted)' }}
                >
                  {p}
                </button>
              )
            })}
          </div>

          <button
            onClick={() => setPage(p => Math.min(meta.totalPages, p + 1))}
            disabled={page >= meta.totalPages}
            className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg border disabled:opacity-40"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  )
}

// ── Shortcuts Tab ─────────────────────────────────────────────────────────────
// Implementation lives in ShortcutsEditor.tsx — supports editing built-ins and
// adding fully-custom shortcuts that navigate to any in-app URL.
function ShortcutsTab() {
  return <ShortcutsEditor />
}

// ── Settings Page ─────────────────────────────────────────────────────────────

type Tab = 'general' | 'logs' | 'backups' | 'shortcuts'

const TABS: { id: Tab; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { id: 'general',   label: 'General',     Icon: ({ className }) => <Settings className={className} /> },
  { id: 'logs',      label: 'System Logs', Icon: ({ className }) => <ScrollText className={className} /> },
  { id: 'backups',   label: 'Backups',     Icon: ({ className }) => <HardDriveDownload className={className} /> },
  { id: 'shortcuts', label: 'Shortcuts',   Icon: ({ className }) => <Keyboard className={className} /> },
]

export function SettingsPage() {
  const location = useLocation()
  usePageTitle('Settings')
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    const cal = searchParams.get('calendar')
    if (cal === 'connected') {
      toast.success('Google Calendar connected successfully!')
      setSearchParams({})
    } else if (cal === 'error') {
      const reason = searchParams.get('reason') ?? 'unknown error'
      toast.error(`Google Calendar connection failed: ${reason}`)
      setSearchParams({})
    }
  }, [])

  const [tab, setTab] = useState<Tab>(() => {
    const t = (location.state as { tab?: string } | null)?.tab
    if (t === 'logs' || t === 'shortcuts' || t === 'backups') return t
    return 'general'
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>Settings</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Manage your account, preferences, and system logs.</p>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 border-b overflow-x-auto" style={{ borderColor: 'var(--border-default)' }}>
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
              tab === id ? '' : 'hover:opacity-80'
            )}
            style={tab === id
              ? { borderColor: 'var(--text-primary)', color: 'var(--text-primary)' }
              : { borderColor: 'transparent', color: 'var(--text-muted)' }
            }
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div>
        {tab === 'general'   && <GeneralTab />}
        {tab === 'logs'      && <LogsTab />}
        {tab === 'backups'   && <BackupsTab />}
        {tab === 'shortcuts' && <ShortcutsTab />}
      </div>
    </div>
  )
}

// ── Backups Tab ─────────────────────────────────────────────────────────────
// Reads from /api/v1/backups (admin-only). All writes to backup_log come from
// the Pi script via direct psql — no manual trigger from the web app.

function BackupsTab() {
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['backups'],
    queryFn: () => backupsApi.list(90),
    // Polled lightly so a backup that ran while the user has the page open
    // shows up without a manual refresh. Not aggressive — the data updates
    // at most once per night.
    refetchInterval: 60_000,
    refetchOnWindowFocus: false,
  })

  const rows = data?.data ?? []
  const latestSuccessAt = data?.meta.latestSuccessAt ?? null

  const banner = computeBanner(latestSuccessAt)

  return (
    <div className="space-y-5">
      {/* Status banner */}
      <div className="rounded-lg border px-4 py-3 flex items-center gap-3"
           style={{ backgroundColor: banner.bg, borderColor: banner.border, color: banner.fg }}>
        <banner.Icon className="w-5 h-5 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{banner.title}</p>
          {banner.detail && <p className="text-xs mt-0.5 opacity-80">{banner.detail}</p>}
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="text-xs px-2 py-1 rounded border opacity-80 hover:opacity-100"
          style={{ borderColor: banner.border, color: banner.fg }}
          title="Refresh"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
        </button>
      </div>

      {/* Help */}
      <details className="text-xs rounded-lg border px-4 py-3"
               style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}>
        <summary className="cursor-pointer font-medium" style={{ color: 'var(--text-primary)' }}>
          How backups work · How to restore
        </summary>
        <div className="mt-3 space-y-2 leading-relaxed">
          <p>A Raspberry Pi at home runs a script every night at 3 AM IST that takes a full <code>pg_dump</code> of this Supabase database, encrypts it with <code>age</code>, and stores the file locally. The row you see here is metadata the Pi writes back into the database after each run.</p>
          <p><b>Retention:</b> 7 daily + 4 weekly + 12 monthly. Old files are pruned automatically.</p>
          <p><b>To restore</b> (only do this if you really mean to overwrite the live DB):</p>
          <pre className="overflow-x-auto p-2 rounded text-[11px] font-mono whitespace-pre"
               style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}>
{`# 1. Copy the encrypted dump off the Pi
scp pi@<pi>:~/machine-backup/dumps/<file>.dump.age ./

# 2. Decrypt with your private age key
age -d -i ~/age-key.txt -o restore.dump <file>.dump.age

# 3. Restore (DESTRUCTIVE — drops existing tables)
pg_restore -d "$DATABASE_URL" --clean --if-exists --no-owner restore.dump

# 4. Delete the decrypted file
rm restore.dump`}
          </pre>
        </div>
      </details>

      {/* Table */}
      <div className="rounded-xl border overflow-hidden"
           style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
        {isLoading ? (
          <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>Loading…</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No backups yet. Once the Pi script runs (manually or via cron), entries will appear here.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}>
                <th className="text-left px-4 py-2 font-medium text-xs uppercase tracking-wide">When</th>
                <th className="text-left px-4 py-2 font-medium text-xs uppercase tracking-wide">Status</th>
                <th className="text-right px-4 py-2 font-medium text-xs uppercase tracking-wide">Duration</th>
                <th className="text-right px-4 py-2 font-medium text-xs uppercase tracking-wide">Size</th>
                <th className="text-right px-4 py-2 font-medium text-xs uppercase tracking-wide">Tables</th>
                <th className="text-left px-4 py-2 font-medium text-xs uppercase tracking-wide">From</th>
                <th className="text-left px-4 py-2 font-medium text-xs uppercase tracking-wide">Filename</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => <BackupRow key={row.id} row={row} />)}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function BackupRow({ row }: { row: BackupLog }) {
  return (
    <tr className="border-t" style={{ borderColor: 'var(--border-default)' }}>
      <td className="px-4 py-2.5 align-top" style={{ color: 'var(--text-primary)' }}>
        <div className="text-sm">{formatDateTime(row.startedAt)}</div>
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>{relativeTime(row.startedAt)}</div>
      </td>
      <td className="px-4 py-2.5 align-top"><StatusPill status={row.status} /></td>
      <td className="px-4 py-2.5 align-top text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
        {row.durationMs != null ? `${(row.durationMs / 1000).toFixed(1)}s` : '—'}
      </td>
      <td className="px-4 py-2.5 align-top text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
        {row.bytes != null ? formatBytes(row.bytes) : '—'}
      </td>
      <td className="px-4 py-2.5 align-top text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
        {row.tableCount ?? '—'}
      </td>
      <td className="px-4 py-2.5 align-top text-xs" style={{ color: 'var(--text-muted)' }}>{row.piHostname ?? '—'}</td>
      <td className="px-4 py-2.5 align-top text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
        <div className="truncate max-w-[280px]" title={row.filename ?? ''}>{row.filename ?? '—'}</div>
        {row.error && (
          <div className="text-xs mt-1 font-sans" style={{ color: '#dc2626' }}>{row.error}</div>
        )}
      </td>
    </tr>
  )
}

function StatusPill({ status }: { status: string }) {
  if (status === 'success') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
            style={{ backgroundColor: '#dcfce7', color: '#15803d' }}>
        <CheckCircle2 className="w-3 h-3" /> Success
      </span>
    )
  }
  if (status === 'failure') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
            style={{ backgroundColor: '#fee2e2', color: '#b91c1c' }}>
        <XCircle className="w-3 h-3" /> Failed
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
          style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>
      <Clock className="w-3 h-3" /> In progress
    </span>
  )
}

// Banner colours based on age of the latest successful backup.
//   <30h → green     (last night ran fine, OR earlier today)
//   30-72h → amber   (missed a day, but not yet alarming)
//   >72h or null → red
function computeBanner(latestSuccessAt: string | null) {
  if (!latestSuccessAt) {
    return {
      Icon: AlertTriangle,
      bg: '#fee2e2', border: '#fecaca', fg: '#b91c1c',
      title: 'No successful backup on record',
      detail: 'Run the script manually on the Pi to verify the setup is working.',
    }
  }
  const ageMs = Date.now() - new Date(latestSuccessAt).getTime()
  const hrs = ageMs / 3_600_000
  if (hrs < 30) {
    return {
      Icon: CheckCircle2,
      bg: '#dcfce7', border: '#bbf7d0', fg: '#15803d',
      title: `Last successful backup: ${relativeTime(latestSuccessAt)}`,
      detail: `Next scheduled run: 3:00 AM IST.`,
    }
  }
  if (hrs < 72) {
    return {
      Icon: AlertTriangle,
      bg: '#fef3c7', border: '#fde68a', fg: '#92400e',
      title: `Last successful backup: ${relativeTime(latestSuccessAt)}`,
      detail: 'A backup window has been missed — check the Pi.',
    }
  }
  return {
    Icon: XCircle,
    bg: '#fee2e2', border: '#fecaca', fg: '#b91c1c',
    title: `No successful backup in ${Math.floor(hrs / 24)} days`,
    detail: 'Backups are stale. Check the Pi cron service and the script logs.',
  }
}

function formatDateTime(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function relativeTime(iso: string) {
  const ms = Date.now() - new Date(iso).getTime()
  const sec = Math.round(ms / 1000)
  if (sec < 60) return 'just now'
  const min = Math.round(sec / 60)
  if (min < 60) return `${min} min ago`
  const hr = Math.round(min / 60)
  if (hr < 24) return `${hr} hr ago`
  const day = Math.round(hr / 24)
  if (day < 14) return `${day} days ago`
  return formatDate(iso)
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
