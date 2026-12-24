import { useRef, useState } from 'react'
import type { SortField } from '../sort'
import { ICON_BUTTON_CLASS } from '../styles'
import { Emoji } from './Emoji'
import { MenuOption } from './MenuOption'
import { getAnchor, type PickerAnchor } from './Picker'
import { Popover, convertRemToPx } from './Popover'

const SORT_MENU_WIDTH = 12.5

const OPTIONS: [SortField, string][] = [
  ['stage', 'Stage'],
  ['due', 'Due date'],
  ['priority', 'Priority'],
]

export function SortMenu({ sort, onSort }: { sort: SortField | null; onSort: (criteria: SortField | null) => void }) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)
  const sortButtonRef = useRef<HTMLButtonElement>(null)
  const close = () => setAnchor(null)
  const label = OPTIONS.find(([key]) => key === sort)?.[1]

  return (
    <div className="flex items-center">
      <button
        ref={sortButtonRef}
        aria-label={label ? `Sort: ${label}` : 'Sort'}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(getAnchor(event))}
        className={ICON_BUTTON_CLASS + ' h-11 w-auto min-w-11 gap-2 px-3 text-sm aria-expanded:bg-highlight'}
      >
        <Emoji symbol="↕️" />
        {label}
      </button>
      {label && (
        <button
          aria-label={`Clear sort: ${label}`}
          onClick={() => {
            onSort(null)
            sortButtonRef.current?.focus()
          }}
          className={ICON_BUTTON_CLASS + ' size-11'}
        >
          <Emoji symbol="✖️" />
        </button>
      )}
      {anchor && (
        <Popover
          x={anchor.rect.right - convertRemToPx(SORT_MENU_WIDTH)}
          y={anchor.rect.bottom + 4}
          width={convertRemToPx(SORT_MENU_WIDTH)}
          title="Sort by"
          shouldFocusFirst={anchor.isKeyboard}
          onClose={close}
        >
          {OPTIONS.map(([criteria, optionLabel]) => (
            <MenuOption
              key={criteria}
              label={optionLabel}
              isMarked={criteria === sort}
              onClick={() => {
                onSort(criteria)
                close()
              }}
            />
          ))}
        </Popover>
      )}
    </div>
  )
}
