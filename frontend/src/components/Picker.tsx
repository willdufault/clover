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

export function Picker({
  name,
  title = `Set ${name.toLowerCase()}`,
  value,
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

  return (
    <>
      <button
        aria-label={`${name}: ${valueLabel.text}`}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        disabled={disabled}
        onClick={(event) => setAnchor(getAnchor(event))}
        className={PROPERTY_ROW_CLASS + DISABLED_CLASS}
      >
        <Emoji symbol={valueLabel.emoji} size="large" />
        {children}
      </button>
      {anchor && (
        <Popover
          x={anchor.rect.left}
          y={anchor.rect.bottom + 4}
          anchorTop={anchor.rect.top - 4}
          width={Math.max(convertRemToPx(PICKER_WIDTH), anchor.rect.width)}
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
                onClick={() => {
                  close()
                  if (option !== value) onChange(option)
                }}
              />
            )
          })}
        </Popover>
      )}
    </>
  )
}
