import repeatCases from '../../src/shared/test/repeat_cases.json' with { type: 'json' }
import { createFakeBackend, deriveRepeatFields, makeSeedTask } from '../fakeBackend'

const URL_BASE = 'https://api.example.amazonaws.com'

const checkOff = (backend: ReturnType<typeof createFakeBackend>, today: string) =>
  backend.handle('PATCH', `${URL_BASE}/tasks?today=${today}`, [{ id: 't', stage: 'done' }])

test.each(repeatCases)('$repeat due $due checked off $today', ({ repeat, due, today, expected }) => {
  const backend = createFakeBackend({
    lists: [],
    tasks: [{ ...makeSeedTask('t', 'T', null), due, repeat, ...deriveRepeatFields(due) }],
    steps: [],
  })

  let now = today
  const results = expected.map(() => {
    const { body } = checkOff(backend, now)
    now = (body as { tasks: { due: string }[] }).tasks[0]?.due ?? ''
    return now
  })

  expect(results).toEqual(expected)
})

test('restarting a recurring task reopens its steps and keeps the repeat day', () => {
  const backend = createFakeBackend({
    lists: [],
    tasks: [
      {
        ...makeSeedTask('t', 'T', null),
        due: '2027-01-30',
        repeat: 'monthly',
        repeatDay: 30,
        repeatEndOfMonth: false,
        stage: 'inProgress',
      },
    ],
    steps: [
      { id: 's1', taskId: 't', title: 'A', stage: 'done', order: 0 },
      { id: 's2', taskId: 't', title: 'B', stage: 'cancelled', order: 1 },
    ],
  })

  expect(checkOff(backend, '2027-01-30').body).toEqual({
    lists: [],
    tasks: [expect.objectContaining({ due: '2027-02-28', stage: 'open', repeatDay: 30, repeatEndOfMonth: false })],
    steps: [expect.objectContaining({ id: 's1', stage: 'open' }), expect.objectContaining({ id: 's2', stage: 'open' })],
  })
  expect(backend.store.steps.map((step) => step.stage)).toEqual(['open', 'open'])
  expect(checkOff(backend, '2027-02-28').body).toEqual({
    lists: [],
    tasks: [expect.objectContaining({ due: '2027-03-30' })],
    steps: [],
  })
})

test('the fake backend mirrors repeat validation', () => {
  const backend = createFakeBackend({
    lists: [],
    tasks: [
      makeSeedTask('plain', 'P', null),
      { ...makeSeedTask('t', 'T', null), due: '2026-11-23', repeat: 'weekly', repeatDay: 23, repeatEndOfMonth: false },
    ],
    steps: [],
  })

  const getPatchStatus = (body: object[], query = '') =>
    backend.handle('PATCH', `${URL_BASE}/tasks${query}`, body).status

  expect(getPatchStatus([{ id: 'plain', repeat: 'daily' }])).toBe(400)
  expect(getPatchStatus([{ id: 't', stage: 'done' }])).toBe(400)
  expect(getPatchStatus([{ id: 't', stage: 'done' }], '?today=tomorrow')).toBe(400)
  expect(getPatchStatus([{ id: 't', stage: 'cancelled' }])).toBe(200)
  expect(getPatchStatus([{ id: 't', due: null }])).toBe(200)
  expect(backend.store.tasks[1]).toMatchObject({
    due: null,
    repeat: null,
    repeatDay: null,
    repeatEndOfMonth: null,
    stage: 'cancelled',
  })
})

test('clearing repeat or creating without it leaves no repeat fields', () => {
  const backend = createFakeBackend({
    lists: [],
    tasks: [
      { ...makeSeedTask('t', 'T', null), due: '2026-11-30', repeat: 'monthly', repeatDay: 30, repeatEndOfMonth: true },
    ],
    steps: [],
  })

  const noRepeat = { repeat: null, repeatDay: null, repeatEndOfMonth: null }
  expect(backend.handle('PATCH', `${URL_BASE}/tasks`, [{ id: 't', repeat: null }]).body).toEqual({
    lists: [],
    tasks: [expect.objectContaining({ due: '2026-11-30', ...noRepeat })],
    steps: [],
  })
  expect(backend.handle('POST', `${URL_BASE}/tasks`, { title: 'N', order: 0 }).body).toEqual({
    lists: [],
    tasks: [expect.objectContaining(noRepeat)],
    steps: [],
  })
})

test('deletes return every removed id including cascaded children', () => {
  const backend = createFakeBackend()
  const remove = (kind: string, ids: string[]) => backend.handle('DELETE', `${URL_BASE}/${kind}`, { ids })

  expect(remove('lists', ['groceries'])).toEqual({
    status: 200,
    body: { lists: ['groceries'], tasks: ['g1', 'g2'], steps: ['g1a'] },
  })
  expect(remove('tasks', ['w1'])).toEqual({ status: 200, body: { lists: [], tasks: ['w1'], steps: [] } })
  expect(remove('steps', ['missing'])).toEqual({ status: 200, body: { lists: [], tasks: [], steps: [] } })
})
