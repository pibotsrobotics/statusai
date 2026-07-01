import { NavLink } from 'react-router-dom'
import { LayoutDashboard, FolderOpen, CheckSquare, Users, FileText, Archive, Trash2, Settings, Sun, Moon, LogOut, ChevronLeft, ChevronRight, NotebookPen, MessageSquare, CalendarDays, Keyboard } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { useTheme } from '@/hooks/useTheme'
import { getInitials, cn } from '@/lib/utils'
import { clientRequestsApi, calendarApi } from '@/lib/api'
import { keys } from '@/lib/query'
import { Logo } from '@/components/Logo'
import { prefetchRoute } from '@/lib/routePrefetch'

const NAV = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard', exact: true },
  { to: '/projects', icon: FolderOpen, label: 'Projects' },
  { to: '/tasks', icon: CheckSquare, label: 'Tasks' },
  { to: '/meetings', icon: NotebookPen, label: 'Meetings' },
  { to: '/calendar', icon: CalendarDays, label: 'Calendar', calendarBadge: true },
  { to: '/clients', icon: Users, label: 'Clients' },
  { to: '/client-requests', icon: MessageSquare, label: 'Client Requests', badge: true },
  { to: '/reports', icon: FileText, label: 'Reports' },
  { to: '/archived', icon: Archive, label: 'Archived' },
  { to: '/recently-deleted', icon: Trash2, label: 'Recently Deleted' },
]

interface SidebarProps {
  collapsed: boolean
  onCollapse: (v: boolean) => void
}

