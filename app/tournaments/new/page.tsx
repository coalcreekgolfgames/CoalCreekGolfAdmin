import Link from 'next/link'
import { AdminShell } from '@/components/AdminShell'
import { AdminButton } from '@/components/AdminButton'
import { TournamentForm } from '@/components/tournaments/TournamentForm'
import { requireAdmin } from '@/lib/auth/require-admin'

export default async function NewTournamentPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  await requireAdmin()
  const { error = '' } = await searchParams

  return (
    <AdminShell
      title="Create Tournament"
      subtitle="Set up a Coal Creek event with tournament basics, scoring rules, and player-ready details."
    >
      <div className="mb-6 flex flex-wrap gap-3">
        <Link href="/tournaments">
          <AdminButton variant="secondary">Back to Tournaments</AdminButton>
        </Link>
      </div>

      {error ? (
        <div className="mb-6 rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-4 py-3 text-sm font-semibold text-[#8E2C20]">
          {error}
        </div>
      ) : null}

      <TournamentForm />
    </AdminShell>
  )
}
