import { useState } from 'react'
import type { SortField } from '../sort'
import { ICON_BUTTON_CLASS } from '../styles'
import { Emoji } from './Emoji'
import { Menu, type MenuItem } from './Menu'
import { getAnchor, type PickerAnchor } from './Picker'
import { convertRemToPx } from './Popover'

const LIST_MENU_WIDTH = 14

const SORT_OPTIONS: [SortField | null, string][] = [
  [null, 'Manual'],
  ['stage', 'Stage'],
  ['due', 'Due date'],
  ['priority', 'Priority'],
]

export function ListMenu({
  listName,
  sort,
  isSortable,
  isRenamable,
  onSort,
  onRename,
  onDelete,
}: {
  listName: string | undefined
  sort: SortField | null
  isSortable: boolean
  isRenamable: boolean
  onSort: (criteria: SortField | null) => void
  onRename: () => void
  onDelete: () => void
}) {
  const [anchor, setAnchor] = useState<PickerAnchor | null>(null)

  const sortItem: MenuItem = {
    label: 'Sort',
    emoji: '↕️',
    value: sort && (
      <span className="truncate text-sm text-muted">{SORT_OPTIONS.find(([field]) => field === sort)?.[1]}</span>
    ),
    submenu: SORT_OPTIONS.map(([field, label]) => ({
      label,
      checked: field === sort,
      action: () => onSort(field),
    })),
  }

  const renameItems: MenuItem[] = [
    { label: 'Rename list', emoji: '✏️', action: onRename },
    { label: 'Delete list', emoji: '🗑️', isDanger: true, action: onDelete },
  ]

  const items = [...(isSortable ? [sortItem] : []), ...(isRenamable ? renameItems : [])]

  if (items.length === 0) return null

  return (
    <>
      <button
        aria-label="List actions"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(getAnchor(event))}
        className={ICON_BUTTON_CLASS + ' size-11'}
      >
        <Emoji symbol="⚙️" />
      </button>
      {anchor && (
        <Menu
          items={items}
          x={anchor.rect.right - convertRemToPx(LIST_MENU_WIDTH)}
          y={anchor.rect.bottom + 4}
          width={convertRemToPx(LIST_MENU_WIDTH)}
          title={listName}
          shouldFocusFirst={anchor.isKeyboard}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  )
}
