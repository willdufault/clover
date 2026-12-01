import limits from '../src/shared/limits.json' with { type: 'json' }
import { addDays } from '../src/dates'

type Item = Record<string, unknown> & { id: string }
type Kind = 'lists' | 'tasks' | 'steps'

const DEFAULTS: Record<Kind, Record<string, unknown>> = {
  lists: { order: 0 },
  tasks: { stage: 'open', due: null, repeat: null, priority: 'medium', addedToToday: false, listId: null, order: 0 },
  steps: { stage: 'open', order: 0 },
}

export const task = (id: string, title: string, listId: string | null) => ({ ...DEFAULTS.tasks, id, title, listId })

export const seed = () => ({
  lists: [
    { id: 'groceries', name: 'Groceries', order: 0 },
    { id: 'work', name: 'Work', order: 0 },
    { id: 'home', name: 'Home', order: 0 },
  ] as Item[],
  tasks: [
    task('g1', 'Milk', 'groceries'),
    task('g2', 'Eggs', 'groceries'),
    task('w1', 'Reply to emails', 'work'),
    task('w2', 'Update docs', 'work'),
    task('w3', 'Review PR', 'work'),
  ] as Item[],
  steps: [{ id: 'g1a', taskId: 'g1', title: '2% lactose free', stage: 'open', order: 0 }] as Item[],
})

type RepeatFields = { repeatDay: number; repeatEndOfMonth: boolean }

const pad = (value: number) => String(value).padStart(2, '0')

const monthLength = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

const dateParts = (date: string) => date.split('-').map(Number) as [number, number, number]

export const repeatFields = (due: string): RepeatFields => {
  const [year, month, day] = dateParts(due)
  return { repeatDay: day, repeatEndOfMonth: day === monthLength(year, month) }
}

const nextMonth = (current: string, { repeatDay, repeatEndOfMonth }: RepeatFields) => {
  const [currentYear, currentMonth] = dateParts(current)
  const [year, month] = currentMonth === 12 ? [currentYear + 1, 1] : [currentYear, currentMonth + 1]
  const length = monthLength(year, month)
  return `${year}-${pad(month)}-${pad(repeatEndOfMonth ? length : Math.min(repeatDay, length))}`
}

const advanceOnce = (current: string, repeat: string, fields: RepeatFields) => {
  if (repeat === 'daily') return addDays(current, 1)
  if (repeat === 'weekly') return addDays(current, 7)
  return nextMonth(current, fields)
}

const nextDue = (due: string, today: string, repeat: string, fields: RepeatFields) => {
  let following = advanceOnce(due, repeat, fields)
  while (following <= today) following = advanceOnce(following, repeat, fields)
  return following
}

const isDate = (value: string | null) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value)

const NO_REPEAT = { repeat: null, repeatDay: null, repeatEndOfMonth: null }

const withRepeatCleared = (patch: Item): Item => {
  const dueCleared = 'due' in patch && patch.due === null && !('repeat' in patch)
  return dueCleared || ('repeat' in patch && patch.repeat === null) ? { ...patch, ...NO_REPEAT } : patch
}

const resolveTaskPatch = (current: Item, rawPatch: Item, today: string | null) => {
  const cleared = withRepeatCleared(rawPatch)
  const merged = { ...current, ...cleared }
  if (typeof merged.repeat !== 'string') return { patch: cleared }
  if (typeof merged.due !== 'string') return null
  const needsRepeatFields = 'due' in cleared || 'repeat' in cleared
  const patch = needsRepeatFields ? { ...cleared, ...repeatFields(merged.due) } : cleared
  if (patch.stage !== 'done') return { patch }
  if (!today || !isDate(today)) return null
  const due = nextDue(merged.due, today, merged.repeat, { ...current, ...patch } as Item & RepeatFields)
  return { patch: { ...patch, due, stage: 'open' }, restarted: true }
}

const changes = (groups: Partial<Record<Kind, Item[]>>) => ({ lists: [], tasks: [], steps: [], ...groups })

const idsGone = (before: Item[], after: Item[]) => before.filter((item) => !after.includes(item)).map((item) => item.id)

