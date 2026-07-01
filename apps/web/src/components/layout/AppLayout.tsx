import { useState, useEffect } from 'react'
import { Outlet, useLocation, useNavigate, NavLink } from 'react-router-dom'
import { Plus, LayoutDashboard, CheckSquare, FolderOpen, Search } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { MobileSheet } from './MobileSheet'
import { CommandPalette } from '../CommandPalette'
import { ErrorBoundary } from '../ErrorBoundary'
import { GlobalFetchProgress } from '../GlobalFetchProgress'
import { ShortcutsOverlay } from '../ShortcutsOverlay'
import { Dialog } from '../Dialog'
import { TaskCreateDialog } from '../TaskCreateDialog'
import { QuickCreateModal } from '../QuickCreateModal'
import { useShortcut, registerShortcut } from '@/hooks/useShortcut'
import { useShortcutBinding, useCustomShortcuts } from '@/hooks/useShortcuts'
import { BUILTIN_ACTIONS, getBinding, subscribeToShortcutChanges } from '@/lib/shortcutsConfig'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { useRealtime } from '@/hooks/useRealtime'
import { useKeepAlive } from '@/hooks/useKeepAlive'
import { useAuth } from '@/features/auth/AuthProvider'
import { prefetchRoute } from '@/lib/routePrefetch'

const COLLAPSED_KEY = 'sidebar_collapsed'

