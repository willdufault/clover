import { useState } from 'react'
import { PROPERTY_ROW_CLASS } from '../styles'
import { Emoji } from './Emoji'
import { Menu } from './Menu'
import { convertRemToPx } from './Popover'
import type { SubmenuItem } from './buildTaskItems'

const PICKER_WIDTH = 13

export type PickerAnchor = { rect: DOMRect; isKeyboard: boolean }

export const getAnchor = (event: React.MouseEvent<HTMLElement>): PickerAnchor => ({
  rect: event.currentTarget.getBoundingClientRect(),
  isKeyboard: event.detail === 0,
})

const getPickerWidth = ({ rect }: PickerAnchor) => Math.max(convertRemToPx(PICKER_WIDTH), rect.width)

function PickerRow({
  label,
  emoji,
  emojiLabel,
  isOpen,
  onClick,
  children,
}: {
  label: string
  emoji: string
  emojiLabel?: string
  isOpen: boolean
  onClick: (event: React.MouseEvent<HTMLElement>) => void
  children: React.ReactNode
}) {
  return (
    <button
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      onClick={onClick}
      className={PROPERTY_ROW_CLASS}
    >
      <Emoji symbol={emoji} size="large" label={emojiLabel} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span aria-hidden className="text-muted">
        ›
      </span>
    </button>
  )
}

export function Picker({
  item,
  emojiLabel,
  isOverdue,
}: {
  item: SubmenuItem
  emojiLabel?: string
  isOverdue?: boolean
}) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)

  return (
    <>
      <PickerRow
        label={item.value ? `${item.name}: ${item.value}${isOverdue ? ', overdue' : ''}` : item.name}
        emoji={item.emoji}
        emojiLabel={emojiLabel}
        isOpen={!!anchor}
        onClick={(event) => setAnchor(getAnchor(event))}
      >
        {item.value ? (
          <span className={isOverdue ? 'text-danger' : ''}>{item.value}</span>
        ) : (
          <span className="text-muted">{item.name}</span>
        )}
      </PickerRow>
      {anchor && (
        <Menu
          items={item.submenu}
          x={anchor.rect.left}
          y={anchor.rect.bottom + 4}
          anchorTop={anchor.rect.top - 4}
          width={getPickerWidth(anchor)}
          title={item.label}
          shouldFocusFirst={anchor.isKeyboard}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  )
}
