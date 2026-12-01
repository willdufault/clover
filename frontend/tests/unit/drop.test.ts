import * as fc from 'fast-check'
import {
  applyDrop,
  filterIdsToMove,
  buildMovePatches,
  buildOrderPatches,
  type DropInput,
  type ListsAndTasks,
} from '../../src/drop'
import { ALL_LIST_ID, TODAY_LIST_ID, filterTasksInList } from '../../src/smartLists'
import { RowKind, type Step, type Task } from '../../src/types'
import { makeTask } from './makeTask'

const makeStep = (id: string): Step => ({ id, taskId: '', title: id, stage: 'open', order: 0 })
const makeList = (id: string) => ({ id, name: id, order: 0 })
const makeState = (): ListsAndTasks => ({
  lists: [makeList('A'), makeList('B'), makeList('C')],
  tasks: [
    makeTask('a1', { listId: 'A', steps: [makeStep('s1'), makeStep('s2'), makeStep('s3')] }),
    makeTask('a2', { listId: 'A', steps: [makeStep('x1'), makeStep('x2')] }),
    makeTask('a3', { listId: 'A' }),
    makeTask('b1', { listId: 'B', steps: [makeStep('y1')] }),
    makeTask('b2', { listId: 'B' }),
    makeTask('c1', { listId: 'C', steps: [makeStep('z1')] }),
  ],
})

const baseDrop = { selectedListId: 'A', detailTask: undefined as Task | undefined, isAfter: true }
const getIds = (items: { id: string }[]) => items.map((item) => item.id)

const getDropResult = (state: ListsAndTasks, drop: DropInput) => {
  const result = applyDrop(state, drop)
  if (!result) throw new Error('No drop')
  return { kind: result.kind, ids: getIds(result.items) }
}

const getListOrder = (state: ListsAndTasks, drop: DropInput) => getIds(applyDrop(state, drop)?.items ?? state.lists)
const getShownOrder = (state: ListsAndTasks, drop: DropInput) =>
  getIds(applyDrop(state, drop)?.items ?? filterTasksInList(state.tasks, drop.selectedListId)).toReversed()

test('reorder lists returns the new list order', () => {
  expect(getDropResult(makeState(), { ...baseDrop, activeId: 'A', overId: 'C' })).toEqual({
    kind: RowKind.List,
    ids: ['B', 'C', 'A'],
  })
  expect(getListOrder(makeState(), { ...baseDrop, activeId: 'A', overId: 'C', isAfter: false })).toEqual([
    'B',
    'A',
    'C',
  ])
})

test('dropping next to the original spot keeps the order', () => {
  const state = makeState()
  expect(getListOrder(state, { ...baseDrop, activeId: 'B', overId: 'A' })).toEqual(['A', 'B', 'C'])
  expect(getListOrder(state, { ...baseDrop, activeId: 'B', overId: 'C', isAfter: false })).toEqual(['A', 'B', 'C'])
  expect(getShownOrder(state, { ...baseDrop, activeId: 'a2', overId: 'a3' })).toEqual(['a3', 'a2', 'a1'])
  expect(getShownOrder(state, { ...baseDrop, activeId: 'a2', overId: 'a1', isAfter: false })).toEqual([
    'a3',
    'a2',
    'a1',
  ])
})

test('reorder tasks in a list returns only that list in stored order', () => {
  expect(getDropResult(makeState(), { ...baseDrop, activeId: 'a1', overId: 'a3', isAfter: false })).toEqual({
    kind: RowKind.Task,
    ids: ['a2', 'a3', 'a1'],
  })
})

test('a task dropped in the newest-first view lands where it was dropped', () => {
  expect(getShownOrder(makeState(), { ...baseDrop, activeId: 'a1', overId: 'a1' })).toEqual(['a3', 'a2', 'a1'])
  expect(getShownOrder(makeState(), { ...baseDrop, activeId: 'a3', overId: 'a1' })).toEqual(['a2', 'a1', 'a3'])
  expect(getShownOrder(makeState(), { ...baseDrop, activeId: 'a1', overId: 'a2', isAfter: false })).toEqual([
    'a3',
    'a1',
    'a2',
  ])
})

