import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'danger'
}

export function AdminButton({
  children,
  variant = 'primary',
  className = '',
  ...props
}: Props) {
  const styles =
    variant === 'primary'
      ? 'bg-[#18341D] text-white hover:bg-[#224828]'
      : variant === 'danger'
        ? 'bg-[#8E2C20] text-white hover:bg-[#A63627]'
        : 'border border-[#CFC6B7] bg-white text-[#18341D] hover:bg-[#FAF8F2]'

  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center rounded-2xl px-4 py-2 text-sm font-semibold shadow-sm transition ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
