import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark' | 'system'

function applyTheme(theme: Theme) {
  const root = document.documentElement
  if (theme === 'dark') root.classList.add('dark')
  else if (theme === 'light') root.classList.remove('dark')
  else {
    // system
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) root.classList.add('dark')
    else root.classList.remove('dark')
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => {
    return (localStorage.getItem('theme') as Theme | null) ?? 'system'
  })

  useEffect(() => {
    applyTheme(theme)
    localStorage.setItem('theme', theme)
  }, [theme])

  const toggle = () => {
    // Use the effective current state (what's on the DOM) so toggling from 'system' works correctly
    const isDark = document.documentElement.classList.contains('dark')
    setThemeState(isDark ? 'light' : 'dark')
  }
  const setTheme = (t: Theme) => setThemeState(t)

  return { theme, toggle, setTheme }
}