test('reorder steps returns the detail task steps', () => {
  const state = makeState()
  expect(getDropResult(state, { ...baseDrop, detailTask: state.tasks[0], activeId: 's1', overId: 's3' })).toEqual({
    kind: RowKind.Step,
    ids: ['s2', 's3', 's1'],
  })
})

test('task dropped on its own list or on All is a no-op', () => {
  const state = makeState()
  expect(applyDrop(state, { ...baseDrop, activeId: 'a1', overId: 'A' })).toBeNull()
  expect(applyDrop(state, { ...baseDrop, activeId: 'a1', overId: 'all' })).toBeNull()
})

test('mismatched ids are no-ops', () => {
  const state = makeState()
  const expectNoop = (drop: Partial<DropInput>) =>
    expect(
      applyDrop(state, { ...baseDrop, detailTask: state.tasks[0], activeId: 'a1', overId: 'a2', ...drop }),
    ).toBeNull()

  expectNoop({ activeId: 's1', overId: 'a2' })
  expectNoop({ activeId: 'a1', overId: 's1' })
  expectNoop({ activeId: 's1', overId: 'x1' })
  expectNoop({ activeId: 'A', overId: 'a1' })
  expectNoop({ activeId: 'b1', overId: 'a1' })
})

const stateArbitrary = fc
  .record({
    listCount: fc.nat({ max: 4 }),
    tasks: fc.array(fc.record({ list: fc.nat(), isAddedToToday: fc.boolean(), stepCount: fc.nat({ max: 3 }) }), {
      maxLength: 6,
    }),
  })
  .map(({ listCount, tasks }): ListsAndTasks => ({
    lists: Array.from({ length: listCount }, (_, index) => makeList(`L${index}`)),
    tasks: tasks.map((task, taskIndex) =>
      makeTask(`T${taskIndex}`, {
        listId: listCount ? `L${task.list % listCount}` : null,
        isAddedToToday: task.isAddedToToday,
        steps: Array.from({ length: task.stepCount }, (_, stepIndex) => makeStep(`T${taskIndex}S${stepIndex}`)),
      }),
    ),
  }))

const caseArbitrary = stateArbitrary.chain((state) => {
  const listIds = getIds(state.lists)
  const allIds = [...listIds, ...getIds(state.tasks), ...state.tasks.flatMap((task) => getIds(task.steps)), 'unknown']
  return fc.constantFrom(...listIds, ALL_LIST_ID, TODAY_LIST_ID, 'unknown').chain((selectedListId) =>
    fc.record({
      state: fc.constant(state),
      drop: fc.record({
        selectedListId: fc.constant(selectedListId),
        detailTask: fc.constantFrom(...filterTasksInList(state.tasks, selectedListId), undefined),
        activeId: fc.constantFrom(...allIds),
        overId: fc.constantFrom(...allIds),
        isAfter: fc.boolean(),
      }),
    }),
  )
})

const hasId = (items: { id: string }[], id: string) => items.some((item) => item.id === id)

const getGroupsByKind = (state: ListsAndTasks, drop: DropInput) => ({
  [RowKind.List]: state.lists,
  [RowKind.Task]: filterTasksInList(state.tasks, drop.selectedListId),
  [RowKind.Step]: drop.detailTask?.steps ?? [],
})

test('property: the dropped group keeps the same items, unchanged', () => {
  fc.assert(
    fc.property(caseArbitrary, ({ state, drop }) => {
      const result = applyDrop(state, drop)
      if (!result) return fc.pre(false)

      const group: { id: string }[] = getGroupsByKind(state, drop)[result.kind]
      expect(getIds(result.items).toSorted()).toEqual(getIds(group).toSorted())
      for (const item of result.items) expect(group).toContain(item)
    }),
  )
})

test('property: dropping an item on itself is a no-op', () => {
  fc.assert(
    fc.property(caseArbitrary, ({ state, drop }) => {
      expect(applyDrop(state, { ...drop, overId: drop.activeId })).toBeNull()
    }),
  )
})

