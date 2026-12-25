import { isCompleted, STAGES } from './labels'
import type { Task } from './types'

export type SortField = 'stage' | 'due' | 'priority'

const PRIORITY_SORT_ORDER = ['high', null, 'low']

const SORT_KEYS = {
  stage: (task: Task) => STAGES.indexOf(task.stage),
  due: (task: Task) => task.due ?? '9999-99-99',
  priority: (task: Task) => PRIORITY_SORT_ORDER.indexOf(task.priority),
}

export const sortByOrder = <T extends { order: number }>(items: T[]) => items.toSorted((a, b) => a.order - b.order)

export const getNextOrder = (items: { order: number }[]) => Math.max(-1, ...items.map((item) => item.order)) + 1

const compare = <T>(a: T, b: T) => Number(a > b) - Number(a < b)

export const sortTasks = (tasks: Task[], sort: SortField | null) => {
  const newestFirst = tasks.toReversed()
  if (!sort) return newestFirst

  const key = SORT_KEYS[sort]
  return newestFirst.toSorted((a, b) => compare(isCompleted(a.stage), isCompleted(b.stage)) || compare(key(a), key(b)))
}
