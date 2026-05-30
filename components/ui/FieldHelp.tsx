"use client"

import { useEffect, useId, useRef, useState } from 'react'

type FieldHelpProps = {
  text: string
  label?: string
}

export function FieldHelp({ text, label = 'Help' }: FieldHelpProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const tooltipId = useId()

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent | PointerEvent) {
      const target = event.target as Node | null
      if (!target) return
      if (buttonRef.current?.contains(target)) return
      if (panelRef.current?.contains(target)) return
      setOpen(false)
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  return (
    <span className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={tooltipId}
        onClick={() => setOpen((current) => !current)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        className="ml-2 inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#21452A] bg-[#FFFDF8] text-[11px] font-black text-[#21452A] transition hover:bg-[#EDF8EE] focus:outline-none focus:ring-2 focus:ring-[#DDECDD]"
      >
        ?
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={tooltipId}
          role="tooltip"
          className="absolute left-0 top-7 z-20 w-[260px] rounded-2xl border border-[#D7D0C2] bg-[#FFFDF8] px-4 py-3 text-sm leading-6 text-[#18341D] shadow-lg"
        >
          {text}
        </div>
      ) : null}
    </span>
  )
}