export function Sidebar({ collapsed, onCollapse }: SidebarProps) {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const isDark = theme === 'dark' || (theme === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  const { data: pendingData } = useQuery({
    queryKey: keys.clientRequests.pendingCount,
    queryFn: () => clientRequestsApi.pendingCount(),
    refetchInterval: 30000,
  })
  const pendingCount: number = pendingData?.data?.count ?? 0

  const { data: calendarInboxData } = useQuery({
    queryKey: keys.calendar.inboxCount,
    queryFn: calendarApi.inboxCount,
    refetchInterval: 60_000,
  })
  const calendarInboxCount: number = (calendarInboxData as any)?.data?.count ?? (calendarInboxData as any)?.count ?? 0

  const { data: calendarAccountData } = useQuery({
    queryKey: keys.calendar.account,
    queryFn: calendarApi.account,
    refetchInterval: 60_000,
  })
  const calendarAccount: any = (calendarAccountData as any)?.data ?? calendarAccountData
  const calendarSyncErrors: number =
    (calendarAccount?.syncErrors?.meetings ?? 0) + (calendarAccount?.syncErrors?.tasks ?? 0)

  return (
    <aside
      className={cn(
        'flex flex-col h-full transition-all duration-200 border-r',
        collapsed ? 'w-14' : 'w-56'
      )}
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      {/* Logo / collapse toggle */}
      <div className={cn('flex items-center h-14 px-3 border-b flex-shrink-0', collapsed ? 'justify-center' : 'justify-between')} style={{ borderColor: 'var(--border-default)' }}>
        {!collapsed ? (
          <div className="flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
            <Logo className="w-5 h-5" />
            <span className="text-sm font-semibold tracking-tight">Machine</span>
          </div>
        ) : (
          <Logo className="w-5 h-5" />
        )}
        <button
          onClick={() => onCollapse(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="p-1 rounded-md transition-colors hidden md:flex items-center justify-center focus-visible:ring-2 focus-visible:ring-zinc-400/50"
          style={{ color: 'var(--text-muted)' }}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 space-y-0.5 px-2 overflow-y-auto">
        {NAV.map(({ to, icon: Icon, label, exact, badge, calendarBadge }: any) => {
          const count = badge ? pendingCount : calendarBadge ? calendarInboxCount : 0
          const showError = calendarBadge && calendarSyncErrors > 0
          return (
            <NavLink
              key={to}
              to={to}
              end={exact}
              onMouseEnter={() => prefetchRoute(to)}
              onFocus={() => prefetchRoute(to)}
              className={({ isActive }) => cn(
                'flex items-center gap-2.5 px-2 py-2 rounded-md text-sm transition-colors',
                collapsed ? 'justify-center' : '',
                isActive
                  ? 'font-medium'
                  : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
              )}
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--bg-surface-hover)' : undefined,
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              })}
              title={collapsed ? label : undefined}
            >
              <span className="relative flex-shrink-0">
                <Icon className="w-4 h-4" />
                {showError && collapsed && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-red-500" title="Calendar sync errors" />
                )}
                {!showError && (badge || calendarBadge) && count > 0 && collapsed && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500" />
                )}
              </span>
              {!collapsed && <span className="flex-1">{label}</span>}
              {!collapsed && showError && (
                <span className="text-xs font-medium px-1.5 py-0.5 rounded-full" style={{ backgroundColor: '#fef2f2', color: '#dc2626' }} title="Calendar sync errors">
                  ⚠ {calendarSyncErrors}
                </span>
              )}
              {!collapsed && !showError && (badge || calendarBadge) && count > 0 && (
                <span className="text-xs font-medium px-1.5 py-0.5 rounded-full" style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>{count}</span>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="flex-shrink-0 border-t px-2 py-2 space-y-0.5" style={{ borderColor: 'var(--border-default)' }}>
        <button
          onClick={() => window.dispatchEvent(new Event('shortcuts:open'))}
          aria-label="Keyboard shortcuts"
          title={collapsed ? 'Keyboard shortcuts (?)' : 'Keyboard shortcuts'}
          className={cn(
            'flex items-center gap-2.5 px-2 py-2 rounded-md text-sm w-full transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50',
            collapsed ? 'justify-center' : ''
          )}
          style={{ color: 'var(--text-secondary)' }}
        >
          <Keyboard className="w-4 h-4 flex-shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Shortcuts</span>
              <kbd className="text-[10px] px-1 py-0.5 rounded font-mono"
                style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)', border: '1px solid var(--border-default)' }}>
                ?
              </kbd>
            </>
          )}
        </button>

        <NavLink
          to="/settings"
          onMouseEnter={() => prefetchRoute('/settings')}
          onFocus={() => prefetchRoute('/settings')}
          className={({ isActive }) => cn(
            'flex items-center gap-2.5 px-2 py-2 rounded-md text-sm transition-colors',
            collapsed ? 'justify-center' : '',
            isActive ? 'font-medium' : ''
          )}
          style={({ isActive }) => ({
            backgroundColor: isActive ? 'var(--bg-surface-hover)' : undefined,
            color: 'var(--text-secondary)',
          })}
          title={collapsed ? 'Settings' : undefined}
        >
          <Settings className="w-4 h-4 flex-shrink-0" />
          {!collapsed && 'Settings'}
        </NavLink>

        <button
          onClick={toggle}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className={cn('flex items-center gap-2.5 px-2 py-2 rounded-md text-sm w-full transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 focus-visible:ring-2 focus-visible:ring-zinc-400/50', collapsed ? 'justify-center' : '')}
          style={{ color: 'var(--text-secondary)' }}
          title={collapsed ? (isDark ? 'Light mode' : 'Dark mode') : undefined}
        >
          {isDark ? <Sun className="w-4 h-4 flex-shrink-0" /> : <Moon className="w-4 h-4 flex-shrink-0" />}
          {!collapsed && (isDark ? 'Light mode' : 'Dark mode')}
        </button>

        {/* User */}
        <div className={cn('flex items-center gap-2 px-2 py-2 rounded-md', collapsed ? 'justify-center' : '')}>
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium flex-shrink-0"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
          >
            {user ? getInitials(user.name ?? user.email) : '?'}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>{user?.name ?? user?.email}</p>
              <button onClick={logout} className="text-xs hover:underline flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                <LogOut className="w-3 h-3" /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
