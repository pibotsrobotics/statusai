import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthProvider'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { FolderOpen, MessageSquare, LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'

function PortalInner() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    await logout()
    navigate('/portal/login', { replace: true })
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bg-primary)' }}>
      {/* Top bar */}
      <header
        className="border-b px-6 py-3 flex items-center justify-between"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
      >
        <div className="flex items-center gap-4">
          <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Client Portal
          </span>
          <nav className="flex items-center gap-1">
            <NavLink
              to="/portal"
              end
              className={({ isActive }) =>
                cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors',
                  isActive ? 'font-medium' : 'hover:opacity-80')
              }
              style={({ isActive }) => isActive
                ? { backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }
                : { color: 'var(--text-muted)' }
              }
            >
              <FolderOpen className="w-4 h-4" />
              Projects
            </NavLink>
            <NavLink
              to="/portal/requests"
              className={({ isActive }) =>
                cn('flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm transition-colors',
                  isActive ? 'font-medium' : 'hover:opacity-80')
              }
              style={({ isActive }) => isActive
                ? { backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }
                : { color: 'var(--text-muted)' }
              }
            >
              <MessageSquare className="w-4 h-4" />
              My Requests
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user && (
            <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {user.name ?? user.email}
            </span>
          )}
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors"
            style={{ backgroundColor: 'var(--bg-surface-hover)', color: 'var(--text-muted)' }}
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>

      {/* Submit request FAB */}
      {location.pathname !== '/portal/requests/new' && (
        <div className="fixed bottom-6 right-6 z-40">
          <NavLink
            to="/portal/requests/new"
            className="flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg text-sm font-medium transition-all hover:scale-105"
            style={{ backgroundColor: 'var(--text-primary)', color: 'var(--bg-primary)' }}
          >
            <MessageSquare className="w-4 h-4" />
            Submit Request
          </NavLink>
        </div>
      )}
    </div>
  )
}

export function PortalLayout() {
  return (
    <AuthProvider>
      <PortalInner />
    </AuthProvider>
  )
}
