import limits from '../src/shared/limits.json' with { type: 'json' }
import { addDays } from '../src/dates'

type Item = Record<string, unknown> & { id: string }
type Kind = 'lists' | 'tasks' | 'steps'

const DEFAULTS: Record<Kind, Record<string, unknown>> = {
  lists: { order: 0 },
  tasks: { stage: 'open', due: null, repeat: null, priority: 'medium', addedToToday: false, listId: null, order: 0 },
  steps: { stage: 'open', order: 0 },
}

export const makeSeedTask = (id: string, title: string, listId: string | null) => ({
  ...DEFAULTS.tasks,
  id,
  title,
  listId,
})

export const createSeed = () => ({
  lists: [
    { id: 'groceries', name: 'Groceries', order: 0 },
    { id: 'work', name: 'Work', order: 0 },
    { id: 'home', name: 'Home', order: 0 },
  ] as Item[],
  tasks: [
    makeSeedTask('g1', 'Milk', 'groceries'),
    makeSeedTask('g2', 'Eggs', 'groceries'),
    makeSeedTask('w1', 'Reply to emails', 'work'),
    makeSeedTask('w2', 'Update docs', 'work'),
    makeSeedTask('w3', 'Review PR', 'work'),
  ] as Item[],
  steps: [{ id: 'g1a', taskId: 'g1', title: '2% lactose free', stage: 'open', order: 0 }] as Item[],
})

type RepeatFields = { repeatDay: number; repeatEndOfMonth: boolean }

const pad = (value: number) => String(value).padStart(2, '0')

const getMonthLength = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

const splitDate = (date: string) => date.split('-').map(Number) as [number, number, number]

export const deriveRepeatFields = (due: string): RepeatFields => {
  const [year, month, day] = splitDate(due)
  return { repeatDay: day, repeatEndOfMonth: day === getMonthLength(year, month) }
}

const advanceMonth = (current: string, { repeatDay, repeatEndOfMonth }: RepeatFields) => {
  const [currentYear, currentMonth] = splitDate(current)
  const [year, month] = currentMonth === 12 ? [currentYear + 1, 1] : [currentYear, currentMonth + 1]
  const length = getMonthLength(year, month)

  return `${year}-${pad(month)}-${pad(repeatEndOfMonth ? length : Math.min(repeatDay, length))}`
}

const advanceOnce = (current: string, repeat: string, fields: RepeatFields) => {
  if (repeat === 'daily') return addDays(current, 1)
  if (repeat === 'weekly') return addDays(current, 7)
  return advanceMonth(current, fields)
}

const computeNextDue = (due: string, today: string, repeat: string, fields: RepeatFields) => {
  let following = advanceOnce(due, repeat, fields)
  while (following <= today) following = advanceOnce(following, repeat, fields)
  return following
}

const isDate = (value: string | null) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value)

const NO_REPEAT = { repeat: null, repeatDay: null, repeatEndOfMonth: null }

const clearRepeat = (patch: Item): Item => {
  const isDueCleared = 'due' in patch && patch.due === null && !('repeat' in patch)
  return isDueCleared || ('repeat' in patch && patch.repeat === null) ? { ...patch, ...NO_REPEAT } : patch
}

const resolveTaskPatch = (current: Item, rawPatch: Item, today: string | null) => {
  const cleared = clearRepeat(rawPatch)
  const merged = { ...current, ...cleared }

  if (typeof merged.repeat !== 'string') return { patch: cleared }
  if (typeof merged.due !== 'string') return null

  const needsRepeatFields = 'due' in cleared || 'repeat' in cleared
  const patch = needsRepeatFields ? { ...cleared, ...deriveRepeatFields(merged.due) } : cleared

  if (patch.stage !== 'done') return { patch }
  if (!today || !isDate(today)) return null

  const due = computeNextDue(merged.due, today, merged.repeat, { ...current, ...patch } as Item & RepeatFields)
  return { patch: { ...patch, due, stage: 'open' }, wasRestarted: true }
}

const buildChanges = (groups: Partial<Record<Kind, Item[]>>) => ({ lists: [], tasks: [], steps: [], ...groups })

const findRemovedIds = (before: Item[], after: Item[]) =>
  before.filter((item) => !after.includes(item)).map((item) => item.id)

