import { Navigate } from 'react-router-dom'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { ErrorState } from '../components/ErrorState'
import { SplashGate } from '../components/SplashGate'
import { useSession } from '../hooks/useSession'
import { homePathForRole } from '../lib/navigation'

export function RootRedirect() {
  const { isLoading, isServerError, refetch, user } = useSession()
  if (isLoading) return <LoadingSpinner />
  if (isServerError) return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <ErrorState message="Não foi possível ligar ao myVita. Verifica a ligação e tenta novamente." onRetry={() => refetch()} />
    </div>
  )
  return (
    <SplashGate>
      <Navigate to={user ? homePathForRole(user.role) : '/login'} replace />
    </SplashGate>
  )
}
