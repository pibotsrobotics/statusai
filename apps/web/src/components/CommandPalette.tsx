import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command } from 'cmdk'
import { useQuery } from '@tanstack/react-query'
import { searchApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { ColorDot } from './ColorDot'
import { StatusBadge } from './StatusBadge'
import {
  Search, FileText, Layers, Users, FolderOpen, NotebookPen,
  LayoutDashboard, CheckSquare, Archive, Trash2, Settings,
  ScrollText, Keyboard, MessageSquare, Plus,
} from 'lucide-react'
import { formatDate } from '@/lib/utils'

interface Props {
  open: boolean
  onClose: () => void
}

// ── Static nav destinations ───────────────────────────────────────────────────
// keywords: extra terms to match against (not displayed)

const NAV_ITEMS = [
  {
    group: 'Pages',
    items: [
      { label: 'Dashboard',        path: '/',                  Icon: LayoutDashboard, keywords: 'home overview' },
      { label: 'Tasks',            path: '/tasks',             Icon: CheckSquare,     keywords: 'todos work items open in progress' },
      { label: 'Projects',         path: '/projects',          Icon: FolderOpen,      keywords: 'main project list' },
      { label: 'Clients',          path: '/clients',           Icon: Users,           keywords: 'customers contacts people' },
      { label: 'Reports',          path: '/reports',           Icon: FileText,        keywords: 'reports documents files write' },
      { label: 'Meetings',         path: '/meetings',          Icon: NotebookPen,     keywords: 'calendar schedule calls' },
      { label: 'Client Requests',  path: '/client-requests',   Icon: MessageSquare,   keywords: 'requests portal inbox' },
      { label: 'Archived',         path: '/archived',          Icon: Archive,         keywords: 'archive hidden' },
      { label: 'Recently Deleted', path: '/recently-deleted',  Icon: Trash2,          keywords: 'deleted trash bin restore' },
    ],
  },
  {
    group: 'Settings',
    items: [
      { label: 'Settings › General',       path: '/settings',             Icon: Settings,   keywords: 'account password theme appearance' },
      { label: 'Settings › System Logs',   path: '/settings?tab=logs',    Icon: ScrollText,  keywords: 'logs audit history activity errors debug' },
      { label: 'Settings › Shortcuts',     path: '/settings?tab=shortcuts', Icon: Keyboard,  keywords: 'keyboard shortcuts hotkeys keybindings' },
    ],
  },
  {
    group: 'Create',
    items: [
      { label: 'New Task',    path: '/tasks/new',    Icon: Plus,       keywords: 'create add task' },
      { label: 'New Project', path: '/projects/new', Icon: FolderOpen, keywords: 'create add project' },
      { label: 'New Client',  path: '/clients/new',  Icon: Users,      keywords: 'create add client' },
      { label: 'New Report',  path: '/reports/new',  Icon: FileText,   keywords: 'create add report write' },
    ],
  },
]

function matchesQuery(item: { label: string; keywords: string }, q: string): boolean {
  if (!q) return true
  const haystack = `${item.label} ${item.keywords}`.toLowerCase()
  return q.toLowerCase().split(' ').every(word => haystack.includes(word))
}

// ── Component ─────────────────────────────────────────────────────────────────

export function CommandPalette({ open, onClose }: Props) {
  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 150)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    if (!open) { setQ(''); setDebouncedQ('') }
    else requestAnimationFrame(() => inputRef.current?.focus())
  }, [open])

  const { data, isLoading } = useQuery({
    queryKey: keys.search(debouncedQ),
    queryFn: () => searchApi.search(debouncedQ),
    enabled: debouncedQ.length > 1,
  })

  const go = useCallback((path: string) => {
    // Handle settings tab deep links
    if (path.includes('?tab=')) {
      const [base, qs] = path.split('?')
      const params = new URLSearchParams(qs)
      navigate(base, { state: { tab: params.get('tab') } })
    } else {
      navigate(path)
    }
    onClose()
  }, [navigate, onClose])

  // Filter static nav items by query
  const filteredNav = useMemo(() => {
    if (!q) return NAV_ITEMS
    return NAV_ITEMS.map(group => ({
      ...group,
      items: group.items.filter(item => matchesQuery(item, q)),
    })).filter(g => g.items.length > 0)
  }, [q])

  const results = data?.data
  const hasDynamicResults = results && (
    (results.mainProjects?.length ?? 0) + (results.subProjects?.length ?? 0) +
    (results.tasks?.length ?? 0) + (results.clients?.length ?? 0) +
    (results.meetings?.length ?? 0) + (results.reports?.length ?? 0) > 0
  )
  const hasStaticResults = filteredNav.some(g => g.items.length > 0)

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[13vh] px-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        className="relative w-full max-w-lg rounded-xl shadow-2xl overflow-hidden"
        style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-default)' }}
      >
        <Command shouldFilter={false}>
          {/* Search input */}
          <div className="flex items-center px-4 border-b" style={{ borderColor: 'var(--border-default)' }}>
            <Search className="w-4 h-4 mr-2 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
            <Command.Input
              ref={inputRef}
              value={q}
              onValueChange={setQ}
              placeholder="Search or jump to…"
              className="flex-1 py-3.5 text-sm bg-transparent outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
            <kbd className="text-xs px-1.5 py-0.5 rounded font-mono ml-2 flex-shrink-0"
              style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)', border: '1px solid var(--border-default)' }}>
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[60vh] overflow-y-auto py-2">

            {/* Loading skeleton */}
            {isLoading && debouncedQ.length > 1 && (
              <div className="space-y-1 px-3 py-2">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-8 rounded-lg animate-pulse" style={{ backgroundColor: 'var(--bg-surface-hover)' }} />
                ))}
              </div>
            )}

            {/* Dynamic search results */}
            {hasDynamicResults && (
              <>
                {results!.mainProjects?.length > 0 && (
                  <Command.Group heading="Projects">
                    {results!.mainProjects.map(p => (
                      <Command.Item key={p.id} value={p.id} onSelect={() => go(`/projects/${p.id}`)}>
                        <ColorDot colorTag={p.colorTag} />
                        <span className="flex-1 truncate">{p.name}</span>
                        <StatusBadge status={p.status} />
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {results!.subProjects?.length > 0 && (
                  <Command.Group heading="Sub-Projects">
                    {results!.subProjects.map(sp => (
                      <Command.Item key={sp.id} value={sp.id} onSelect={() => go(`/projects/${sp.mainProjectId}/sub/${sp.id}`)}>
                        <Layers className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="flex-1 truncate">{sp.name}</span>
                        <span className="text-xs truncate max-w-[120px]" style={{ color: 'var(--text-muted)' }}>{sp.subtitle}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {results!.tasks?.length > 0 && (
                  <Command.Group heading="Tasks">
                    {results!.tasks.map(t => (
                      <Command.Item key={t.id} value={t.id} onSelect={() => go(`/tasks/${t.id}`)}>
                        <CheckSquare className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="flex-1 truncate">{t.title}</span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <ColorDot colorTag={t.colorTag} />
                          <span className="text-xs truncate max-w-[100px]" style={{ color: 'var(--text-muted)' }}>{t.projectName}</span>
                        </div>
                        <StatusBadge status={t.status} />
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {results!.clients?.length > 0 && (
                  <Command.Group heading="Clients">
                    {results!.clients.map(c => (
                      <Command.Item key={c.id} value={c.id} onSelect={() => go(`/clients/${c.id}`)}>
                        <Users className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="flex-1 truncate">{c.name}</span>
                        {c.company && <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>{c.company}</span>}
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {results!.meetings?.length > 0 && (
                  <Command.Group heading="Meetings">
                    {results!.meetings.map(m => (
                      <Command.Item key={m.id} value={m.id} onSelect={() => go(`/meetings/${m.id}`)}>
                        <NotebookPen className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="flex-1 truncate">{m.title}</span>
                        <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>{formatDate(m.meetingDate)}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}

                {results!.reports?.length > 0 && (
                  <Command.Group heading="Reports">
                    {results!.reports.map(r => (
                      <Command.Item key={r.id} value={r.id} onSelect={() => go(`/reports/${r.id}`)}>
                        <FileText className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                        <span className="flex-1 truncate">{r.title}</span>
                        {r.projectName && (
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <ColorDot colorTag={r.colorTag} />
                            <span className="text-xs truncate max-w-[100px]" style={{ color: 'var(--text-muted)' }}>{r.projectName}</span>
                          </div>
                        )}
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
              </>
            )}

            {/* Static navigation items — always shown, filtered by query */}
            {filteredNav.map(group => (
              <Command.Group key={group.group} heading={group.group}>
                {group.items.map(item => (
                  <Command.Item key={item.path} value={item.path} onSelect={() => go(item.path)}>
                    <item.Icon className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <span className="flex-1 truncate" style={{ color: 'var(--text-primary)' }}>{item.label}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            ))}

            {/* Empty state — only when user has typed something with no matches */}
            {debouncedQ.length > 1 && !isLoading && !hasDynamicResults && !hasStaticResults && (
              <Command.Empty>
                <span style={{ color: 'var(--text-muted)' }}>No results for "{debouncedQ}"</span>
              </Command.Empty>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  )
}
