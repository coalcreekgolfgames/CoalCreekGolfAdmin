import type { ReactNode } from 'react'

export function AdminCard({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`rounded-[24px] border border-[#DDD4C5] bg-[#FFFDF8] p-6 shadow-sm ${className}`}>
      {children}
    </div>
  )
}
