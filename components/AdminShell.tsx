import Link from 'next/link'
import type { ReactNode } from 'react'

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
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-5">
          <div>
            <div className="text-xl font-bold text-slate-900">Golf Tournament Admin</div>
            <div className="text-sm text-slate-500">Owner portal</div>
          </div>

          <nav className="flex items-center gap-5 text-sm font-semibold text-slate-700">
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/tournaments">Tournaments</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-8 overflow-hidden rounded-[32px] border border-black/5 bg-[linear-gradient(135deg,#18341D,#2F5A35_55%,#1F4A29)] p-8 text-white shadow-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.28em] text-[#D7C08A]">Admin Workspace</div>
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