function LayoutInner() {
  // Realtime SSE — opens once per logged-in session, watches Supabase
  // changes via the API and invalidates affected queries automatically.
  // EventSource handles reconnect internally; no UI plumbing required.
  // (No-op in prod where Render's proxy buffers SSE — dashboard polling
  // takes over there.)
  useRealtime()

  // Keep-alive ping — every 10 min while the tab is visible AND the user
  // is signed in. Stops Render Free's 15-min idle hibernation from biting
  // the user mid-session. `useAuth().user` is null while logged out, so
  // the ping is paused on the login screen.
  const { user } = useAuth()
  useKeepAlive({ enabled: user != null })

  // Idle-time warm-up: after first paint, prefetch the chunks + list data for
  // the routes the user is most likely to hit next from the dashboard. Done
  // with requestIdleCallback so we never compete with critical rendering.
  // Equivalent to <link rel="modulepreload"> but works with Vite's hashed
  // chunk filenames since we use the same dynamic import the router does.
  useEffect(() => {
    if (!user) return
    const ric: (cb: () => void) => number =
      (window as any).requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200))
    const id = ric(() => {
      prefetchRoute('/projects')
      prefetchRoute('/tasks')
    })
    return () => {
      const cancel = (window as any).cancelIdleCallback ?? window.clearTimeout
      cancel(id)
    }
  }, [user])
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true')
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [quickCreateOpen, setQuickCreateOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  const navigate = useNavigate()
  const location = useLocation()

  // Extract project context from current path for pre-selection
  // Matches: /projects/:mainId and /projects/:mainId/sub/:subId
  const projectMatch = location.pathname.match(/^\/projects\/([^/]+)(?:\/sub\/([^/]+))?/)
  const contextMainProjectId = projectMatch?.[1] ?? ''
  const contextSubProjectId = projectMatch?.[2] ?? ''

  const handleCollapse = (v: boolean) => {
    setCollapsed(v)
    localStorage.setItem(COLLAPSED_KEY, String(v))
  }

  // Close mobile sidebar on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  // Hide FAB on login/settings pages
  const hideFab = location.pathname === '/login' || location.pathname.startsWith('/settings')

  // Global shortcuts.
  //
  // Function-type actions are wired by hand here (they toggle local state).
  // Navigation actions are read from BUILTIN_ACTIONS and registered in a loop
  // below so they're driven entirely by the central registry — adding a new
  // navigation shortcut means appending to BUILTIN_ACTIONS, nothing else.
  //
  // useShortcut() re-registers when `keys` changes, so user-edited bindings
  // take effect instantly without a reload.
  // ── Function-type built-ins ─────────────────────────────────────────────
  // Each call to useShortcutBinding returns the current binding for that
  // action, re-rendering when the user changes it. useShortcut re-registers
  // when `keys` changes, so edits take effect instantly without a reload.
  const paletteMetaKeys     = useShortcutBinding('palette.open.meta')
  const paletteCtrlKeys     = useShortcutBinding('palette.open.ctrl')
  const quickCreateKeys     = useShortcutBinding('quickCreate.launcher')
  const quickAddKeys        = useShortcutBinding('quickAdd.fab')
  const newTaskKeys         = useShortcutBinding('task.newFullForm')
  const showShortcutsKeys   = useShortcutBinding('shortcuts.show')

  useShortcut(paletteMetaKeys, () => setSearchOpen(v => !v))
  useShortcut(paletteCtrlKeys, () => setSearchOpen(v => !v))
  useShortcut('escape', () => {
    setSearchOpen(false)
    setMobileOpen(false)
    setQuickAddOpen(false)
    setQuickCreateOpen(false)
    setShortcutsOpen(false)
  })
  useShortcut(quickCreateKeys,   () => setQuickCreateOpen(v => !v))
  useShortcut(quickAddKeys,      () => setQuickAddOpen(v => !v))
  useShortcut(newTaskKeys,       () => navigate('/tasks/new'))
  useShortcut(showShortcutsKeys, () => setShortcutsOpen(v => !v))

  // Allow non-shortcut UI (e.g. Sidebar footer button) to open the overlay
  useEffect(() => {
    const handler = () => setShortcutsOpen(true)
    window.addEventListener('shortcuts:open', handler)
    return () => window.removeEventListener('shortcuts:open', handler)
  }, [])

  // ── Navigation built-ins + custom shortcuts (registered imperatively) ───
  // Hooks can't be called in a loop whose length changes, so we batch all
  // dynamic shortcut registration through a single useEffect. The effect
  // tears down + re-installs whenever any binding or the custom list changes.
  const customShortcuts = useCustomShortcuts()

  // A counter that bumps on every shortcut-config change. Used as an effect
  // dependency so the navigation registrations refresh even though we don't
  // have a per-binding state for each navigation action.
  const [shortcutsRev, setShortcutsRev] = useState(0)
  useEffect(() => subscribeToShortcutChanges(() => setShortcutsRev(r => r + 1)), [])

  useEffect(() => {
    const unregisters: Array<() => void> = []

    for (const action of BUILTIN_ACTIONS) {
      if (action.type !== 'navigation' || !action.target) continue
      const keys = getBinding(action.id)
      if (!keys) continue
      unregisters.push(registerShortcut(keys, () => navigate(action.target!)))
    }

    for (const s of customShortcuts) {
      if (!s.keys) continue
      unregisters.push(registerShortcut(s.keys, () => navigate(s.target)))
    }

    return () => unregisters.forEach(u => u())
  }, [customShortcuts, navigate, shortcutsRev])

  const handleQuickAddSuccess = (taskId: string) => {
    setQuickAddOpen(false)
    navigate(`/tasks/${taskId}`)
  }

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <GlobalFetchProgress />
      {/* Sidebar — desktop only */}
      <div className="hidden md:flex flex-shrink-0">
        <Sidebar collapsed={collapsed} onCollapse={handleCollapse} />
      </div>

      {/* Mobile sidebar sheet */}
      <MobileSheet open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <Sidebar collapsed={false} onCollapse={() => {}} />
      </MobileSheet>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopBar
          onSearchOpen={() => setSearchOpen(true)}
          onMenuOpen={() => setMobileOpen(true)}
        />
        <main className="flex-1 overflow-y-auto pb-16 md:pb-0">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile bottom nav — visible only on mobile */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)', height: '56px' }}>
        {[
          { to: '/',         icon: LayoutDashboard, label: 'Dashboard', exact: true },
          { to: '/tasks',    icon: CheckSquare,     label: 'Tasks',     exact: false },
          { to: '/projects', icon: FolderOpen,      label: 'Projects',  exact: false },
        ].map(({ to, icon: Icon, label, exact }) => (
          <NavLink
            key={to}
            to={to}
            end={exact}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-4 py-2 text-[10px] font-medium transition-colors ${isActive ? '' : ''}`
            }
            style={({ isActive }) => ({
              color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
            })}
          >
            <Icon className="w-5 h-5" />
            {label}
          </NavLink>
        ))}
        <button
          onClick={() => setSearchOpen(true)}
          className="flex flex-col items-center gap-0.5 px-4 py-2 text-[10px] font-medium transition-colors"
          style={{ color: 'var(--text-muted)' }}
        >
          <Search className="w-5 h-5" />
          Search
        </button>
      </nav>

      {/* FAB — quick-add task */}
      {!hideFab && (
        <button
          onClick={() => setQuickAddOpen(true)}
          aria-label="Create new task (c)"
          className="fixed bottom-[70px] md:bottom-6 right-6 z-40 w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform duration-150 ease-out hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
          style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
        >
          <Plus className="w-5 h-5" strokeWidth={2.5} />
        </button>
      )}

      {/* Quick-add dialog */}
      <Dialog open={quickAddOpen} onClose={() => setQuickAddOpen(false)} title="New Task" size="md">
        <TaskCreateDialog
          initialMainProjectId={contextMainProjectId}
          initialSubProjectId={contextSubProjectId}
          onSuccess={handleQuickAddSuccess}
          onCancel={() => setQuickAddOpen(false)}
        />
      </Dialog>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <QuickCreateModal
        open={quickCreateOpen}
        onClose={() => setQuickCreateOpen(false)}
        contextMainProjectId={contextMainProjectId}
        contextSubProjectId={contextSubProjectId}
      />
    </div>
  )
}

export function AppLayout() {
  return (
    <AuthProvider>
      <LayoutInner />
    </AuthProvider>
  )
}
