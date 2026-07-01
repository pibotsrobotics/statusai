import { useEffect } from 'react'

/**
 * Sets document.title to "[page] — Machine".
 * Call at the top of each page component.
 *
 * @param title  The page-specific part (e.g. "Dashboard", "Tasks", "Fix auth bug")
 */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    const prev = document.title
    if (title) {
      document.title = `${title} — Machine`
    }
    return () => {
      document.title = prev
    }
  }, [title])
}
