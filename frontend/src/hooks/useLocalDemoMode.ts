import { useQuery } from '@tanstack/react-query'

/**
 * Local DEMO detection (development builds only; production builds never ask).
 * A failed check is retried and re-run when the window regains focus, so a
 * DEMO API that was restarting when the page loaded does not leave the login
 * stuck on the password form.
 */
export function useLocalDemoStatus() {
  return useQuery({
    queryKey: ['local-demo-mode'],
    queryFn: import.meta.env.DEV ? async () => {
      const { localDemo } = await import('../services/localDemo')
      return (await localDemo.status()) ?? { enabled: false }
    } : async () => ({ enabled: false }),
    enabled: import.meta.env.DEV,
    retry: 2,
    retryDelay: 750,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  })
}

export function useLocalDemoMode() {
  const query = useLocalDemoStatus()
  if (import.meta.env.DEV && query.isPending) return null
  return import.meta.env.DEV && query.data?.enabled === true
}
