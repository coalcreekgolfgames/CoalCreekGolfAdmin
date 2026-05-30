import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { requireAdmin } from '@/lib/auth/require-admin'
import { adminTestingEnabled } from '@/lib/admin/testing'
import { getOwnedGuestProfiles, getOwnedPlayGroups } from '@/lib/queries/groups'
import {
  addGuestToGroupAction,
  createPlayGroupAction,
  snapshotRoundFromGroupAction,
} from './actions'
import { notFound } from 'next/navigation'

export default async function TestingGroupsPage() {
  if (!adminTestingEnabled()) notFound()
  const { user } = await requireAdmin()
  const [groups, guestProfiles] = await Promise.all([
    getOwnedPlayGroups(user.id),
    getOwnedGuestProfiles(user.id),
  ])

  return (
    <AdminShell
      title="Testing Groups"
      subtitle="Create foursomes, add named guests, and snapshot rounds so the guest claim foundation has real data to work with."
    >
      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <div className="space-y-5">
          <AdminCard>
            <div className="text-lg font-bold text-slate-900">Create Group</div>
            <form action={createPlayGroupAction} className="mt-4 grid gap-3">
              <input
                name="name"
                placeholder="Saturday Foursome"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              />
              <select
                name="group_type"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
                defaultValue="casual"
              >
                <option value="casual">Casual</option>
                <option value="mini_game">Mini Game</option>
                <option value="tournament">Tournament</option>
              </select>
              <select
                name="default_size"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
                defaultValue="4"
              >
                <option value="4">4 Players</option>
                <option value="3">3 Players</option>
                <option value="2">2 Players</option>
                <option value="1">1 Player</option>
              </select>
              <AdminButton type="submit" className="w-full">Create Group</AdminButton>
            </form>
          </AdminCard>

          <AdminCard>
            <div className="text-lg font-bold text-slate-900">Add Named Guest</div>
            <form action={addGuestToGroupAction} className="mt-4 grid gap-3">
              <select
                name="group_id"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
                defaultValue=""
              >
                <option value="" disabled>Select group</option>
                {groups.map((group: any) => (
                  <option key={group.id} value={group.id}>{group.name}</option>
                ))}
              </select>
              <input
                name="first_name"
                placeholder="First name"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              />
              <input
                name="last_name"
                placeholder="Last name"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              />
              <select
                name="seat_order"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
                defaultValue="1"
              >
                <option value="1">Seat 1</option>
                <option value="2">Seat 2</option>
                <option value="3">Seat 3</option>
                <option value="4">Seat 4</option>
              </select>
              <label className="flex items-center gap-3 rounded-2xl border border-[#D7D0C2] bg-white px-4 py-3 text-sm text-[#18341D]">
                <input type="checkbox" name="is_scorekeeper" />
                Make this guest the scorekeeper
              </label>
              <AdminButton type="submit" className="w-full">Add Guest</AdminButton>
            </form>
          </AdminCard>

          <AdminCard>
            <div className="text-lg font-bold text-slate-900">Snapshot Test Round</div>
            <div className="mt-2 text-sm text-slate-600">
              Copies the current group membership into round participants so claim suggestions have real round history to read.
            </div>
            <form action={snapshotRoundFromGroupAction} className="mt-4 grid gap-3">
              <select
                name="group_id"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
                defaultValue=""
              >
                <option value="" disabled>Select group</option>
                {groups.map((group: any) => (
                  <option key={group.id} value={group.id}>{group.name}</option>
                ))}
              </select>
              <input
                name="course_name"
                placeholder="Coal Creek"
                className="min-h-12 rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
              />
              <AdminButton type="submit" className="w-full">Create Round Snapshot</AdminButton>
            </form>
          </AdminCard>
        </div>

        <div className="space-y-5">
          <AdminCard>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-lg font-bold text-slate-900">Groups</div>
                <div className="text-sm text-slate-600">
                  Weekend play foundation: a foursome first, then tournament overlays later.
                </div>
              </div>
              <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                {groups.length} groups
              </div>
            </div>

            <div className="grid gap-4">
              {groups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D7D0C2] bg-white p-4 text-sm text-[#5F655C]">
                  No groups yet.
                </div>
              ) : (
                groups.map((group: any) => {
                  const members = [...(group.play_group_members ?? [])]
                    .sort((a, b) => a.seat_order - b.seat_order)

                  return (
                    <div key={group.id} className="rounded-2xl border border-[#E1D9CA] bg-white p-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xl font-black text-[#18341D]">{group.name}</div>
                          <div className="mt-1 text-sm text-[#5F655C]">
                            {group.group_type} · Default size {group.default_size}
                          </div>
                        </div>
                        <div className="rounded-full bg-[#F4F0E7] px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-[#18341D]">
                          {members.length} members
                        </div>
                      </div>

                      <div className="mt-4 grid gap-3">
                        {members.length === 0 ? (
                          <div className="text-sm text-[#5F655C]">No members yet.</div>
                        ) : (
                          members.map((member: any) => (
                            <div key={member.id} className="rounded-2xl bg-[#F8F5EE] px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <div className="font-black text-[#18341D]">
                                    {member.user_id
                                      ? `App user ${member.user_id.slice(0, 8)}`
                                      : `${member.guest_first_name} ${member.guest_last_name}`}
                                  </div>
                                  <div className="text-sm text-[#5F655C]">
                                    Seat {member.seat_order} · {member.role}
                                  </div>
                                </div>
                                {!member.user_id && member.guest_profile_id ? (
                                  <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8A857B]">
                                    guest profile saved
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </AdminCard>

          <AdminCard>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <div className="text-lg font-bold text-slate-900">Saved Guest Profiles</div>
                <div className="text-sm text-slate-600">
                  These names are reusable and feed the later guest-to-account claim flow.
                </div>
              </div>
              <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
                {guestProfiles.length} guests
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-2">
                <thead>
                  <tr className="text-left text-sm text-slate-500">
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">Rounds</th>
                    <th className="pb-2 pr-4">Last Round</th>
                    <th className="pb-2">State</th>
                  </tr>
                </thead>
                <tbody>
                  {guestProfiles.map((guest: any) => (
                    <tr key={guest.id} className="rounded-xl bg-slate-50 text-sm text-slate-800">
                      <td className="rounded-l-xl px-4 py-3 font-semibold">{guest.display_name}</td>
                      <td className="px-4 py-3">{guest.rounds_count ?? 0}</td>
                      <td className="px-4 py-3">{guest.last_round_date ?? '-'}</td>
                      <td className="rounded-r-xl px-4 py-3">
                        {guest.claimed_by_user_id ? (
                          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                            Claimed
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                            Guest
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AdminCard>
        </div>
      </div>
    </AdminShell>
  )
}
