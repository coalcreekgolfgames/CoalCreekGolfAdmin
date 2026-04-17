'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

type Option = {
  id: string
  label: string
  searchText?: string
}

type Props = {
  name: string
  options: Option[]
  placeholder: string
  emptyMessage: string
  errorMessage?: string | null
  defaultSelectedId?: string | null
  className?: string
}

export function SearchableEntityPicker({
  name,
  options,
  placeholder,
  emptyMessage,
  errorMessage,
  defaultSelectedId,
  className = '',
}: Props) {
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const initialOption = useMemo(
    () => options.find((option) => option.id === defaultSelectedId) ?? null,
    [defaultSelectedId, options],
  )
  const [query, setQuery] = useState(initialOption?.label ?? '')
  const [selectedId, setSelectedId] = useState(initialOption?.id ?? '')
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    setQuery(initialOption?.label ?? '')
    setSelectedId(initialOption?.id ?? '')
  }, [initialOption])

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const normalizedQuery = query.trim().toLowerCase()
  const filteredOptions = useMemo(() => {
    const next = normalizedQuery
      ? options.filter((option) => {
          const haystack = `${option.label} ${option.searchText ?? ''}`.toLowerCase()
          return haystack.includes(normalizedQuery)
        })
      : options

    return next
  }, [normalizedQuery, options])

  function handleSelect(option: Option) {
    setSelectedId(option.id)
    setQuery(option.label)
    setIsOpen(false)
  }

  function handleChange(value: string) {
    setQuery(value)
    setIsOpen(true)
    if (value !== initialOption?.label) {
      setSelectedId('')
    }
  }

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <input type="hidden" name={name} value={selectedId} />
      <input
        type="text"
        value={query}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={() => setIsOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
        className="min-h-12 w-full rounded-2xl border border-[#D7D0C2] bg-white px-4 text-[#18341D]"
      />
      {errorMessage ? (
        <div className="mt-2 rounded-2xl border border-[#F2C7C0] bg-[#FFF4F1] px-3 py-2 text-sm text-[#8E2C20]">
          {errorMessage}
        </div>
      ) : null}
      {isOpen && !errorMessage ? (
        <div className="absolute z-20 mt-2 max-h-80 w-full overflow-y-auto rounded-2xl border border-[#D7D0C2] bg-white shadow-lg">
          {filteredOptions.length > 0 ? (
            <>
              <div className="sticky top-0 border-b border-[#EFE8DA] bg-[#F6F1E8] px-4 py-2 text-xs font-semibold text-[#5F655C]">
                {filteredOptions.length} result{filteredOptions.length === 1 ? '' : 's'}
              </div>
              {filteredOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => handleSelect(option)}
                  className="block w-full border-b border-[#EFE8DA] px-4 py-2.5 text-left text-sm text-[#18341D] last:border-b-0 hover:bg-[#F6F1E8]"
                >
                  {option.label}
                </button>
              ))}
            </>
          ) : (
            <div className="px-4 py-3 text-sm text-[#5F655C]">{emptyMessage}</div>
          )}
        </div>
      ) : null}
      {!errorMessage && !selectedId && normalizedQuery ? (
        <div className="mt-2 text-xs text-[#8A857B]">Choose a result from the filtered list to save this field.</div>
      ) : null}
    </div>
  )
}
