import { formatDueDate, getNextMonday, getToday, getTomorrow } from '../dates'
import type { TaskPatch } from '../types'
import type { MenuItem } from './Menu'

export const buildDueItems = (due: string | null | undefined, onUpdate: (patch: TaskPatch) => void): MenuItem[] => {
  const presets: [string, string][] = [
    ['Today', getToday()],
    ['Tomorrow', getTomorrow()],
    ['Next week', getNextMonday()],
  ]

  const custom: [string, string][] =
    due && !presets.some(([, preset]) => preset === due) ? [[formatDueDate(due), due]] : []

  const dateItems = [...presets, ...custom].map(([label, date]) => ({
    label,
    checked: date === due,
    isClearable: true,
    action: () => onUpdate({ due: date === due ? null : date }),
  }))

  return [
    ...dateItems,
    { label: 'Pick a date…', value: due ?? undefined, onPickDate: (date) => onUpdate({ due: date }) },
  ]
}
