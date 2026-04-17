import Link from 'next/link'
import { TournamentForm } from '@/components/tournaments/TournamentForm'
import { requireAdmin } from '@/lib/auth/require-admin'

export default async function NewTournamentPage() {
  await requireAdmin()

  return (
    <div className="min-h-screen bg-[#F4F0E7]">
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-6 py-5">
          <div>
            <div className="text-xl font-bold text-slate-900">Golf Tournament Admin</div>
            <div className="text-sm text-slate-500">Owner portal</div>
          </div>

          <nav className="flex items-center gap-4 text-sm font-semibold text-slate-700">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/tournaments">Tournaments</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-8">
        <TournamentForm />
      </main>
    </div>
  )
}
