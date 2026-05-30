import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { AdminButton } from '@/components/AdminButton'
import { requireAdmin } from '@/lib/auth/require-admin'
import { adminTestingEnabled } from '@/lib/admin/testing'
import { createClient } from '@/lib/supabase/server'
import { createTestUsersAction, deleteTestUsersAction } from './actions'
import { notFound } from 'next/navigation'

const TEST_USERS = Array.from({ length: 8 }, (_, i) => {
  const n = i + 1
  return {
    email: `test.golfer${n}@example.test`,
    first_name: 'Test',
    last_name: `Golfer${n}`,
  }
})

export default async function TestingUsersPage() {
  if (!adminTestingEnabled()) notFound()
  await requireAdmin()
  const supabase = await createClient()

  const emails = TEST_USERS.map((u) => u.email)

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, is_active, created_at')
    .in('email', emails)
    .order('email', { ascending: true })

  const existingByEmail = new Map((profiles ?? []).map((p) => [p.email, p]))

  return (
    <AdminShell
      title="Testing Users"
      subtitle="Create or remove eight temporary golfers for tournament testing."
    >
      <div className="grid gap-5 lg:grid-cols-[360px,1fr]">
        <div className="space-y-5">
          <AdminCard>
            <div className="text-lg font-bold text-slate-900">Actions</div>
            <p className="mt-2 text-sm text-slate-600">
              These test users all use the same password from your server action setup.
            </p>

            <div className="mt-5 flex flex-col gap-3">
              <form action={createTestUsersAction}>
                <AdminButton type="submit" className="w-full">
                  Create 8 Test Users
                </AdminButton>
              </form>

              <form action={deleteTestUsersAction}>
                <AdminButton type="submit" variant="secondary" className="w-full">
                  Delete 8 Test Users
                </AdminButton>
              </form>
            </div>
          </AdminCard>

          <AdminCard>
            <div className="text-lg font-bold text-slate-900">Password</div>
            <div className="mt-2 text-sm text-slate-600">
              The current script uses:
            </div>
            <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3 font-mono text-sm text-slate-900">
              TempPass123!
            </div>
          </AdminCard>
        </div>

        <AdminCard>
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <div className="text-lg font-bold text-slate-900">Expected test users</div>
              <div className="text-sm text-slate-600">
                This shows the names, emails, and whether each profile exists right now.
              </div>
            </div>
            <div className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">
              {(profiles ?? []).length} / 8 found
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-sm text-slate-500">
                  <th className="pb-2 pr-4">First</th>
                  <th className="pb-2 pr-4">Last</th>
                  <th className="pb-2 pr-4">Email</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {TEST_USERS.map((user) => {
                  const existing = existingByEmail.get(user.email)

                  return (
                    <tr key={user.email} className="rounded-xl bg-slate-50 text-sm text-slate-800">
                      <td className="rounded-l-xl px-4 py-3 font-semibold">{user.first_name}</td>
                      <td className="px-4 py-3 font-semibold">{user.last_name}</td>
                      <td className="px-4 py-3">{user.email}</td>
                      <td className="px-4 py-3">
                        {existing ? (
                          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                            Exists
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs font-bold text-slate-700">
                            Missing
                          </span>
                        )}
                      </td>
                      <td className="rounded-r-xl px-4 py-3">
                        {existing?.created_at ? String(existing.created_at).slice(0, 10) : '-'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </AdminCard>
      </div>
    </AdminShell>
  )
}
