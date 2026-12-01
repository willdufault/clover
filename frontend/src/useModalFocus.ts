import { useEffect, useRef } from 'react'

export const useModalFocus = <T extends HTMLElement>(isActive: boolean) => {
  const ref = useRef<T>(null)

  useEffect(() => {
    if (!isActive) return

    const previous = document.activeElement as HTMLElement | null
    ref.current?.focus()
    return () => previous?.focus()
  }, [isActive])

  return ref
}
