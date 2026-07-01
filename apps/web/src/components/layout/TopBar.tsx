import { Search, Menu } from 'lucide-react'
import { Breadcrumbs } from './Breadcrumbs'
import { ConnectionStatusPill } from '../ConnectionStatus'

interface TopBarProps {
  onSearchOpen: () => void
  onMenuOpen: () => void
}

export function TopBar({ onSearchOpen, onMenuOpen }: TopBarProps) {
  return (
    <header
      className="h-14 flex items-center px-4 gap-3 border-b flex-shrink-0"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
    >
      {/* Hamburger — mobile only */}
      <button
        onClick={onMenuOpen}
        className="md:hidden p-2 -ml-1 rounded-md transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 min-w-[44px] min-h-[44px] flex items-center justify-center"
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" style={{ color: 'var(--text-secondary)' }} />
      </button>

      <div className="flex-1 min-w-0">
        <Breadcrumbs />
      </div>

      <ConnectionStatusPill />

      <button
        onClick={onSearchOpen}
        className="flex items-center gap-2 px-3 py-1.5 rounded-md text-sm transition-colors border min-h-[44px]"
        style={{
          backgroundColor: 'var(--bg-primary)',
          borderColor: 'var(--border-default)',
          color: 'var(--text-muted)',
        }}
        aria-label="Search"
      >
        <Search className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Search…</span>
        <kbd className="hidden sm:inline text-xs font-mono px-1 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-surface-hover)' }}>⌘K</kbd>
      </button>
    </header>
  )
}