test('property: drops outside lists, visible tasks, or detail steps are no-ops', () => {
  fc.assert(
    fc.property(caseArbitrary, ({ state, drop }) => {
      const isInBoth = (items: { id: string }[]) => hasId(items, drop.activeId) && hasId(items, drop.overId)
      fc.pre(!Object.values(getGroupsByKind(state, drop)).some(isInBoth))
      expect(applyDrop(state, drop)).toBeNull()
    }),
  )
})

const orderArbitrary = fc.integer({ min: 2, max: 8 }).chain((count) =>
  fc.record({
    order: fc.constant(Array.from({ length: count }, (_, index) => `L${index}`)),
    from: fc.nat({ max: count - 1 }),
    over: fc.nat({ max: count - 1 }),
    isAfter: fc.boolean(),
  }),
)

const buildListState = (order: string[]): ListsAndTasks => ({ lists: order.map(makeList), tasks: [] })

const buildTaskState = (order: string[]): ListsAndTasks => ({
  lists: [makeList('A')],
  tasks: order.toReversed().map((id) => makeTask(id, { listId: 'A' })),
})

const views = [
  [buildListState, getListOrder],
  [buildTaskState, getShownOrder],
] as const

test('property: dropping into the original gap leaves the order unchanged', () => {
  fc.assert(
    fc.property(orderArbitrary, ({ order, from, isAfter }) => {
      const overIndex = isAfter ? from - 1 : from + 1
      fc.pre(overIndex >= 0 && overIndex < order.length)

      for (const [build, getView] of views) {
        const drop = { ...baseDrop, activeId: order[from] ?? '', overId: order[overIndex] ?? '', isAfter }
        expect(getView(build(order), drop)).toEqual(order)
      }
    }),
  )
})

test('property: a drop lands before or after the hovered item and keeps the others in order', () => {
  fc.assert(
    fc.property(orderArbitrary, ({ order, from, over, isAfter }) => {
      fc.pre(from !== over)

      const activeId = order[from] ?? ''
      const overId = order[over] ?? ''

      for (const [build, getView] of views) {
        const result = getView(build(order), { ...baseDrop, activeId, overId, isAfter })
        expect(result.indexOf(activeId)).toBe(result.indexOf(overId) + (isAfter ? 1 : -1))
        expect(result.filter((id) => id !== activeId)).toEqual(order.filter((id) => id !== activeId))
      }
    }),
  )
})

const buildFiveTaskState = () => buildTaskState(['t0', 't1', 't2', 't3', 't4'])
const dropMany = (dragIds: string[], overId: string, isAfter: boolean) =>
  getShownOrder(buildFiveTaskState(), { ...baseDrop, activeId: dragIds[0] ?? '', dragIds, overId, isAfter })

test('dragging several tasks moves them together in their shown order', () => {
  expect(dropMany(['t3', 't1'], 't0', false)).toEqual(['t1', 't3', 't0', 't2', 't4'])
  expect(dropMany(['t1', 't3'], 't4', true)).toEqual(['t0', 't2', 't4', 't1', 't3'])
  expect(dropMany(['t0', 't4'], 't2', true)).toEqual(['t1', 't2', 't0', 't4', 't3'])
  expect(dropMany(['t0', 't4'], 't2', false)).toEqual(['t1', 't0', 't4', 't2', 't3'])
})

test('dropping several tasks on one of themselves is a no-op', () => {
  expect(dropMany(['t1', 't3'], 't3', true)).toEqual(['t0', 't1', 't2', 't3', 't4'])
})

const multiArbitrary = fc.integer({ min: 2, max: 8 }).chain((count) =>
  fc.record({
    order: fc.constant(Array.from({ length: count }, (_, index) => `T${index}`)),
    picks: fc.uniqueArray(fc.nat({ max: count - 1 }), { minLength: 1, maxLength: count }),
    over: fc.nat({ max: count - 1 }),
    isAfter: fc.boolean(),
  }),
)

