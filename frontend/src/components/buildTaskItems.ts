import { formatDueDate, getNextMonday, getToday, getTomorrow } from '../dates'
import {
  getListLabel,
  PRIORITIES,
  getPriorityLabel,
  REPEAT_FREQUENCIES,
  getRepeatLabel,
  STAGES,
  getStageLabel,
} from '../labels'
import type { TaskList, TaskPatch } from '../types'
import type { MenuItem } from './Menu'

export type SubmenuItem = MenuItem & { name: string; emoji: string; submenu: MenuItem[] }

export const buildStageItem = (current: string | undefined, onSet: (stage: string) => void): SubmenuItem => ({
  label: 'Set stage',
  name: 'Stage',
  emoji: getStageLabel(current ?? 'open').emoji,
  value: current && getStageLabel(current).text,
  submenu: STAGES.map((stage) => ({
    label: getStageLabel(stage).text,
    emoji: getStageLabel(stage).emoji,
    checked: stage === current,
    action: () => {
      if (stage !== current) onSet(stage)
    },
  })),
})

const buildDueOptions = (due: string | null | undefined, onUpdate: (patch: TaskPatch) => void): MenuItem[] => {
  const presets: [string, string][] = [
    ['Today', getToday()],
    ['Tomorrow', getTomorrow()],
    ['Next week', getNextMonday()],
  ]

  const isCustom = Boolean(due) && !presets.some(([, preset]) => preset === due)

  const dateItems = presets.map(([label, date]) => ({
    label,
    checked: date === due,
    isClearable: true,
    action: () => onUpdate({ due: date === due ? null : date }),
  }))

  return [
    ...dateItems,
    {
      label: 'Pick a date…',
      value: due ?? undefined,
      isClearable: isCustom,
      onPickDate: (date) => onUpdate({ due: date }),
    },
  ]
}

export const buildDueItem = (due: string | null | undefined, onUpdate: (patch: TaskPatch) => void): SubmenuItem => ({
  label: 'Set due date',
  name: 'Due date',
  emoji: '🗓️',
  value: due ? formatDueDate(due) : undefined,
  submenu: buildDueOptions(due, onUpdate),
})

export const buildRepeatItem = (
  current: string | null | undefined,
  onUpdate: (patch: TaskPatch) => void,
): SubmenuItem => ({
  label: 'Set repeat',
  name: 'Repeat',
  emoji: getRepeatLabel(current ?? null).emoji,
  value: current ? getRepeatLabel(current).text : undefined,
  submenu: REPEAT_FREQUENCIES.map((repeat) => ({
    label: getRepeatLabel(repeat).text,
    checked: repeat === current,
    isClearable: true,
    action: () => onUpdate({ repeat: repeat === current ? null : repeat }),
  })),
})

export const buildPriorityItem = (
  current: string | null | undefined,
  onUpdate: (patch: TaskPatch) => void,
): SubmenuItem => ({
  label: 'Set priority',
  name: 'Priority',
  emoji: getPriorityLabel(current ?? null).emoji,
  value: current ? getPriorityLabel(current).text : undefined,
  submenu: PRIORITIES.map((priority) => ({
    label: getPriorityLabel(priority).text,
    emoji: getPriorityLabel(priority).emoji,
    checked: priority === current,
    isClearable: true,
    action: () => onUpdate({ priority: priority === current ? null : priority }),
  })),
})

export const buildListItem = (
  lists: TaskList[],
  currentListId: string | null | undefined,
  onUpdate: (patch: TaskPatch) => void,
): SubmenuItem => {
  const currentList = lists.find((list) => list.id === currentListId)
  const currentLabel = getListLabel(currentList?.name ?? '')

  return {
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
  }
}