const BAD_REQUEST = { status: 400, body: { error: 'Bad request' } }

const NOT_FOUND = { status: 404, body: { error: 'Not found' } }

const batchSizeOk = (size: number) => size >= 1 && size <= limits.batchMax

const hasMissing = (items: Item[], patches: Item[]) =>
  patches.some((patch) => !items.some((item) => item.id === patch.id))

const applyAll = (items: Item[], patches: Item[]) =>
  patches.flatMap((patch) => items.filter((item) => item.id === patch.id).map((item) => Object.assign(item, patch)))

export const createFakeBackend = (data = seed()) => {
  let nextId = 1
  const handle = (method: string, url: string, body?: unknown) => {
    const { status, body: response } = route(method, url, body)
    return { status, body: response && structuredClone(response) }
  }
  const route = (method: string, url: string, body?: unknown): { status: number; body?: object } => {
    const { pathname, searchParams } = new URL(url)
    const kind = pathname.split('/')[1] as Kind | 'data'
    if (kind === 'data') return { status: 200, body: data }
    if (method === 'POST') return create(kind, body)
    const batch = method === 'PATCH' ? body : (body as { ids?: unknown } | undefined)?.ids
    if (!Array.isArray(batch) || !batchSizeOk(batch.length)) return BAD_REQUEST
    const items: unknown[] = batch
    const ids = method === 'PATCH' ? items.map((patch) => (patch as Item | null)?.id) : items
    if (ids.some((id) => typeof id !== 'string')) return BAD_REQUEST
    return method === 'PATCH' ? applyPatches(kind, items as Item[], searchParams.get('today')) : remove(kind, ids)
  }
  const applyPatches = (kind: Kind, patches: Item[], today: string | null) =>
    kind === 'tasks' ? updateTasks(patches, today) : update(kind, patches)
  const update = (kind: Kind, patches: Item[]) =>
    hasMissing(data[kind], patches)
      ? NOT_FOUND
      : { status: 200, body: changes({ [kind]: applyAll(data[kind], patches) }) }
  const updateTasks = (patches: Item[], today: string | null) => {
    if (hasMissing(data.tasks, patches)) return NOT_FOUND

    const resolved = []
    for (const taskPatch of patches) {
      const current = data.tasks.find((item) => item.id === taskPatch.id) as Item
      const result = resolveTaskPatch(current, taskPatch, today)
      if (!result) return BAD_REQUEST
      resolved.push(result)
    }

    const restartedIds = resolved.filter(({ restarted }) => restarted).map(({ patch }) => patch.id)
    const reopened = data.steps.filter((step) => restartedIds.includes(step.taskId as string) && step.stage !== 'open')
    reopened.forEach((step) => (step.stage = 'open'))

    const tasks = applyAll(
      data.tasks,
      resolved.map(({ patch }) => patch),
    )
    return { status: 200, body: changes({ tasks, steps: reopened }) }
  }
  const create = (kind: Kind, body: unknown) => {
    const item: Item = { id: `new-${nextId++}`, ...DEFAULTS[kind], ...(body as object) }
    if (kind === 'tasks') {
      if (!item.repeat) Object.assign(item, NO_REPEAT)
      else if (typeof item.due !== 'string') return BAD_REQUEST
      else Object.assign(item, repeatFields(item.due))
    }
    data[kind].push(item)
    return { status: 201, body: changes({ [kind]: [item] }) }
  }
  const remove = (kind: Kind, ids: unknown[]) => {
    const before = { ...data }
    data[kind] = data[kind].filter((item) => !ids.includes(item.id))
    if (kind === 'lists') data.tasks = data.tasks.filter((t) => !ids.includes(t.listId))
    const taskIds = new Set(data.tasks.map((t) => t.id))
    data.steps = data.steps.filter((step) => taskIds.has(step.taskId as string))
    return {
      status: 200,
      body: {
        lists: idsGone(before.lists, data.lists),
        tasks: idsGone(before.tasks, data.tasks),
        steps: idsGone(before.steps, data.steps),
      },
    }
  }
  return { data, handle }
}
