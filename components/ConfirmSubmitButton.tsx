'use client'

import type { ButtonHTMLAttributes, ReactNode, MouseEvent } from 'react'
import { AdminButton } from '@/components/AdminButton'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode
  confirmMessage: string
  variant?: 'primary' | 'secondary' | 'danger'
}

export function ConfirmSubmitButton({
  children,
  confirmMessage,
  onClick,
  ...props
}: Props) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    const ok = window.confirm(confirmMessage)
    if (!ok) {
      event.preventDefault()
      return
    }

    onClick?.(event)
  }

  return (
    <AdminButton {...props} onClick={handleClick}>
      {children}
    </AdminButton>
  )
}
