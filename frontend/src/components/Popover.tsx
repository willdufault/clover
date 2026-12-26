import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { MENU_CLASS, SHEET_TITLE_CLASS } from '../styles'
import { useModalFocus } from '../useModalFocus'

const MARGIN = 8

export const convertRemToPx = (value: number) =>
  value * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)

export const clampToViewport = (start: number, size: number, limit: number) =>
  Math.max(MARGIN, Math.min(start, limit - MARGIN - size))

export const blurFocusedElement = () => (document.activeElement as HTMLElement | null)?.blur()

export function Popover({
  x,
  y,
  anchorTop = y,
  width,
  title,
  shouldFocusFirst = false,
  contentKey,
  onClose,
  onEscape = onClose,
  children,
}: {
  x: number
  y: number
  anchorTop?: number
  width: number
  title?: string
  shouldFocusFirst?: boolean
  contentKey?: string
  onClose: () => void
  onEscape?: () => void
  children: React.ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  useModalFocus(true)

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return

    const height = panel.offsetHeight
    const top = y + height <= window.innerHeight - MARGIN ? y : anchorTop - height
    panel.style.top = clampToViewport(top, height, window.innerHeight) + 'px'
  })

  const dismiss = () => {
    blurFocusedElement()
    onClose()
  }

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (panel !== document.activeElement && panel.contains(document.activeElement)) return

    panel.scrollTop = 0

    const first = panel.querySelector<HTMLElement>('[aria-checked="true"], [role^="menuitem"]')
    ;(shouldFocusFirst && !contentKey ? first : panel)?.focus()
  }, [shouldFocusFirst, contentKey])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onEscape()
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  })

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-40 sheet:bg-scrim"
        onClick={dismiss}
        onContextMenu={(event) => {
          event.preventDefault()
          dismiss()
        }}
      />
      <div
        ref={panelRef}
        role="menu"
        tabIndex={-1}
        className={
          'fade-in fixed z-50 outline-none ' +
          MENU_CLASS +
          ' pointer-coarse:max-h-96 pointer-coarse:overflow-x-hidden pointer-coarse:overflow-y-auto sheet:inset-x-0! sheet:top-auto! sheet:bottom-0 sheet:max-h-3/4 sheet:w-auto! sheet:rounded-b-none sheet:border-0 sheet:[--fade-in-from:0_12px] sheet:px-3 sheet:pt-4 sheet:pb-[calc(env(safe-area-inset-bottom)+1.25rem)]'
        }
        style={{ left: clampToViewport(x, width, window.innerWidth), width }}
      >
        {title && <p className={'hidden sheet:block ' + SHEET_TITLE_CLASS}>{title}</p>}
        {children}
      </div>
    </>,
    document.body,
  )
}
