import { useState } from 'react'
import type { Label } from '../labels'
import { DISABLED_CLASS, PROPERTY_ROW_CLASS } from '../styles'
import { Emoji } from './Emoji'
import { MenuOption } from './MenuOption'
import { Popover, convertRemToPx } from './Popover'

const PICKER_WIDTH = 13

export type PickerAnchor = { rect: DOMRect; isKeyboard: boolean }

export const getAnchor = (event: React.MouseEvent<HTMLElement>): PickerAnchor => ({
  rect: event.currentTarget.getBoundingClientRect(),
  isKeyboard: event.detail === 0,
})

export const getPickerWidth = ({ rect }: PickerAnchor) => Math.max(convertRemToPx(PICKER_WIDTH), rect.width)

export function PickerRow({
  label,
  emoji,
  emojiLabel,
  isOpen,
  disabled,
  onClick,
  children,
}: {
  label: string
  emoji: string
  emojiLabel?: string
  isOpen: boolean
  disabled?: boolean
  onClick: (event: React.MouseEvent<HTMLElement>) => void
  children: React.ReactNode
}) {
  return (
    <button
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={isOpen}
      disabled={disabled}
      onClick={onClick}
      className={PROPERTY_ROW_CLASS + DISABLED_CLASS}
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
  name,
  title = `Set ${name.toLowerCase()}`,
  value,
  clearedValue,
  options,
  getLabel,
  shouldShowIcons = true,
  disabled = false,
  onChange,
  children,
}: {
  name: string
  title?: string
  value: string
  clearedValue?: string
  options: string[]
  getLabel: (option: string) => Label
  shouldShowIcons?: boolean
  disabled?: boolean
  onChange: (option: string) => void
  children: React.ReactNode
}) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)
  const close = () => setAnchor(null)
  const valueLabel = getLabel(value)
  const isClearable = clearedValue !== undefined
  const isCleared = value === clearedValue

  return (
    <>
      <PickerRow
        label={isCleared ? name : `${name}: ${valueLabel.text}`}
        emoji={valueLabel.emoji}
        isOpen={!!anchor}
        disabled={disabled}
        onClick={(event) => setAnchor(getAnchor(event))}
      >
        {isCleared ? <span className="text-muted">{name}</span> : children}
      </PickerRow>
      {anchor && (
        <Popover
          x={anchor.rect.left}
          y={anchor.rect.bottom + 4}
          anchorTop={anchor.rect.top - 4}
          width={getPickerWidth(anchor)}
          title={title}
          shouldFocusFirst={anchor.isKeyboard}
          onClose={close}
        >
          {options.map((option) => {
            const label = getLabel(option)
            return (
              <MenuOption
                key={option}
                emoji={shouldShowIcons ? label.emoji : undefined}
                label={label.text}
                checked={option === value}
                isClearable={isClearable}
                onClick={() => {
                  close()
                  if (option !== value) onChange(option)
                  else if (isClearable) onChange(clearedValue)
                }}
              />
            )
          })}
        </Popover>
      )}
    </>
  )
}
