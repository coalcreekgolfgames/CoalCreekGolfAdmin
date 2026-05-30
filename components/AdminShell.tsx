import Link from 'next/link'
import type { ReactNode } from 'react'
import { logoutAction } from '@/app/actions'
import { AdminButton } from '@/components/AdminButton'

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/tournaments', label: 'Tournaments' },
  { href: '/rounds/pending', label: 'Rounds' },
] as const

export function AdminShell({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="min-h-screen bg-[#F4F0E7]">
      <header className="border-b border-[#DDD4C5] bg-[#FFFDF8]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-5">
          <div>
            <div className="text-xl font-black tracking-tight text-[#18341D]">Coal Creek Admin</div>
            <div className="text-sm text-[#5F655C]">Coal Creek Yardage Book administration</div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <nav className="flex items-center gap-2 rounded-full border border-[#DDD4C5] bg-white/80 p-1 text-sm font-semibold text-[#5F655C]">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-full px-4 py-2 transition hover:bg-[#F4F0E7] hover:text-[#18341D]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <form action={logoutAction}>
              <AdminButton type="submit" variant="secondary">
                Log Out
              </AdminButton>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-8 overflow-hidden rounded-[32px] border border-[#24432A] bg-[linear-gradient(135deg,#132117,#21452A_58%,#2D6233)] p-8 text-white shadow-[0_24px_60px_rgba(19,33,23,0.22)]">
          <div className="text-xs font-bold uppercase tracking-[0.28em] text-[#D7C08A]">Coal Creek Admin</div>
          <h1 className="mt-3 text-4xl font-black tracking-tight">{title}</h1>
          {subtitle ? (
            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/85">{subtitle}</p>
          ) : null}
        </div>

        {children}
      </main>
    </div>
  )
}
