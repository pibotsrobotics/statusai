import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { authApi, type AuthUser } from '@/lib/api'
import { queryClient } from '@/lib/query'

interface AuthCtx {
  user: AuthUser | null
  isLoading: boolean
  logout: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

export function useAuth() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    authApi.me()
      .then(res => {
        setUser(res.data)
        // Redirect client users to portal if they land on admin routes
        if (res.data.role === 'client' && !location.pathname.startsWith('/portal')) {
          navigate('/portal', { replace: true })
        }
        // Redirect admin users away from portal
        if (res.data.role === 'admin' && location.pathname.startsWith('/portal')) {
          navigate('/', { replace: true })
        }
      })
      .catch(() => {
        setUser(null)
        if (location.pathname.startsWith('/portal')) {
          if (!location.pathname.startsWith('/portal/login')) {
            navigate('/portal/login', { replace: true })
          }
        } else if (!location.pathname.startsWith('/login')) {
          navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true })
        }
      })
      .finally(() => setIsLoading(false))
  }, [])

  const logout = async () => {
    try { await authApi.logout() } catch {}
    setUser(null)
    queryClient.clear()
    navigate('/login', { replace: true })
  }

  return <Ctx.Provider value={{ user, isLoading, logout }}>{children}</Ctx.Provider>
}
