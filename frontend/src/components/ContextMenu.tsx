import { formatDueDate } from '../dates'
import {
  CHOOSABLE_PRIORITIES,
  DEFAULT_PRIORITY,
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
): MenuItem[] =>
  lists.some((list) => list.id !== currentListId)
    ? [
        {
          label: 'Move to list',
          emoji: '📋',
          value: lists.find((list) => list.id === currentListId)?.name,
          submenu: lists.map((list) => ({
            key: list.id,
            label: list.name,
            checked: list.id === currentListId,
            action: list.id === currentListId ? undefined : () => onUpdate({ listId: list.id }),
          })),
        },
      ]
    : []

export type ContextMenuState = {
  x: number
  y: number
  anchorTop?: number
  kind: RowKind
  ids: string[]
  title?: string
  lists: TaskList[]
  listId?: string | null
  hasAllDue: boolean
  isAllInToday: boolean
  stage?: string
  priority?: string
  due?: string | null
  repeat?: string | null
}

export type MenuAnchor = { clientX: number; clientY: number; anchorTop?: number }

export type OpenContextMenu = (kind: RowKind, id: string) => (event: MenuAnchor) => void

const buildStageItem = (current: string | undefined, onSet: (stage: string) => void): MenuItem => ({
  label: 'Set stage',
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
          action: () => onUpdateTasks({ isAddedToToday: true }),
        },
    {
      label: 'Set due date',
      emoji: '🗓️',
      value: menu.due ? formatDueDate(menu.due) : undefined,
      submenu: buildDueItems(menu.due, onUpdateTasks),
    },
    {
      label: 'Set repeat',
      emoji: getRepeatLabel(menu.repeat ?? null).emoji,
      value: menu.repeat ? getRepeatLabel(menu.repeat).text : undefined,
      disabled: !menu.hasAllDue,
      submenu: REPEAT_FREQUENCIES.map((repeat) => ({
        label: getRepeatLabel(repeat).text,
        checked: repeat === menu.repeat,
        isClearable: true,
        action: () => onUpdateTasks({ repeat: repeat === menu.repeat ? null : repeat }),
      })),
    },
    {
      label: 'Set priority',
      emoji: getPriorityLabel(menu.priority ?? DEFAULT_PRIORITY).emoji,
      value: menu.priority && menu.priority !== DEFAULT_PRIORITY ? getPriorityLabel(menu.priority).text : undefined,
      submenu: CHOOSABLE_PRIORITIES.map((priority) => ({
        label: getPriorityLabel(priority).text,
        emoji: getPriorityLabel(priority).emoji,
        checked: priority === menu.priority,
        isClearable: true,
        action: () => onUpdateTasks({ priority: priority === menu.priority ? DEFAULT_PRIORITY : priority }),
      })),
    },
    ...buildMoveItems(menu.lists, menu.listId, onUpdateTasks),
  ]

  const stepItems: MenuItem[] = [buildStageItem(menu.stage, onSetStepsStage)]

  const kindItems = { [RowKind.List]: [], [RowKind.Task]: taskItems, [RowKind.Step]: stepItems }[menu.kind]

  const deleteItem: MenuItem = {
    label: 'Delete',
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
