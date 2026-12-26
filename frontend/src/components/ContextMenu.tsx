import { RowKind, type TaskList, type TaskPatch } from '../types'
import { convertRemToPx } from './Popover'
import { Menu, type MenuItem } from './Menu'
import { buildDueItem, buildListItem, buildPriorityItem, buildRepeatItem, buildStageItem } from './buildTaskItems'

export const CONTEXT_MENU_WIDTH = 16

export type ContextMenuState = {
  x: number
  y: number
  anchorTop?: number
  kind: RowKind
  ids: string[]
  title?: string
  lists: TaskList[]
  listId?: string | null
  isAllInToday: boolean
  stage?: string
  priority?: string | null
  due?: string | null
  repeat?: string | null
}

export type MenuAnchor = { clientX: number; clientY: number; anchorTop?: number }

export type OpenContextMenu = (kind: RowKind, id: string) => (event: MenuAnchor) => void

export default function ContextMenu({
  menu,
  onClose,
  onDelete,
  onUpdateTasks,
  onSetStepsStage,
}: {
  menu: ContextMenuState
  onClose: () => void
  onDelete: () => void
  onUpdateTasks: (patch: TaskPatch) => void
  onSetStepsStage: (stage: string) => void
}) {
  const taskItems: MenuItem[] = [
    buildStageItem(menu.stage, (stage) => onUpdateTasks({ stage })),
    menu.isAllInToday
      ? {
          label: 'Remove from Today',
          emoji: '☀️',
          action: () => onUpdateTasks({ isAddedToToday: false }),
        }
      : {
          label: 'Add to Today',
          emoji: '☀️',
          isMuted: true,
          action: () => onUpdateTasks({ isAddedToToday: true }),
        },
    buildDueItem(menu.due, onUpdateTasks),
    buildRepeatItem(menu.repeat, onUpdateTasks),
    buildPriorityItem(menu.priority, onUpdateTasks),
    ...(menu.lists.length > 0 ? [buildListItem(menu.lists, menu.listId, onUpdateTasks)] : []),
  ]

  const stepItems: MenuItem[] = [buildStageItem(menu.stage, onSetStepsStage)]

  const kindItems = { [RowKind.List]: [], [RowKind.Task]: taskItems, [RowKind.Step]: stepItems }[menu.kind]

  const deleteItem: MenuItem = {
    label: `Delete ${menu.kind}${menu.ids.length > 1 ? 's' : ''}`,
    emoji: '🗑️',
    isDanger: true,
    hasDivider: kindItems.length > 0,
    action: onDelete,
  }

  return (
    <Menu
      items={[...kindItems, deleteItem]}
      x={menu.x}
      y={menu.y}
      anchorTop={menu.anchorTop}
      width={convertRemToPx(CONTEXT_MENU_WIDTH)}
      title={menu.title}
      onClose={onClose}
    />
  )
}
