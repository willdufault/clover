import { useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faArrowDownWideShort, faXmark } from '@fortawesome/free-solid-svg-icons'
import type { SortCriteria } from '../sort'
import { ICON_BUTTON_CLASS } from '../styles'
import { MenuOption } from './MenuOption'
import { getAnchor, type PickerAnchor } from './Picker'
import { Popover, convertRemToPx } from './Popover'

const SORT_MENU_WIDTH = 14

const OPTIONS: [SortCriteria, string][] = [
  ['stage', 'Stage'],
  ['due', 'Due date'],
  ['priority', 'Priority'],
]

export function SortMenu({
  sort,
  onSort,
}: {
  sort: SortCriteria | null
  onSort: (criteria: SortCriteria | null) => void
}) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)
  const sortButtonRef = useRef<HTMLButtonElement>(null)
  const close = () => setAnchor(null)
  const label = OPTIONS.find(([key]) => key === sort)?.[1]
  return (
    <div className="-mr-2 flex items-center">
      <button
        ref={sortButtonRef}
        aria-label={label ? `Sort: ${label}` : 'Sort'}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(getAnchor(event))}
        className={ICON_BUTTON_CLASS + ' h-9 w-auto gap-icon px-2.5 text-sm text-moss/80 aria-expanded:bg-moss/5'}
      >
        <FontAwesomeIcon
          icon={faArrowDownWideShort}
          className={'text-base ' + (label ? 'text-clover' : 'text-lichen')}
        />
        {label ? <span>{label}</span> : <span className="hidden sm:inline">Sort</span>}
      </button>
      {label && (
        <button
          aria-label={`Clear sort: ${label}`}
          onClick={() => {
            onSort(null)
            sortButtonRef.current?.focus()
          }}
          className={ICON_BUTTON_CLASS + ' text-sm text-moss/80'}
        >
          <FontAwesomeIcon icon={faXmark} />
        </button>
      )}
      {anchor && (
        <Popover
          x={anchor.rect.right - convertRemToPx(SORT_MENU_WIDTH)}
          y={anchor.rect.bottom + 4}
          width={convertRemToPx(SORT_MENU_WIDTH)}
          title="Sort by"
          focusFirst={anchor.keyboard}
          onClose={close}
        >
          {OPTIONS.map(([criteria, optionLabel]) => (
            <MenuOption
              key={criteria}
              label={optionLabel}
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
