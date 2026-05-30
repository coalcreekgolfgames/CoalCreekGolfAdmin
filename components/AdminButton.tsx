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
      ? 'border border-[#21452A] bg-[#21452A] text-white hover:bg-[#2D6233]'
      : variant === 'danger'
        ? 'border border-[#8E2C20] bg-[#8E2C20] text-white hover:bg-[#A63627]'
        : 'border border-[#D7D0C2] bg-[#FFFDF8] text-[#18341D] hover:bg-[#F4F0E7]'

  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center rounded-2xl px-4 py-2 text-sm font-semibold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
