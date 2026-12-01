import limits from '../src/shared/limits.json' with { type: 'json' }
import { addDays } from '../src/dates'

type Item = Record<string, unknown> & { id: string }
type Kind = 'lists' | 'tasks' | 'steps'

const DEFAULTS: Record<Kind, Record<string, unknown>> = {
  lists: { order: 0 },
  tasks: { stage: 'open', due: null, repeat: null, priority: 'medium', isAddedToToday: false, listId: null, order: 0 },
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

const REPEAT_DAYS: Record<string, number> = { daily: 1, weekly: 7 }

const computeNextDue = (due: string, today: string, repeat: string) => {
  const days = REPEAT_DAYS[repeat]
  if (!days) throw new Error(`Unsupported repeat: ${repeat}`)

  let following = addDays(due, days)
  while (following <= today) following = addDays(following, days)
  return following
}

const buildChanges = (groups: Partial<Record<Kind, Item[]>>) => ({ lists: [], tasks: [], steps: [], ...groups })

const findRemovedIds = (before: Item[], after: Item[]) =>
  before.filter((item) => !after.includes(item)).map((item) => item.id)

const BAD_REQUEST = { status: 400, body: { error: 'Bad request' } }

const NOT_FOUND = { status: 404, body: { error: 'Not found' } }

const isBatchSizeOk = (size: number) => size >= 1 && size <= limits.batch_max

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

    return method === 'PATCH'
      ? applyPatches(kind, items as Item[], searchParams.get('today') as string)
      : remove(kind, ids)
  }

  const applyPatches = (kind: Kind, patches: Item[], today: string) =>
    kind === 'tasks' ? updateTasks(patches, today) : update(kind, patches)

  const update = (kind: Kind, patches: Item[]) =>
    hasMissingItem(store[kind], patches)
      ? NOT_FOUND
      : { status: 200, body: buildChanges({ [kind]: applyAll(store[kind], patches) }) }

  const updateTasks = (patches: Item[], today: string) => {
    if (hasMissingItem(store.tasks, patches)) return NOT_FOUND

    const doneIds = patches.filter((patch) => patch.stage === 'done').map((patch) => patch.id)
    const tasks = applyAll(store.tasks, patches)
    const restarted = tasks.filter((item) => doneIds.includes(item.id) && typeof item.repeat === 'string')
    restarted.forEach((item) =>
      Object.assign(item, { due: computeNextDue(item.due as string, today, item.repeat as string), stage: 'open' }),
    )

    const restartedIds = restarted.map((item) => item.id)
    const reopened = store.steps.filter((step) => restartedIds.includes(step.taskId as string) && step.stage !== 'open')
    reopened.forEach((step) => (step.stage = 'open'))

    return { status: 200, body: buildChanges({ tasks, steps: reopened }) }
  }

  const create = (kind: Kind, body: unknown) => {
    const item = { id: `new-${nextId++}`, ...DEFAULTS[kind], ...(body as object) }
    store[kind].push(item)
    return { status: 201, body: buildChanges({ [kind]: [item] }) }
  }

  const remove = (kind: Kind, ids: unknown[]) => {
    const before = { ...store }
    store[kind] = store[kind].filter((item) => !ids.includes(item.id))

    if (kind === 'lists') store.tasks = store.tasks.filter((task) => !ids.includes(task.listId))
    const taskIds = new Set(store.tasks.map((task) => task.id))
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
