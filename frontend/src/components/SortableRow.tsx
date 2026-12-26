import { createContext, useContext, useRef, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { RowKind } from '../types'
import type { MenuAnchor } from './ContextMenu'

const OVERLAY_BG: Record<RowKind, string> = {
  [RowKind.List]: 'bg-sidebar',
  [RowKind.Task]: 'bg-surface',
  [RowKind.Step]: 'bg-surface',
}

export const DropAfterContext = createContext(false)

type Press = { x: number; y: number; timer: number; hasFired: boolean }

const useLongPress = (onLongPress: (event: MenuAnchor) => void, isDragging: boolean) => {
  const press = useRef<Press | null>(null)
  const [isPressing, setIsPressing] = useState(false)

  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
    setIsPressing(false)
  }

  return {
    isPressing,
    onTouchStart: (event: React.TouchEvent) => {
      const touch = event.touches[0]
      if (!touch || event.touches.length > 1) return cancel()

      const { clientX, clientY } = touch
      const rect = event.currentTarget.getBoundingClientRect()
      const state: Press = { x: clientX, y: clientY, hasFired: false, timer: 0 }

      state.timer = window.setTimeout(() => {
        state.hasFired = true
        setIsPressing(false)
        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))
        onLongPress({ clientX, clientY: rect.bottom + 4, anchorTop: rect.top - 4 })
      }, 500)

      press.current = state
      setIsPressing(true)
    },
    onTouchMove: (event: React.TouchEvent) => {
      const touch = event.touches[0]
      const start = press.current
      if (
        touch &&
        start &&
        !start.hasFired &&
        Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > (isDragging ? 4 : 10)
      )
        cancel()
    },
    onTouchEnd: (event: React.TouchEvent) => {
      if (press.current?.hasFired) event.preventDefault()
      cancel()
    },
    onTouchCancel: cancel,
  }
}

export function SortableRow({
  id,
  kind,
  tag: Tag,
  className,
  onClick,
  onContextMenu,
  isDragged,
  isSelected,
  children,
}: {
  id: string
  kind: RowKind
  tag: 'li' | 'div'
  className: string
  onClick: (event: React.MouseEvent) => void
  onContextMenu: (event: MenuAnchor) => void
  isDragged?: boolean
  isSelected?: boolean
  children: React.ReactNode
}) {
  const rowClass = 'touch-manipulation [-webkit-touch-callout:none] ' + className
  const Wrapper = Tag === 'li' ? 'ul' : 'div'

  const clone = (
    <Wrapper
      inert
      data-overlay
      className={'pointer-events-none h-full overflow-hidden rounded-md border border-edge ' + OVERLAY_BG[kind]}
    >
      <Tag className={rowClass}>{children}</Tag>
    </Wrapper>
  )

  const { attributes, listeners, setNodeRef, isDragging, isOver, activeIndex } = useSortable({
    id,
    data: { kind, clone },
  })

  const isDropAfter = useContext(DropAfterContext)
  const dropIndicator =
    !isOver || activeIndex === -1
      ? ''
      : 'relative before:absolute before:inset-x-1 before:h-0.5 before:rounded-full before:bg-selected-ink ' +
        (isDropAfter ? 'before:bottom-0 ' : 'before:top-0 ')

  const { isPressing, onTouchStart: onPressStart, ...longPressHandlers } = useLongPress(onContextMenu, isDragging)
  const hideClass = isPressing ? 'invisible ' : 'hidden! '

  return (
    <Tag
      ref={setNodeRef}
      data-kind={kind}
      data-selected={isSelected}
      onClick={onClick}
      onKeyDown={(event) => {
        const isActivationKey = event.key === 'Enter' || event.key === ' '
        if (!isActivationKey || event.target !== event.currentTarget) return

        event.preventDefault()
        event.currentTarget.click()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        if ((event.nativeEvent as PointerEvent).pointerType !== 'touch') onContextMenu(event)
      }}
      className={
        (isDragging || isDragged ? hideClass : dropIndicator) +
        (isPressing ? 'duration-500 ease-out motion-safe:scale-98 ' : '') +
        rowClass
      }
      {...longPressHandlers}
      {...attributes}
      {...listeners}
      onTouchStart={(event) => {
        onPressStart(event)
        listeners?.onTouchStart?.(event)
      }}
    >
      {children}
    </Tag>
  )
}
