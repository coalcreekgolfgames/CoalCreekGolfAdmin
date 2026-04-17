import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AdminButton } from '@/components/AdminButton'
import { AdminShell } from '@/components/AdminShell'
import { TournamentAdminControlCenter } from '@/components/tournaments/TournamentAdminControlCenter'
import { requireAdmin } from '@/lib/auth/require-admin'
import { getOwnedTournamentById, getTournamentControlCenterData } from '@/lib/queries/admin'

export default async function TournamentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ view?: string; notice?: string; error?: string; roster_tab?: string }>
}) {
  const { user } = await requireAdmin()
  const { id } = await params
  const { view = 'overview', notice = '', error = '', roster_tab = 'assigned' } = await searchParams

  const tournament = await getOwnedTournamentById(user.id, id).catch(() => null)
  if (!tournament) notFound()

  const data = await getTournamentControlCenterData(user.id, id).catch((loadError) => ({
    tournament,
    roster: [],
    availableProfiles: [],
    availableProfilesError: loadError instanceof Error ? loadError.message : 'Control-center data failed to load.',
    availableProfilesSource: 'page fallback after getTournamentControlCenterData error',
    loaderDebug: [
      {
        query: 'page loader fallback',
        ok: false,
        message: loadError instanceof Error ? loadError.message : 'Control-center data failed to load.',
      },
    ],
    teams: [],
    pairings: [],
    playGroups: [],
  }))

  return (
    <AdminShell
      title={data.tournament.name}
      subtitle={data.tournament.description || 'Tournament control center for players, groups, tee sheets, and scoring setup.'}
    >
      {notice ? (
        <div className="mb-6 rounded-2xl border border-[#C8DEC7] bg-[#EDF8EE] px-4 py-3 text-sm font-semibold text-[#1E6B34]">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-6 rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-4 py-3 text-sm font-semibold text-[#8E2C20]">
          {error}
        </div>
      ) : null}

      <div className="mb-6 flex flex-wrap gap-3">
        <Link href={`/tournaments/${data.tournament.id}/live`}>
          <AdminButton type="button">Live View</AdminButton>
        </Link>
        <Link href={`/tournaments/${data.tournament.id}/disputes`}>
          <AdminButton type="button" variant="secondary">Review Disputes</AdminButton>
        </Link>
        <Link href={`/tournaments/${data.tournament.id}/rounds`}>
          <AdminButton type="button" variant="secondary">View Rounds</AdminButton>
        </Link>
      </div>

      <TournamentAdminControlCenter data={data} view={view} rosterTab={roster_tab} />
    </AdminShell>
  )
}
