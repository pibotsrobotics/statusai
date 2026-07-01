import { RouterProvider } from 'react-router-dom'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { Toaster } from 'sonner'
import { router } from './router'
import { queryClient, queryPersister } from './lib/query'
import { useResumePausedMutationsOnReconnect } from './hooks/useConnectionStatus'
import { useDualDbErrorHandling } from './hooks/useDualDbErrorHandling'

/**
 * Side-effect-only wiring component. Lives under the persist provider so
 * the cache is hydrated before its hooks run.
 *
 *   useResumePausedMutationsOnReconnect — replays queued offline writes
 *   useDualDbErrorHandling             — classifies + toasts errors;
 *                                        invalidates queries on reconnect;
 *                                        suppresses noise while offline
 *
 * Realtime is wired *inside* AppLayout (it depends on the user being logged
 * in — no point opening an SSE connection on the login screen).
 */
function OfflineQueueWiring() {
  useResumePausedMutationsOnReconnect()
  useDualDbErrorHandling()
  return null
}

export default function App() {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryPersister,
        // 24h max age; stale entries get purged on hydrate.
        maxAge: 24 * 60 * 60 * 1000,
        // Bump buster on cache-breaking changes (rare).
        buster: 'v1',
      }}
      onSuccess={() => {
        // Cache hydrated — kick paused mutations in case we came back online
        // BEFORE the app booted (e.g. user reopened a tab after a flight).
        queryClient.resumePausedMutations()
          .then(() => queryClient.invalidateQueries())
          .catch(() => { /* per-mutation error handlers surface this */ })
      }}
    >
      <OfflineQueueWiring />
      <RouterProvider router={router} />
      <Toaster position="bottom-right" richColors closeButton />
    </PersistQueryClientProvider>
  )
}
