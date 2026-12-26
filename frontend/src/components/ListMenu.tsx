import { useState } from 'react'
import type { SortField } from '../sort'
import { ICON_BUTTON_CLASS } from '../styles'
import { Emoji } from './Emoji'
import { Menu, type MenuItem } from './Menu'
import { convertRemToPx } from './Popover'

const LIST_MENU_WIDTH = 14

const SORT_OPTIONS: [SortField, string][] = [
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
  const [anchor, setAnchor] = useState<DOMRect | null>(null)

  const sortItem: MenuItem = {
    label: 'Sort',
    emoji: '↕️',
    value: SORT_OPTIONS.find(([field]) => field === sort)?.[1],
    submenu: SORT_OPTIONS.map(([field, label]) => ({
      label,
      checked: field === sort,
      isClearable: true,
      action: () => onSort(field === sort ? null : field),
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
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget.getBoundingClientRect())}
        className={ICON_BUTTON_CLASS + ' size-11'}
      >
        <Emoji symbol="⚙️" />
      </button>
      {anchor && (
        <Menu
          items={items}
          x={anchor.right - convertRemToPx(LIST_MENU_WIDTH)}
          y={anchor.bottom + 4}
          width={convertRemToPx(LIST_MENU_WIDTH)}
          title={listName}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  )
}