test('property: dragged tasks land as one block next to the hovered task in their shown order', () => {
  fc.assert(
    fc.property(multiArbitrary, ({ order, picks, over, isAfter }) => {
      const dragIds = picks.map((pickIndex) => order[pickIndex] ?? '')
      const overId = order[over] ?? ''
      const activeId = dragIds[0] ?? ''
      fc.pre(!dragIds.includes(overId))

      const result = getShownOrder(buildTaskState(order), { ...baseDrop, activeId, dragIds, overId, isAfter })
      expect(result.toSorted()).toEqual(order.toSorted())

      const moved = order.filter((id) => dragIds.includes(id))
      const start = result.indexOf(overId) + (isAfter ? 1 : -moved.length)
      expect(result.slice(start, start + moved.length)).toEqual(moved)
      expect(result.filter((id) => !dragIds.includes(id))).toEqual(order.filter((id) => !dragIds.includes(id)))
    }),
  )
})

test('property: dropping dragged tasks on one of themselves is a no-op', () => {
  fc.assert(
    fc.property(multiArbitrary, ({ order, picks, isAfter }) => {
      const dragIds = picks.map((pickIndex) => order[pickIndex] ?? '')
      for (const overId of dragIds) {
        const drop = { ...baseDrop, activeId: dragIds[0] ?? '', dragIds, overId, isAfter }
        expect(getShownOrder(buildTaskState(order), drop)).toEqual(order)
      }
    }),
  )
})

test('property: one dragged task moves the same with or without dragIds', () => {
  fc.assert(
    fc.property(caseArbitrary, ({ state, drop }) => {
      expect(applyDrop(state, { ...drop, dragIds: [drop.activeId] })).toEqual(applyDrop(state, drop))
    }),
  )
})

const orderedArbitrary = fc
  .array(fc.integer({ min: -5, max: 5 }), { maxLength: 8 })
  .map((orders) => orders.map((order, index) => ({ id: `I${index}`, order })))

test('property: applying order patches numbers the items 0..n-1', () => {
  fc.assert(
    fc.property(orderedArbitrary, (items) => {
      const patches = buildOrderPatches(items)
      const patched = items.map((item) => ({ ...item, ...patches.find((patch) => patch.id === item.id) }))

      expect(patched.map((item) => item.order)).toEqual(items.map((_, index) => index))
      expect(buildOrderPatches(patched)).toEqual([])
    }),
  )
})

test('buildMovePatches puts tasks below the lowest order in the target list, keeping their order', () => {
  const tasks = [
    makeTask('a', { listId: 'A', order: 3 }),
    makeTask('b', { listId: 'B', order: -2 }),
    makeTask('c', { listId: 'B', order: 5 }),
    makeTask('d', { listId: 'C', order: -9 }),
  ]
  expect(buildMovePatches(tasks, ['a', 'd'], 'B')).toEqual([
    { id: 'a', listId: 'B', order: -4 },
    { id: 'd', listId: 'B', order: -3 },
  ])
  expect(buildMovePatches(tasks, ['a'], 'D')).toEqual([{ id: 'a', listId: 'D', order: -1 }])
})

test('filterIdsToMove skips tasks already in the target list', () => {
  const tasks = [makeTask('a', { listId: 'A' }), makeTask('b', { listId: 'B' }), makeTask('c', { listId: 'C' })]
  expect(filterIdsToMove(tasks, ['a', 'b'], 'B')).toEqual(['a'])
  expect(filterIdsToMove(tasks, ['a', 'c'], 'B')).toEqual(['a', 'c'])
  expect(filterIdsToMove(tasks, ['b'], 'B')).toEqual([])
})

test('filterIdsToMove skips tasks already in Today', () => {
  const tasks = [makeTask('a'), makeTask('b', { isAddedToToday: true }), makeTask('c')]
  expect(filterIdsToMove(tasks, ['a', 'b', 'c'], TODAY_LIST_ID)).toEqual(['a', 'c'])
  expect(filterIdsToMove(tasks, ['b'], TODAY_LIST_ID)).toEqual([])
})
