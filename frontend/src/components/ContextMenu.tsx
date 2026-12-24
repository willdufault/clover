import { formatDueDate, getNextMonday, getToday, getTomorrow } from '../dates'
import { PRIORITIES, getPriorityLabel, REPEAT_FREQUENCIES, getRepeatLabel, STAGES, getStageLabel } from '../labels'
import { RowKind, type TaskList, type TaskPatch } from '../types'
import { convertRemToPx } from './Popover'
import { Menu, type MenuItem } from './Menu'

export const CONTEXT_MENU_WIDTH = 16

const buildMoveItems = (lists: TaskList[], onUpdate: (patch: TaskPatch) => void): MenuItem[] =>
  lists.length
    ? [
        {
          label: 'Move to list',
          emoji: '📋',
          submenu: lists.map((list) => ({
            key: list.id,
            label: list.name,
            action: () => onUpdate({ listId: list.id }),
          })),
        },
      ]
    : []

const buildDueItems = (menu: ContextMenuState, onUpdate: (patch: TaskPatch) => void): MenuItem[] => {
  const presets: [string, string][] = [
    ['Today', getToday()],
    ['Tomorrow', getTomorrow()],
    ['Next week', getNextMonday()],
  ]

  const custom = menu.due && !presets.some(([, due]) => due === menu.due) ? [menu.due] : []
  return [
    ...presets.map(([label, due]) => ({ label, checked: due === menu.due, action: () => onUpdate({ due }) })),
    ...custom.map((due) => ({ label: formatDueDate(due), checked: true })),
    { label: 'Pick a date…', onPickDate: (due) => onUpdate({ due }) },
    ...(menu.hasAnyDue ? [{ label: 'Remove due date', action: () => onUpdate({ due: null }) }] : []),
  ]
}

export type ContextMenuState = {
  x: number
  y: number
  anchorTop?: number
  kind: RowKind
  ids: string[]
  title?: string
  moveTargets: TaskList[]
  hasAnyDue: boolean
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
      value: menu.due && <span className="truncate text-sm text-muted">{formatDueDate(menu.due)}</span>,
      submenu: buildDueItems(menu, onUpdateTasks),
    },
    {
      label: 'Set repeat',
      emoji: getRepeatLabel(menu.repeat ?? null).emoji,
      disabled: !menu.hasAllDue,
      submenu: REPEAT_FREQUENCIES.map((repeat) => ({
        label: getRepeatLabel(repeat).text,
        checked: repeat === (menu.repeat ?? ''),
        action: () => onUpdateTasks({ repeat: repeat || null }),
      })),
    },
    {
      label: 'Set priority',
      emoji: getPriorityLabel(menu.priority ?? 'medium').emoji,
      submenu: PRIORITIES.map((priority) => ({
        label: getPriorityLabel(priority).text,
        emoji: getPriorityLabel(priority).emoji,
        checked: priority === menu.priority,
        action: () => onUpdateTasks({ priority }),
      })),
    },
    ...buildMoveItems(menu.moveTargets, onUpdateTasks),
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
