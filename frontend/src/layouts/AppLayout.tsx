import { useSession } from '../hooks/useSession'
import { navigationFor } from '../lib/navItems'
import { HyperspaceLayout } from './HyperspaceLayout'

/** The professional area (/app): Hyperspace. The patient portal (MyChart) keeps its own shell. */
export function AppLayout() {
  const { user } = useSession()
  if (!user || user.role === 'patient') return null
  return <HyperspaceLayout navigation={navigationFor(user)} />
}
