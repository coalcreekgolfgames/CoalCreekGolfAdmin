import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { findGuestClaimCandidates } from '@/lib/queries/groups'
import { requireAdmin } from '@/lib/auth/require-admin'
import { adminTestingEnabled } from '@/lib/admin/testing'
import { notFound } from 'next/navigation'

export default async function TestingGuestClaimsPage({
  searchParams,
}: {
  searchParams: Promise<{ first?: string; last?: string }>
}) {
  if (!adminTestingEnabled()) notFound()
  await requireAdmin()
  const { first = '', last = '' } = await searchParams

  const candidates =
    first && last ? await findGuestClaimCandidates(first, last) : []

  return (
    <AdminShell
      title="Testing Guest Claims"
      subtitle="Search by first and last name to preview the data source for the later onboarding question."
    >
      <div className="grid gap-5 lg:grid-cols-[360px,1fr]">
        <AdminCard>
          <div className="text-lg font-bold text-slate-900">Search Match Candidates</div>
          <div className="mt-2 text-sm text-slate-600">
            This simulates the signup lookup: “Did you play with App User on last round date?”
          </div>

          <form method="get" className="mt-5 grid gap-3">
            <input
              name="first"
              defaultValue={first}
              placeholder="First name"
              className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
            />
            <input
              name="last"
              defaultValue={last}
              placeholder="Last name"
              className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
            />
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#18341D] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#224828]"
            >
              Search Candidates
            </button>
          </form>
        </AdminCard>

        <AdminCard>
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-lg font-bold text-slate-900">Potential Claim Matches</div>
              <div className="text-sm text-slate-600">
                The real user app will ask if the new user played with the app user listed here and then offer to associate past rounds.
              </div>
            </div>
            <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
              {candidates.length} matches
            </div>
          </div>

          {!first || !last ? (
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white p-4 text-sm text-[#5F655C]">
              Enter a first and last name to test the match flow.
            </div>
          ) : candidates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white p-4 text-sm text-[#5F655C]">
              No guest claim candidates found for that name.
            </div>
          ) : (
            <div className="grid gap-4">
              {candidates.map((candidate: any) => (
                <div key={candidate.guest_profile_id} className="rounded-2xl border border-[#E1D9CA] bg-white p-4 shadow-sm">
                  <div className="text-xs font-bold uppercase tracking-[0.16em] text-[#B6924F]">
                    Candidate
                  </div>
                  <div className="mt-2 text-2xl font-black text-[#18341D]">
                    {candidate.display_name}
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A857B]">
                        App User
                      </div>
                      <div className="mt-2 font-black text-[#18341D]">
                        {candidate.owner_first_name} {candidate.owner_last_name}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A857B]">
                        Last Round
                      </div>
                      <div className="mt-2 font-black text-[#18341D]">
                        {candidate.last_round_date ?? 'No rounds yet'}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F8F5EE] p-4">
                      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8A857B]">
                        Rounds Found
                      </div>
                      <div className="mt-2 font-black text-[#18341D]">
                        {candidate.rounds_count}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 text-sm leading-6 text-[#5F655C]">
                    Example onboarding prompt: “Did you play with {candidate.owner_first_name} {candidate.owner_last_name}
                    {candidate.last_round_date ? ` on ${candidate.last_round_date}` : ''}?”
                  </div>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>
    </AdminShell>
  )
}
