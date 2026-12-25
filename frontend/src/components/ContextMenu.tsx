import { formatDueDate } from '../dates'
import {
  getListLabel,
  PRIORITIES,
  getPriorityLabel,
  REPEAT_FREQUENCIES,
  getRepeatLabel,
  STAGES,
  getStageLabel,
} from '../labels'
import { RowKind, type TaskList, type TaskPatch } from '../types'
import { convertRemToPx } from './Popover'
import { Menu, type MenuItem } from './Menu'
import { buildDueItems } from './buildDueItems'

export const CONTEXT_MENU_WIDTH = 16

const buildMoveItems = (
  lists: TaskList[],
  currentListId: string | null | undefined,
  onUpdate: (patch: TaskPatch) => void,
): MenuItem[] => {
  const currentList = lists.find((list) => list.id === currentListId)
  const currentLabel = getListLabel(currentList?.name ?? '')

  return lists.length > 0
    ? [
        {
          label: 'Move to list',
          name: 'List',
          emoji: currentLabel.emoji,
          value: currentList && currentLabel.text,
          submenu: lists.map((list) => {
            const { emoji, text } = getListLabel(list.name)

            return {
              key: list.id,
              emoji,
              label: text,
              checked: list.id === currentListId,
              isClearable: true,
              action: () => onUpdate({ listId: list.id === currentListId ? null : list.id }),
            }
          }),
        },
      ]
    : []
}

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

const buildStageItem = (current: string | undefined, onSet: (stage: string) => void): MenuItem => ({
  label: 'Set stage',
  name: 'Stage',
  emoji: getStageLabel(current ?? 'open').emoji,
  value: current && getStageLabel(current).text,
  submenu: STAGES.map((stage) => ({
    label: getStageLabel(stage).text,
    emoji: getStageLabel(stage).emoji,
    checked: stage === current,
    action: () => onSet(stage),
  })),
})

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
    {
      label: 'Set due date',
      name: 'Due date',
      emoji: '🗓️',
      value: menu.due ? formatDueDate(menu.due) : undefined,
      submenu: buildDueItems(menu.due, onUpdateTasks),
    },
    {
      label: 'Set repeat',
      name: 'Repeat',
      emoji: getRepeatLabel(menu.repeat ?? null).emoji,
      value: menu.repeat ? getRepeatLabel(menu.repeat).text : undefined,
      submenu: REPEAT_FREQUENCIES.map((repeat) => ({
        label: getRepeatLabel(repeat).text,
        checked: repeat === menu.repeat,
        isClearable: true,
        action: () => onUpdateTasks({ repeat: repeat === menu.repeat ? null : repeat }),
      })),
    },
    {
      label: 'Set priority',
      name: 'Priority',
      emoji: getPriorityLabel(menu.priority ?? null).emoji,
      value: menu.priority ? getPriorityLabel(menu.priority).text : undefined,
      submenu: PRIORITIES.map((priority) => ({
        label: getPriorityLabel(priority).text,
        emoji: getPriorityLabel(priority).emoji,
        checked: priority === menu.priority,
        isClearable: true,
        action: () => onUpdateTasks({ priority: priority === menu.priority ? null : priority }),
      })),
    },
    ...buildMoveItems(menu.lists, menu.listId, onUpdateTasks),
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