const BAD_REQUEST = { status: 400, body: { error: 'Bad request' } }

const NOT_FOUND = { status: 404, body: { error: 'Not found' } }

const isBatchSizeOk = (size: number) => size >= 1 && size <= limits.batchMax

const hasMissingItem = (items: Item[], patches: Item[]) =>
  patches.some((patch) => !items.some((item) => item.id === patch.id))

const applyAll = (items: Item[], patches: Item[]) =>
  patches.flatMap((patch) => items.filter((item) => item.id === patch.id).map((item) => Object.assign(item, patch)))

export const createFakeBackend = (store = createSeed()) => {
  let nextId = 1

  const handle = (method: string, url: string, body?: unknown) => {
    const { status, body: response } = route(method, url, body)
    return { status, body: response && structuredClone(response) }
  }

  const route = (method: string, url: string, body?: unknown): { status: number; body?: object } => {
    const { pathname, searchParams } = new URL(url)
    const kind = pathname.split('/')[1] as Kind | 'data'

    if (kind === 'data') return { status: 200, body: store }
    if (method === 'POST') return create(kind, body)

    const batch = method === 'PATCH' ? body : (body as { ids?: unknown } | undefined)?.ids
    if (!Array.isArray(batch) || !isBatchSizeOk(batch.length)) return BAD_REQUEST

    const items: unknown[] = batch
    const ids = method === 'PATCH' ? items.map((patch) => (patch as Item | null)?.id) : items
    if (ids.some((id) => typeof id !== 'string')) return BAD_REQUEST

    return method === 'PATCH' ? applyPatches(kind, items as Item[], searchParams.get('today')) : remove(kind, ids)
  }

  const applyPatches = (kind: Kind, patches: Item[], today: string | null) =>
    kind === 'tasks' ? updateTasks(patches, today) : update(kind, patches)

  const update = (kind: Kind, patches: Item[]) =>
    hasMissingItem(store[kind], patches)
      ? NOT_FOUND
      : { status: 200, body: buildChanges({ [kind]: applyAll(store[kind], patches) }) }

  const updateTasks = (patches: Item[], today: string | null) => {
    if (hasMissingItem(store.tasks, patches)) return NOT_FOUND

    const resolved = []
    for (const taskPatch of patches) {
      const current = store.tasks.find((item) => item.id === taskPatch.id) as Item
      const result = resolveTaskPatch(current, taskPatch, today)
      if (!result) return BAD_REQUEST
      resolved.push(result)
    }

    const restartedIds = resolved.filter(({ wasRestarted }) => wasRestarted).map(({ patch }) => patch.id)
    const reopened = store.steps.filter((step) => restartedIds.includes(step.taskId as string) && step.stage !== 'open')
    reopened.forEach((step) => (step.stage = 'open'))

    const tasks = applyAll(
      store.tasks,
      resolved.map(({ patch }) => patch),
    )

    return { status: 200, body: buildChanges({ tasks, steps: reopened }) }
  }

  const create = (kind: Kind, body: unknown) => {
    const item: Item = { id: `new-${nextId++}`, ...DEFAULTS[kind], ...(body as object) }

    if (kind === 'tasks') {
      if (!item.repeat) Object.assign(item, NO_REPEAT)
      else if (typeof item.due !== 'string') return BAD_REQUEST
      else Object.assign(item, deriveRepeatFields(item.due))
    }

    store[kind].push(item)
    return { status: 201, body: buildChanges({ [kind]: [item] }) }
  }

  const remove = (kind: Kind, ids: unknown[]) => {
    const before = { ...store }
    store[kind] = store[kind].filter((item) => !ids.includes(item.id))

    if (kind === 'lists') store.tasks = store.tasks.filter((t) => !ids.includes(t.listId))
    const taskIds = new Set(store.tasks.map((t) => t.id))
    store.steps = store.steps.filter((step) => taskIds.has(step.taskId as string))

    return {
      status: 200,
      body: {
        lists: findRemovedIds(before.lists, store.lists),
        tasks: findRemovedIds(before.tasks, store.tasks),
        steps: findRemovedIds(before.steps, store.steps),
      },
    }
  }

  return { store, handle }
}
