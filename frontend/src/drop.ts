import { RowKind, type Task, type TaskList } from './types'
import { TODAY_LIST_ID, filterTasksInList } from './smartLists'

const moveById = <T extends { id: string }>(items: T[], ids: string[], overId: string, isAfter: boolean): T[] => {
  const over = items.find((item) => item.id === overId)
  const moved = items.filter((item) => ids.includes(item.id))
  if (!over || moved.length === 0 || ids.includes(overId)) return items

  const rest = items.filter((item) => !ids.includes(item.id))
  const to = rest.indexOf(over) + (isAfter ? 1 : 0)
  return [...rest.slice(0, to), ...moved, ...rest.slice(to)]
}

type Ordered = { id: string; order: number }

const hasId = (items: { id: string }[], id: string) => items.some((item) => item.id === id)

export type DropInput = {
  selectedListId: string
  detailTask: Task | undefined
  activeId: string
  dragIds?: string[]
  overId: string
  isAfter: boolean
}

export type ListsAndTasks = { lists: TaskList[]; tasks: Task[] }

export const applyDrop = (
  { lists, tasks }: ListsAndTasks,
  { selectedListId, detailTask, activeId, dragIds = [activeId], overId, isAfter }: DropInput,
) => {
  const groups = [
    { kind: RowKind.List, items: lists as Ordered[], ids: [activeId], isAfter },
    { kind: RowKind.Task, items: filterTasksInList(tasks, selectedListId), ids: dragIds, isAfter: !isAfter },
    { kind: RowKind.Step, items: detailTask?.steps ?? [], ids: [activeId], isAfter },
  ]

  const group = groups.find(({ items }) => hasId(items, activeId) && hasId(items, overId))
  if (!group) return null

  const items = moveById(group.items, group.ids, overId, group.isAfter)
  return items === group.items ? null : { kind: group.kind, items }
}

export const buildOrderPatches = (items: Ordered[]) =>
  items.flatMap((item, order) => (item.order === order ? [] : [{ id: item.id, order }]))

export const filterIdsToMove = (tasks: Task[], ids: string[], targetListId: string) =>
  tasks
    .filter((task) => ids.includes(task.id))
    .filter((task) => (targetListId === TODAY_LIST_ID ? !task.isAddedToToday : task.listId !== targetListId))
    .map((task) => task.id)

// The view shows the highest order first, so orders below the list's lowest put the tasks at its bottom.
export const buildMovePatches = (tasks: Task[], ids: string[], listId: string) => {
  const lowest = Math.min(0, ...filterTasksInList(tasks, listId).map((task) => task.order))
  return ids.map((id, i) => ({ id, listId, order: lowest - ids.length + i }))
}
