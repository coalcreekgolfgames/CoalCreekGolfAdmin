import { AdminShell } from '@/components/AdminShell'
import { AdminCard } from '@/components/AdminCard'
import { requireAdmin } from '@/lib/auth/require-admin'

export default async function PlaceholderPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requireAdmin()
  const { id } = await params

  return (
    <AdminShell title="Tournament Rounds" subtitle={`Tournament ID: ${id}`}>
      <AdminCard>
        <div className="text-xs font-bold uppercase tracking-[0.22em] text-[#B6924F]">Next Build Slice</div>
        <div className="mt-3 text-2xl font-black text-[#18341D]">Tournament Rounds</div>
        <div className="mt-3 text-sm leading-6 text-[#5F655C]">
          This placeholder page is ready for the rounds list, oversight tools, and admin round review.
        </div>
      </AdminCard>
    </AdminShell>
  )
}
