import { useMyAvatarUrl } from '../hooks/useMyAvatarUrl'
import { Avatar } from './Avatar'

/** Top of "O meu perfil" in every area: the person's photo (or initials), name and account type. */
export function ProfileHeader({ name, subtitle }: { name: string; subtitle: string }) {
  const photoUrl = useMyAvatarUrl()
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-slate-50 p-5">
      <Avatar name={name} size="xl" photoUrl={photoUrl} />
      <div className="min-w-0">
        <p className="truncate text-xl font-semibold text-slate-900">{name}</p>
        <p className="text-sm text-slate-500">{subtitle}</p>
      </div>
    </div>
  )
}
