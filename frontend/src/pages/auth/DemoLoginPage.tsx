import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Logo'
import { SESSION_QUERY_KEY } from '../../hooks/useSession'
import { toUserMessage } from '../../lib/errorMessages'
import { homePathForRole } from '../../lib/navigation'
import { localDemo, type DemoProfile } from '../../services/localDemo'
// DEMO only (this page is compiled out of production builds): the same AI-generated,
// fictitious faces the DEMO accounts use as their profile photos.
import anaPhoto from '../../assets/demo/ana.jpg'
import miguelPhoto from '../../assets/demo/miguel.jpg'
import sofiaPhoto from '../../assets/demo/sofia.jpg'

const profiles: { id: DemoProfile; name: string; role: string; portal: string; initials: string; photo: string }[] = [
  { id: 'doctor', name: 'Dr. Miguel Santos', role: 'Médico', portal: 'Hyperspace', initials: 'MS', photo: miguelPhoto },
  { id: 'patient', name: 'Ana Ferreira', role: 'Paciente', portal: 'MyChart', initials: 'AF', photo: anaPhoto },
  { id: 'admin', name: 'Sofia Costa', role: 'Administradora', portal: 'Administração', initials: 'SC', photo: sofiaPhoto },
]

export function DemoLoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const selection = useMutation({
    mutationFn: localDemo.select,
    onSuccess: (user) => {
      queryClient.clear()
      queryClient.setQueryData(SESSION_QUERY_KEY, user)
      navigate(homePathForRole(user.role), { replace: true })
    },
  })

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-4xl">
        <div className="mb-8 text-center">
          <p className="flex items-center justify-center gap-2.5 text-2xl font-bold tracking-tight text-slate-900"><Logo size="auth" alt="" /> myVita</p>
          <span className="mt-4 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-bold tracking-widest text-amber-900">MODO DEMO LOCAL</span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Escolhe um perfil</h1>
          <p className="mt-2 text-slate-600">Contas e registos inteiramente fictícios, numa base de dados separada.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {profiles.map((profile) => (
            <button key={profile.id} type="button" disabled={selection.isPending}
              onClick={() => selection.mutate(profile.id)}
              className="group flex flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 pb-7 pt-8 text-center transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_24px_48px_-28px_rgba(32,41,54,0.35)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60">
              <img src={profile.photo} alt="" className="h-24 w-24 rounded-full object-cover ring-4 ring-slate-50" />
              <strong className="mt-5 block text-xl font-bold tracking-tight text-slate-900">{profile.name}</strong>
              <span className="mt-1 block text-sm text-slate-600">{profile.role} · {profile.portal}</span>
              <span className="mt-6 inline-flex h-10 items-center rounded-full bg-slate-900 px-6 text-sm font-semibold text-white group-hover:bg-slate-700">Entrar</span>
            </button>
          ))}
        </div>
        {selection.isError && <p role="alert" className="mt-5 text-center text-red-700">{toUserMessage(selection.error)}</p>}
      </div>
    </main>
  )
}
