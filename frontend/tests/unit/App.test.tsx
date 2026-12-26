import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DndContextProps, DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import App from '../../src/App'
import { RowKind } from '../../src/types'
import { createFakeBackend, makeSeedTask } from '../fakeBackend'
import { stubViewport } from './viewport'

const dragAndDrop = vi.hoisted(() => ({ props: {} as DndContextProps }))
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actualModule = await importOriginal<typeof import('@dnd-kit/core')>()
  return {
    ...actualModule,
    DndContext: (props: DndContextProps) => {
      dragAndDrop.props = props
      return <actualModule.DndContext {...props} />
    },
  }
})

let backend: ReturnType<typeof createFakeBackend>
beforeEach(() => {
  backend = createFakeBackend()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const { status, body } = backend.handle(
      init.method ?? 'GET',
      url,
      init.body ? JSON.parse(init.body as string) : undefined,
    )
    return { status, ok: status < 400, json: async () => body }
  })
})

type User = ReturnType<typeof userEvent.setup>

const setup = async () => {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('navigation')
  return user
}

const getNav = () => screen.getByRole('navigation')
const getMain = () => screen.getByRole('main')
const getAside = () => screen.getByRole('complementary')

const getTextWithout = (element: HTMLElement, selector: string) => {
  const clone = element.cloneNode(true) as HTMLElement
  clone.querySelectorAll(selector).forEach((node) => node.remove())
  return clone.textContent ?? ''
}

const getRowName = (rowElement: HTMLElement) => getTextWithout(rowElement, 'button, p, [aria-hidden]')

const getRowsIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-kind]')]
const getNamesIn = (root: HTMLElement) => getRowsIn(root).map(getRowName)
const getTaskNames = () => getNamesIn(getMain())
const getStepNames = () => getNamesIn(getAside())

const getListNames = () =>
  getRowsIn(getNav()).map((rowElement) => getTextWithout(rowElement, '[aria-hidden]').replace(/\d+$/, ''))

const getRow = (name: string, root: HTMLElement = getMain()) => {
  const match = getRowsIn(root).find((rowElement) => getRowName(rowElement) === name)
  if (!match) throw new Error(`No row named ${name}`)
  return match
}

const pick = async (user: User, trigger: HTMLElement, option: string, role = 'menuitemradio') => {
  await user.click(trigger)
  await user.click(screen.getByRole(role, { name: option }))
  await flush()
}

const getToggleButton = (name: string) => within(getRow(name)).getByRole('button', { name: /^Mark / })

const toggleDone = async (user: User, name: string) => {
  await user.click(getToggleButton(name))
  await flush()
}

const getLast = (elements: HTMLElement[]) => {
  const element = elements.at(-1)
  if (!element) throw new Error('No elements')
  return element
}

const getDueButton = () => within(getAside()).getByRole('button', { name: /^Due date/ })

const enterDate = async (date: string) => {
  const dateInput = screen.getByLabelText('Pick a date')
  fireEvent.change(dateInput, { target: { value: date } })
  fireEvent.keyDown(dateInput, { key: 'Enter' })
  await flush()
}

const pickDueDate = async (user: User, date: string) => {
  await user.click(getDueButton())
  await enterDate(date)
}

const getSubmenuRow = (label: string) => screen.getByRole('menuitem', { name: new RegExp(`^${label}`) })

const clickSubmenuItem = async (user: User, parent: string, leaf: string) => {
  await user.hover(getSubmenuRow(parent))
  fireEvent.click(screen.getByText(leaf, { selector: '[role^="menuitem"] span[title]' }))
  await flush()
}

const rightClick = (user: User, element: HTMLElement) => user.pointer({ keys: '[MouseRight]', target: element })

const deleteViaMenu = async (user: User, element: HTMLElement, label: string) => {
  await rightClick(user, element)
  await user.click(screen.getByRole('menuitem', { name: label }))
}

const addList = async (user: User, name: string) => {
  await user.type(screen.getByPlaceholderText('Add a list'), `${name}{Enter}`)
}

const addStep = async (user: User, name: string) => {
  await user.type(within(getAside()).getByPlaceholderText('Add a step'), `${name}{Enter}`)
}

const getListActions = () => screen.getByRole('button', { name: 'List actions' })
const getSortRow = () => screen.getByRole('menuitem', { name: /^Sort/ })

const openSortMenu = async (user: User) => {
  await user.click(getListActions())
  await user.hover(getSortRow())
}

const sortBy = async (user: User, option: string) => {
  await openSortMenu(user)
  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: option }))
  await flush()
}

const selectMilkAndEggs = async (user: User) => {
  await user.click(getRow('Milk'))
  await user.keyboard('{Control>}')
  await user.click(getRow('Eggs'))
  await user.keyboard('{/Control}')
}

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)))

const freezeTime = (now: string) => {
  vi.setSystemTime(new Date(now))
  onTestFinished(() => {
    vi.useRealTimers()
  })
}

const dragDrop = async (kind: RowKind, activeId: string, overId: string, isAfter = true) => {
  const activatorEvent = new MouseEvent('mousedown')
  const active = { id: activeId, data: { current: { kind, clone: null } } }
  act(() => dragAndDrop.props.onDragStart?.({ active, activatorEvent } as unknown as DragStartEvent))
  const over = { id: overId, rect: { top: isAfter ? -2 : 2, height: 2 } }
  act(() =>
    dragAndDrop.props.onDragEnd?.({ active, activatorEvent, over, delta: { x: 0, y: 0 } } as unknown as DragEndEvent),
  )
  await flush()
}

const getOrder = (kind: 'lists' | 'tasks' | 'steps', id: string) =>
  backend.store[kind].find((item) => item.id === id)?.order
const findTask = (id: string) => backend.store.tasks.find((task) => task.id === id)

const getStepRow = (name: string) => getRow(name, getAside())
const isSelected = (element: HTMLElement) => element.dataset.selected === 'true'
const getStepSelection = () => ['2% lactose free', 'Skim', 'Oat'].map((name) => isSelected(getStepRow(name)))
const getStepStage = (name: string) => backend.store.steps.find((step) => step.title === name)?.stage

const addMilkSteps = async (user: User) => {
  await user.click(getRow('Milk'))
  await addStep(user, 'Skim')
  await addStep(user, 'Oat')
  await flush()
}

test('opening the context menu cancels an in-progress rename', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(within(getAside()).getByText('2% lactose free'))
  expect(within(getAside()).getByDisplayValue('2% lactose free')).toBeInTheDocument()

  await rightClick(user, within(getMain()).getByText('Milk'))
  expect(within(getAside()).queryByDisplayValue('2% lactose free')).not.toBeInTheDocument()
  expect(screen.getByRole('menuitem', { name: 'Delete task' })).toBeInTheDocument()
  expect(within(getAside()).getByText('2% lactose free')).toBeInTheDocument()
})

test('deleting every list falls back to the All view with no tasks', async () => {
  const user = await setup()
  for (const name of ['Groceries', 'Work', 'Home']) {
    await deleteViaMenu(user, within(getNav()).getByText(name), 'Delete list')
  }
  expect(screen.getByRole('heading', { name: 'All' })).toBeInTheDocument()
  expect(getTaskNames()).toHaveLength(0)
})

test('deleting a list that is not selected keeps the current list and the open panel', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await deleteViaMenu(user, within(getNav()).getByText('Home'), 'Delete list')
  expect(within(getNav()).queryByText('Home')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Groceries' })).toBeInTheDocument()
  expect(within(getAside()).getByRole('heading', { name: 'Milk' })).toBeInTheDocument()
})

test('deleting the selected list sends one batch request and selects the list before it', async () => {
  const user = await setup()
  const deletes: unknown[] = []
  const realFetch = fetch
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') deletes.push([new URL(url).pathname, JSON.parse(init.body as string)])
    return realFetch(url, init)
  })

  await user.click(within(getNav()).getByText('Work'))
  await deleteViaMenu(user, within(getNav()).getByText('Work'), 'Delete list')
  await flush()
  expect(deletes).toEqual([['/lists', { ids: ['work'] }]])
  expect(screen.getByRole('heading', { name: 'Groceries' })).toBeInTheDocument()
  expect(getListNames()).not.toContain('Work')
  expect(backend.store.tasks.some((task) => task.listId === 'work')).toBe(false)
})

test('deleting a list removes only the tasks the server returns', async () => {
  const user = await setup()
  const handle = backend.handle
  backend.handle = (method, url, body) =>
    method === 'DELETE'
      ? { status: 200, body: { lists: ['groceries'], tasks: ['g1'], steps: ['g1a'] } }
      : handle(method, url, body)

  await deleteViaMenu(user, within(getNav()).getByText('Groceries'), 'Delete list')
  await user.click(within(getNav()).getByText('All'))
  expect(getTaskNames()).toContain('Eggs')
  expect(getTaskNames()).not.toContain('Milk')
})

test('a list created while a delete is in flight survives and stays selected', async () => {
  const user = await setup()
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const realFetch = fetch
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') await gate
    return realFetch(url, init)
  })

  await user.click(within(getNav()).getByText('Work'))
  await deleteViaMenu(user, within(getNav()).getByText('Work'), 'Delete list')
  await addList(user, 'Fun')
  expect(screen.getByRole('heading', { name: 'Fun' })).toBeInTheDocument()

  release()
  await flush()
  expect(getListNames()).toEqual(expect.arrayContaining(['Groceries', 'Home', 'Fun']))
  expect(within(getNav()).queryByText('Work')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Fun' })).toBeInTheDocument()
})

test('whitespace-only names are ignored', async () => {
  const user = await setup()
  await user.type(screen.getByPlaceholderText('Add a task'), '   {Enter}')
  expect(getTaskNames()).toEqual(['Eggs', 'Milk'])

  await user.click(within(getMain()).getByText('Milk'))
  await addStep(user, '   ')
  expect(getStepNames()).toEqual(['2% lactose free'])

  await addList(user, '   ')
  expect(getListNames()).toEqual(['Groceries', 'Work', 'Home'])
})

test('the due date row picks a date and choosing the current one clears it', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await pickDueDate(user, '2030-01-15')
  expect(findTask('g1')?.due).toBe('2030-01-15')
  expect(screen.queryByRole('menu')).toBeNull()

  await user.click(getDueButton())
  expect(screen.getByLabelText('Pick a date')).toHaveValue('2030-01-15')
  expect(screen.queryByRole('menuitemcheckbox', { checked: true })).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Clear due date' }))
  await flush()
  expect(screen.queryByRole('menu')).toBeNull()
  expect(findTask('g1')?.due).toBeNull()
  expect(getDueButton()).toHaveAccessibleName('Due date')
})

test('choosing the current priority or repeat in the panel clears it', async () => {
  Object.assign(findTask('g1') ?? {}, { due: '2030-01-07', repeat: 'weekly', priority: 'high' })
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await pick(user, within(getAside()).getByRole('button', { name: 'Priority: High' }), 'High', 'menuitemcheckbox')
  await pick(user, getRepeatButton(), 'Weekly', 'menuitemcheckbox')

  expect(findTask('g1')).toMatchObject({ priority: null, repeat: null, due: '2030-01-07' })
  expect(within(getAside()).getByRole('button', { name: 'Priority' })).toBeInTheDocument()
  expect(getRepeatButton()).toHaveAccessibleName('Repeat')
})

test('clicking the Today row adds the task, and only the X removes it', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  expect(within(getAside()).queryByRole('button', { name: 'Remove from Today' })).toBeNull()

  await user.click(within(getAside()).getByRole('button', { name: 'Add to Today' }))
  expect(findTask('g1')?.isAddedToToday).toBe(true)

  await user.click(within(getAside()).getByText('Added to Today'))
  expect(findTask('g1')?.isAddedToToday).toBe(true)

  await user.click(within(getAside()).getByRole('button', { name: 'Remove from Today' }))
  expect(findTask('g1')?.isAddedToToday).toBe(false)
  expect(within(getAside()).getByRole('button', { name: 'Add to Today' })).toBeInTheDocument()
})

test('closing and reopening a task keeps position', async () => {
  const user = await setup()
  await user.click(within(getNav()).getByText('Work'))
  await toggleDone(user, 'Reply to emails')
  expect(getTaskNames()).toEqual(['Review PR', 'Update docs', 'Reply to emails'])

  await toggleDone(user, 'Reply to emails')
  expect(getTaskNames()).toEqual(['Review PR', 'Update docs', 'Reply to emails'])
})

test("detail pane shows the selected task's own values", async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await pickDueDate(user, '2000-01-01')
  await pick(user, within(getAside()).getByRole('button', { name: 'Stage: Open' }), 'In progress')
  await pick(user, within(getAside()).getByRole('button', { name: 'Priority' }), 'High', 'menuitemcheckbox')
  expect(getDueButton()).toHaveAccessibleName(/^Due date: .*, overdue$/)
  expect(within(getAside()).getByRole('button', { name: 'Stage: In progress' })).toBeInTheDocument()

  await user.click(within(getMain()).getByText('Eggs'))
  expect(getDueButton()).toHaveAccessibleName('Due date')
  expect(within(getAside()).getByRole('button', { name: 'Priority' })).toBeInTheDocument()
  expect(within(getAside()).getByRole('button', { name: 'Stage: Open' })).toBeInTheDocument()
})

test('mixed selection offers Add, all-in-Today offers Remove', async () => {
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.click(getLast(screen.getAllByText('Add to Today')))
  await user.click(getRow('Milk'))
  await user.keyboard('{Control>}')
  await user.click(getRow('Eggs'))
  await user.keyboard('{/Control}')
  await rightClick(user, getRow('Eggs'))
  expect(screen.queryByText('Remove from Today')).toBeNull()

  await user.click(getLast(screen.getAllByText('Add to Today')))
  await rightClick(user, getRow('Eggs'))
  expect(screen.getByText('Remove from Today')).toBeInTheDocument()

  await user.click(screen.getByText('Remove from Today'))
  await user.click(within(getNav()).getByText('Today'))
  expect(getTaskNames()).toEqual([])
})

test('a failing bulk patch leaves every item unchanged and shows the banner', async () => {
  const user = await setup()
  await selectMilkAndEggs(user)
  backend.store.tasks = backend.store.tasks.filter((task) => task.id !== 'g2')
  await rightClick(user, getRow('Milk'))
  await clickSubmenuItem(user, 'Set priority', 'High')
  expect(screen.getByRole('alert')).toHaveTextContent('Not found')
  expect(within(getMain()).queryByTitle('High priority')).toBeNull()
  expect(findTask('g1')).toMatchObject({ priority: null })
})

describe('multi-select', () => {
  test('deleting a step from its menu does not select the row behind it', async () => {
    const user = await setup()
    await user.click(getRow('Milk'))
    await addStep(user, 'Skim')
    await addStep(user, 'Oat')
    await deleteViaMenu(user, getStepRow('Oat'), 'Delete step')
    expect(getStepNames()).toEqual(['2% lactose free', 'Skim'])
  })

  test('ctrl-click toggles steps, shift-click adds a range, plain click clears', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.keyboard('{Control>}')
    await user.click(getStepRow('2% lactose free'))
    await user.keyboard('{/Control}')
    await user.keyboard('{Shift>}')
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Shift}')
    expect(getStepSelection()).toEqual([true, true, true])

    await user.keyboard('{Control>}')
    await user.click(getStepRow('Skim'))
    await user.keyboard('{/Control}')
    expect(getStepSelection()).toEqual([true, false, true])

    await user.click(getStepRow('Skim'))
    expect(getRowsIn(getAside()).some(isSelected)).toBe(false)
  })

  test('Escape clears the step selection and keeps the panel', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.keyboard('{Control>}')
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Control}')
    await user.keyboard('{Escape}')
    expect(isSelected(getStepRow('Oat'))).toBe(false)
    expect(getAside()).toBeInTheDocument()
  })

  test('the step menu sets the stage of every selected step, then deletes them', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.keyboard('{Control>}')
    await user.click(getStepRow('Skim'))
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Control}')
    await rightClick(user, getStepRow('Oat'))
    expect(screen.getByText('2 steps')).toBeInTheDocument()

    await clickSubmenuItem(user, 'Set stage', 'Waiting')
    expect([getStepStage('Skim'), getStepStage('Oat'), getStepStage('2% lactose free')]).toEqual([
      'waiting',
      'waiting',
      'open',
    ])

    await rightClick(user, getStepRow('Skim'))
    await clickSubmenuItem(user, 'Set stage', 'Open')
    expect([getStepStage('Skim'), getStepStage('Oat')]).toEqual(['open', 'open'])

    await deleteViaMenu(user, getStepRow('Skim'), 'Delete steps')
    await flush()
    expect(getStepNames()).toEqual(['2% lactose free'])
  })

  test('the step icon toggles done and open', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.click(within(getStepRow('Oat')).getByRole('button', { name: 'Mark done' }))
    await flush()
    expect(getStepStage('Oat')).toBe('done')
    expect(within(getStepRow('Oat')).getByRole('button', { name: 'Mark open' })).toHaveAttribute('title', 'Done')

    await user.click(within(getStepRow('Oat')).getByRole('button', { name: 'Mark open' }))
    await flush()
    expect(getStepStage('Oat')).toBe('open')
  })

  test('the step menu checks the shared stage only when all targets share it', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.click(within(getStepRow('Oat')).getByRole('button', { name: 'Mark done' }))
    await flush()
    await rightClick(user, getStepRow('Oat'))
    await user.hover(getSubmenuRow('Set stage'))
    expect(screen.getByRole('menuitemradio', { name: 'Done' })).toBeChecked()

    await user.keyboard('{Escape}')
    await user.keyboard('{Control>}')
    await user.click(getStepRow('Skim'))
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Control}')
    await rightClick(user, getStepRow('Oat'))
    await user.hover(getSubmenuRow('Set stage'))
    expect(screen.queryByRole('menuitemradio', { checked: true })).toBeNull()
  })

  test('the task step counter excludes cancelled steps', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.click(within(getStepRow('Skim')).getByRole('button', { name: 'Mark done' }))
    await rightClick(user, getStepRow('Oat'))
    await clickSubmenuItem(user, 'Set stage', 'Cancelled')
    expect(getRow('Milk')).toHaveTextContent('1/2')
  })

  test('right-clicking an unselected step targets only that step', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.keyboard('{Control>}')
    await user.click(getStepRow('Skim'))
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Control}')
    await rightClick(user, getStepRow('2% lactose free'))
    expect(screen.queryByText('2 steps')).toBeNull()

    await clickSubmenuItem(user, 'Set stage', 'Done')
    expect([getStepStage('2% lactose free'), getStepStage('Skim'), getStepStage('Oat')]).toEqual([
      'done',
      'open',
      'open',
    ])
  })

  test('the step selection clears when the detail task changes', async () => {
    const user = await setup()
    await addMilkSteps(user)
    await user.keyboard('{Control>}')
    await user.click(getStepRow('Oat'))
    await user.keyboard('{/Control}')
    await user.click(getRow('Eggs'))
    await user.click(getRow('Milk'))
    expect(isSelected(getStepRow('Oat'))).toBe(false)
  })
})

test('Escape in the add-step input or with the context menu open keeps the panel', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.type(within(getAside()).getByPlaceholderText('Add a step'), 'x{Escape}')
  expect(getAside()).toBeInTheDocument()

  await rightClick(user, within(getMain()).getByText('Milk'))
  expect(screen.getByRole('menuitem', { name: 'Delete task' })).toBeInTheDocument()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menuitem', { name: 'Delete task' })).toBeNull()
  expect(getAside()).toBeInTheDocument()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('complementary')).toBeNull()
})

test('a task that left the view is not deleted with the selection', async () => {
  const user = await setup()
  await user.click(screen.getByText('Milk'))
  await user.click(within(getAside()).getByRole('button', { name: 'Add to Today' }))
  await user.click(within(getNav()).getByText('Work'))
  await user.click(screen.getByText('Review PR'))
  await user.click(within(getAside()).getByRole('button', { name: 'Add to Today' }))
  await user.click(within(getNav()).getByText('Today'))
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(within(getAside()).getByRole('button', { name: 'Remove from Today' }))
  expect(getTaskNames()).toEqual(['Review PR'])

  await user.keyboard('{Control>}')
  await user.click(within(getMain()).getByText('Review PR'))
  await user.keyboard('{/Control}')
  await deleteViaMenu(user, within(getMain()).getByText('Review PR'), 'Delete task')
  await user.click(within(getNav()).getByText('All'))
  expect(getTaskNames()).toContain('Milk')
  expect(getTaskNames()).not.toContain('Review PR')
})

test('a new task shows first while storage appends it', async () => {
  const user = await setup()
  await user.type(screen.getByPlaceholderText('Add a task'), 'Bread{Enter}')
  expect(getTaskNames()).toEqual(['Bread', 'Eggs', 'Milk'])
  expect(backend.store.tasks.map((task) => task.title).at(-1)).toBe('Bread')
})

test('leading and trailing spaces are not stored', async () => {
  const user = await setup()
  await user.type(screen.getByPlaceholderText('Add a task'), '  Bread  {Enter}')
  expect(getTaskNames()[0]).toBe('Bread')

  await user.click(within(getMain()).getByText('Bread'))
  await addStep(user, '  Toast  ')
  expect(getStepNames()).toEqual(['Toast'])
})

test('the lists drawer opens from the menu button and closes on X or picking a list', async () => {
  stubViewport(375)
  const user = await setup()
  const getDrawer = () => getNav().parentElement
  expect(getDrawer()).toHaveClass('hidden')

  await user.click(screen.getByLabelText('Open lists'))
  expect(getDrawer()).not.toHaveClass('hidden')

  await user.click(screen.getByLabelText('Close lists'))
  expect(getDrawer()).toHaveClass('hidden')

  await user.click(screen.getByLabelText('Open lists'))
  await user.click(within(getNav()).getByText('Work'))
  expect(getDrawer()).toHaveClass('hidden')
  expect(screen.getByRole('heading', { name: 'Work' })).toBeInTheDocument()

  await user.click(screen.getByLabelText('Open lists'))
  expect(screen.getByRole('dialog', { name: 'Lists' })).toBeInTheDocument()
  expect(screen.getByLabelText('Close lists')).toHaveFocus()
  expect(getMain()).toHaveAttribute('inert')

  await user.keyboard('{Escape}')
  expect(getDrawer()).toHaveClass('hidden')
  expect(screen.getByLabelText('Open lists')).toHaveFocus()
  expect(getMain()).not.toHaveAttribute('inert')
})

test('on phones task detail is a modal dialog that returns focus when closed', async () => {
  stubViewport(375)
  const user = await setup()
  const milk = getRow('Milk')
  await user.click(milk)
  const dialog = screen.getByRole('dialog', { name: 'Milk' })
  expect(within(dialog).getByLabelText('Close panel')).toHaveFocus()
  expect(getMain()).toHaveAttribute('inert')
  expect(getNav().parentElement).toHaveAttribute('inert')

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(milk).toHaveFocus()
})

test('Escape with the drawer open closes only the drawer', async () => {
  stubViewport(375)
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(screen.getByLabelText('Close panel'))
  await user.click(screen.getByLabelText('Open lists'))
  await user.keyboard('{Escape}')
  expect(getNav().parentElement).toHaveClass('hidden')
})

test('right-click opens the menu without selecting or opening the task and returns focus on close', async () => {
  const user = await setup()
  const milk = getRow('Milk')
  milk.focus()
  await rightClick(user, milk)
  expect(screen.getByRole('menu')).toHaveFocus()
  expect(screen.queryByRole('complementary')).toBeNull()

  await user.keyboard('{Escape}')
  expect(milk).toHaveFocus()
})

test('Move to list offers the other lists and moves every selected task', async () => {
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Move to list'))
  const submenu = screen.getAllByRole('menu')[1]
  if (!submenu) throw new Error('No submenu')
  expect(within(submenu).getAllByRole('menuitemcheckbox')).toHaveLength(3)
  expect(within(submenu).getByRole('menuitemcheckbox', { name: 'Groceries' })).toBeChecked()
  await user.keyboard('{Escape}{Escape}')

  await selectMilkAndEggs(user)
  await rightClick(user, getRow('Eggs'))
  await clickSubmenuItem(user, 'Move to list', 'Home')
  expect(getTaskNames()).toEqual([])
  expect(backend.store.tasks.filter((task) => task.listId === 'home').map((task) => task.id)).toEqual(['g1', 'g2'])
})

test('a picked date saves only on Enter or on leaving the field', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(getDueButton())
  const dateInput = screen.getByLabelText('Pick a date')
  const handle = vi.spyOn(backend, 'handle')

  act(() => dateInput.focus())
  fireEvent.change(dateInput, { target: { value: '2030-02-15' } })
  await flush()
  expect(handle).not.toHaveBeenCalled()
  expect(screen.getByRole('menu')).toBeInTheDocument()

  act(() => dateInput.blur())
  await flush()
  expect(handle).toHaveBeenCalledTimes(1)
  expect(findTask('g1')?.due).toBe('2030-02-15')
  expect(screen.queryByRole('menu')).toBeNull()
})

test('Escape and leaving an unchanged date field save nothing', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(getDueButton())
  const handle = vi.spyOn(backend, 'handle')

  act(() => screen.getByLabelText('Pick a date').focus())
  act(() => screen.getByLabelText('Pick a date').blur())
  expect(screen.getByRole('menu')).toBeInTheDocument()

  act(() => screen.getByLabelText('Pick a date').focus())
  fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2030-02-15' } })
  await user.keyboard('{Escape}')
  await flush()
  expect(screen.queryByRole('menu')).toBeNull()
  expect(handle).not.toHaveBeenCalled()
})

test('clearing the due date discards an unsaved edit', async () => {
  Object.assign(findTask('g1') ?? {}, { due: '2030-01-15' })
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(getDueButton())
  const handle = vi.spyOn(backend, 'handle')

  act(() => screen.getByLabelText('Pick a date').focus())
  fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2030-02-15' } })
  await user.click(screen.getByRole('button', { name: 'Clear due date' }))
  await flush()
  expect(handle).toHaveBeenCalledTimes(1)
  expect(findTask('g1')?.due).toBeNull()
  expect(screen.queryByRole('menu')).toBeNull()
})

test('clearing the date in the calendar removes the due date', async () => {
  Object.assign(findTask('g1') ?? {}, { due: '2030-01-15' })
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await pickDueDate(user, '')
  expect(findTask('g1')?.due).toBeNull()
  expect(screen.queryByRole('menu')).toBeNull()
})

test('choosing the current list in the menu removes every selected task from it', async () => {
  const user = await setup()
  await selectMilkAndEggs(user)
  await rightClick(user, getRow('Eggs'))
  await clickSubmenuItem(user, 'Move to list', 'Groceries')
  expect([findTask('g1')?.listId, findTask('g2')?.listId]).toEqual([null, null])
  expect(getTaskNames()).toEqual([])
})

test('Move to list shows when the only list is the current one', async () => {
  backend.store.lists.splice(1)
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Move to list'))
  expect(screen.getByRole('menuitemcheckbox', { name: 'Groceries' })).toBeChecked()
})

test('on phones a submenu replaces the sheet and Back returns to the main list', async () => {
  stubViewport(375, true)
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.click(getSubmenuRow('Set due date'))
  const menu = screen.getByRole('menu')
  expect(within(menu).getByText('Set due date', { selector: 'p' })).toBeInTheDocument()
  expect(within(menu).queryByRole('menuitem', { name: 'Delete task' })).toBeNull()
  expect(within(menu).getAllByRole('menuitemcheckbox')[0]).toHaveTextContent('Today')

  await user.click(within(menu).getByLabelText('Back'))
  expect(within(menu).getByRole('menuitem', { name: 'Delete task' })).toBeInTheDocument()
  expect(within(menu).queryByLabelText('Back')).toBeNull()
  expect(within(menu).getByRole('menuitem', { name: 'Set due date' })).toHaveFocus()
})

test('on phones Back focuses the row of the submenu that was open', async () => {
  stubViewport(375, true)
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.click(getSubmenuRow('Move to list'))
  await user.click(screen.getByLabelText('Back'))
  expect(screen.getByRole('menuitem', { name: 'Move to list: Groceries' })).toHaveFocus()
})

test('choosing the current stage from the context menu sends no request', async () => {
  const user = await setup()
  const handle = vi.spyOn(backend, 'handle')
  await rightClick(user, getRow('Milk'))
  await clickSubmenuItem(user, 'Set stage', 'Open')
  await flush()
  expect(screen.queryByRole('menu')).toBeNull()
  expect(handle).not.toHaveBeenCalled()
})

test('Enter on a focused task row opens its detail', async () => {
  const user = await setup()
  getRow('Milk').focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('complementary', { name: 'Milk' })).toBeInTheDocument()
})

test('Today is a button that works by keyboard', async () => {
  const user = await setup()
  within(getNav()).getByRole('button', { name: /Today/ }).focus()
  await user.keyboard('{Enter}')
  expect(within(getMain()).getByRole('heading', { name: 'Today' })).toBeInTheDocument()
})

test('Enter or Space on the stage button does not open the row', async () => {
  const user = await setup()
  getToggleButton('Milk').focus()
  await user.keyboard('{Enter}')
  await flush()
  getToggleButton('Milk').focus()
  await user.keyboard(' ')
  await flush()
  expect(findTask('g1')?.stage).toBe('open')
  expect(screen.queryByRole('complementary')).toBeNull()
})

test('on phones Escape in a submenu goes back to the main list', async () => {
  stubViewport(375, true)
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.click(getSubmenuRow('Set priority'))
  await user.keyboard('{Escape}')
  expect(screen.getByRole('menu')).toHaveTextContent('Delete task')
  expect(screen.getByRole('menuitem', { name: 'Set priority' })).toHaveFocus()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).toBeNull()
})

test('on phones choosing a submenu item runs it and closes the menu', async () => {
  stubViewport(375, true)
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await user.click(getSubmenuRow('Move to list'))
  await user.click(screen.getByRole('menuitemcheckbox', { name: 'Home' }))
  await flush()
  expect(screen.queryByRole('menu')).toBeNull()
  expect(findTask('g1')?.listId).toBe('home')
})

test('the stage picker marks the current stage and Escape closes it without closing the panel', async () => {
  const user = await setup()
  await user.click(getRow('Milk'))
  const getStageButton = () => within(getAside()).getByRole('button', { name: /^Stage: / })
  getStageButton().focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('menuitemradio', { name: 'Open' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('menuitemradio', { name: 'Open' })).toHaveFocus()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(getAside()).toBeInTheDocument()
  expect(getStageButton()).toHaveFocus()

  await pick(user, getStageButton(), 'Open')
  expect(findTask('g1')?.stage).toBe('open')

  await pick(user, getStageButton(), 'Waiting')
  expect(findTask('g1')?.stage).toBe('waiting')
  expect(getToggleButton('Milk')).toHaveAttribute('title', 'Waiting')
})

test('the row stage icon toggles done and open without selecting the row', async () => {
  const user = await setup()
  await toggleDone(user, 'Eggs')
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(findTask('g2')?.stage).toBe('done')

  await toggleDone(user, 'Eggs')
  expect(findTask('g2')?.stage).toBe('open')

  await rightClick(user, getRow('Eggs'))
  await clickSubmenuItem(user, 'Set stage', 'Waiting')
  await toggleDone(user, 'Eggs')
  expect(findTask('g2')?.stage).toBe('done')

  await toggleDone(user, 'Eggs')
  expect(findTask('g2')?.stage).toBe('open')
})

test('progress ignores cancelled tasks', async () => {
  const user = await setup()
  await toggleDone(user, 'Milk')
  await rightClick(user, getRow('Eggs'))
  await clickSubmenuItem(user, 'Set stage', 'Cancelled')
  expect(within(getMain()).getByText(/of \d+ done/)).toHaveTextContent(`1 of ${getTaskNames().length - 1} done`)
})

test('picking the current sort again restores the order', async () => {
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await clickSubmenuItem(user, 'Set priority', 'Low')
  const before = getTaskNames()
  await openSortMenu(user)
  expect(screen.queryByRole('menuitemcheckbox', { checked: true })).toBeNull()

  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Priority' }))
  expect(screen.queryByRole('menu')).toBeNull()
  expect(getTaskNames().at(-1)).toBe('Milk')

  await openSortMenu(user)
  expect(getSortRow()).toHaveTextContent('Priority')
  expect(screen.getByRole('menuitemcheckbox', { checked: true })).toHaveAccessibleName('Priority')
  await user.keyboard('{Escape}')

  await sortBy(user, 'Priority')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(getTaskNames()).toEqual(before)

  await user.click(getListActions())
  expect(getSortRow()).not.toHaveTextContent('Priority')
})

test('sorting by stage sinks done tasks', async () => {
  const user = await setup()
  await toggleDone(user, 'Milk')
  const before = getTaskNames()
  await sortBy(user, 'Stage')
  expect(getTaskNames().at(-1)).toBe('Milk')
  expect(getListActions()).toHaveFocus()

  await sortBy(user, 'Stage')
  expect(getTaskNames()).toEqual(before)
  expect(getListActions()).toHaveFocus()
})

test('opening the list menu by keyboard focuses the first item and closing restores focus', async () => {
  const user = await setup()
  getListActions().focus()
  await user.keyboard('{Enter}')
  expect(getSortRow()).toHaveFocus()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('menu')).toBeNull()
  expect(getListActions()).toHaveFocus()
})

test('Enter and Space open and close a submenu', async () => {
  const user = await setup()
  getListActions().focus()
  await user.keyboard('{Enter}')

  for (const key of ['{Enter}', ' ']) {
    await user.keyboard(key)
    expect(getSortRow()).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard(key)
    expect(getSortRow()).toHaveAttribute('aria-expanded', 'false')
  }
})

test('the due submenu picks a date and clears it for every selected task', async () => {
  const user = await setup()
  await selectMilkAndEggs(user)
  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Set due date'))
  await enterDate('2030-01-15')
  expect([findTask('g1')?.due, findTask('g2')?.due]).toEqual(['2030-01-15', '2030-01-15'])
  expect(screen.queryByRole('menu')).toBeNull()

  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Set due date'))
  fireEvent.click(screen.getByRole('button', { name: 'Clear due date' }))
  await flush()
  expect([findTask('g1')?.due, findTask('g2')?.due]).toEqual([null, null])
})

const getMenuRowTexts = () =>
  within(screen.getByRole('menu'))
    .getAllByRole('menuitem')
    .map((item) => getTextWithout(item, '[aria-hidden]'))

test('the context menu shows values for set fields and names for empty or differing ones', async () => {
  Object.assign(findTask('g1') ?? {}, { due: '2030-01-15', priority: 'high', repeat: 'weekly' })
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  expect(getMenuRowTexts()).toEqual([
    'Open',
    'Add to Today',
    'Tue Jan 15 2030',
    'Weekly',
    'High',
    'Groceries',
    'Delete task',
  ])

  await user.keyboard('{Escape}')
  await rightClick(user, getRow('Eggs'))
  expect(getMenuRowTexts()).toEqual([
    'Open',
    'Add to Today',
    'Due date',
    'Repeat',
    'Priority',
    'Groceries',
    'Delete task',
  ])

  await user.keyboard('{Escape}')
  await selectMilkAndEggs(user)
  await rightClick(user, getRow('Milk'))
  expect(getMenuRowTexts()).toEqual([
    'Open',
    'Add to Today',
    'Due date',
    'Repeat',
    'Priority',
    'Groceries',
    'Delete tasks',
  ])
})

test('task properties follow one order in the menu, panel and row', async () => {
  freezeTime('2026-06-15T12:00:00Z')

  const user = await setup()
  await rightClick(user, getRow('Milk'))
  expect(
    within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map((item) => item.ariaLabel ?? getTextWithout(item, '[aria-hidden]')),
  ).toEqual([
    'Set stage: Open',
    'Add to Today',
    'Set due date',
    'Set repeat',
    'Set priority',
    'Move to list: Groceries',
    'Delete task',
  ])

  await user.keyboard('{Escape}')
  await user.click(getRow('Milk'))
  const panel = within(getAside())
  const order = [
    panel.getByRole('button', { name: /^Stage: / }),
    panel.getByRole('button', { name: 'Add to Today' }),
    getDueButton(),
    getRepeatButton(),
    panel.getByRole('button', { name: 'Priority' }),
    panel.getByRole('button', { name: /^List: / }),
  ]
  expect(
    [...getAside().querySelectorAll('button')].filter((element) => order.includes(element as HTMLElement)),
  ).toEqual(order)

  await user.click(panel.getByRole('button', { name: 'Add to Today' }))
  await pick(user, panel.getByRole('button', { name: 'Priority' }), 'High', 'menuitemcheckbox')
  await pickDueDate(user, '2026-12-01')
  expect(
    [...getRow('Milk').querySelectorAll('p > span:not([aria-hidden])')].map(
      (span) => span.getAttribute('title') ?? span.textContent,
    ),
  ).toEqual(['0/1', 'In Today', 'Due', 'High priority'])
})

const getRepeatIcon = (name: string) => within(getRow(name)).queryByTitle(/^Repeats /)

const getRepeatButton = () => within(getAside()).getByRole('button', { name: /^Repeat/ })

test('picking a repeat in the panel without a due date also sets due to today', async () => {
  freezeTime('2030-01-07T12:00:00')

  const user = await setup()
  await user.click(getRow('Milk'))
  const handleRequest = vi.spyOn(backend, 'handle')

  await pick(user, getRepeatButton(), 'Weekly', 'menuitemcheckbox')
  expect(handleRequest).toHaveBeenCalledOnce()
  expect(findTask('g1')).toMatchObject({ due: '2030-01-07', repeat: 'weekly' })
  expect(getRepeatButton()).toHaveTextContent('Weekly')
  expect(getRepeatIcon('Milk')).toBeInTheDocument()
  expect(getRepeatIcon('Eggs')).toBeNull()
  expect(within(getRow('Milk')).getByRole('img', { name: 'Due' }).parentElement).toHaveTextContent(/Today$/)
  expect(within(getAside()).getByTitle('Due')).toBeInTheDocument()
})

test('an overdue repeating task shows overdue and repeat separately in its row', async () => {
  Object.assign(findTask('g1') ?? {}, { due: '2020-01-06', repeat: 'weekly' })

  await setup()

  expect(within(getRow('Milk')).getByRole('img', { name: 'Overdue' })).toBeInTheDocument()
  expect(within(getRow('Milk')).getByRole('img', { name: 'Repeats weekly' })).toBeInTheDocument()
})

test('checking off a recurring task moves the due date and reopens it and its steps', async () => {
  freezeTime('2026-11-25T12:00:00')
  Object.assign(findTask('g1') ?? {}, { due: '2026-11-09', repeat: 'weekly', stage: 'inProgress' })
  Object.assign(backend.store.steps[0] ?? {}, { stage: 'done' })

  const user = await setup()
  await toggleDone(user, 'Milk')
  expect(findTask('g1')).toMatchObject({ due: '2026-11-30', stage: 'open', repeat: 'weekly' })
  expect(within(getRow('Milk')).getByText('Mon')).toBeInTheDocument()
  expect(getToggleButton('Milk')).toHaveAttribute('title', 'Open')
  expect(within(getRow('Milk')).getByText('0/1')).toBeInTheDocument()
  expect(getStepStage('2% lactose free')).toBe('open')

  await user.click(getRow('Milk'))
  expect(within(getStepRow('2% lactose free')).getByRole('button', { name: 'Mark done' })).toBeInTheDocument()
})

test('setting repeat in bulk keeps due dates and gives tasks without one today', async () => {
  freezeTime('2030-01-07T12:00:00')
  Object.assign(findTask('g1') ?? {}, { due: '2030-02-01' })

  const user = await setup()
  await selectMilkAndEggs(user)
  await rightClick(user, getRow('Milk'))
  await clickSubmenuItem(user, 'Set repeat', 'Monthly')
  expect([findTask('g1')?.repeat, findTask('g2')?.repeat]).toEqual(['monthly', 'monthly'])
  expect([findTask('g1')?.due, findTask('g2')?.due]).toEqual(['2030-02-01', '2030-01-07'])
  expect([getRepeatIcon('Milk'), getRepeatIcon('Eggs')]).toEqual([expect.anything(), expect.anything()])

  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Set repeat'))
  expect(screen.getByRole('menuitemcheckbox', { name: 'Monthly' })).toBeChecked()

  fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Monthly' }))
  await flush()
  expect([findTask('g1')?.repeat, findTask('g2')?.repeat]).toEqual([null, null])
  expect(getRepeatIcon('Milk')).toBeNull()
})

test('the row actions button opens the task menu', async () => {
  const user = await setup()
  await user.click(within(getRow('Milk')).getByLabelText('Task actions'))
  expect(screen.getByRole('menuitem', { name: 'Set stage: Open' })).toBeInTheDocument()
  expect(screen.queryByRole('complementary')).toBeNull()
})

test('the due submenu checks the current preset or custom date', async () => {
  const user = await setup()
  await rightClick(user, getRow('Milk'))
  await clickSubmenuItem(user, 'Set due date', 'Tomorrow')
  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Set due date'))
  expect(screen.getByRole('menuitemcheckbox', { name: 'Tomorrow' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('menuitemcheckbox', { name: 'Today' })).toHaveAttribute('aria-checked', 'false')
  expect(screen.queryByRole('button', { name: 'Clear due date' })).toBeNull()

  await enterDate('2030-01-15')
  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Set due date'))
  expect(screen.getByLabelText('Pick a date')).toHaveValue('2030-01-15')
  expect(screen.queryByRole('menuitemcheckbox', { checked: true })).toBeNull()
  expect(screen.getByRole('button', { name: 'Clear due date' })).toBeInTheDocument()
})

test('the detail pane moves the task to another list', async () => {
  const user = await setup()
  await user.click(within(getMain()).getByText('Milk'))
  await user.click(within(getAside()).getByRole('button', { name: /^List: / }))
  expect(screen.getByText('Move to list')).toBeInTheDocument()

  await user.click(screen.getByRole('menuitemcheckbox', { name: /Work/ }))
  await flush()
  expect(backend.store.tasks.find((task) => task.title === 'Milk')?.listId).toBe(
    backend.store.lists.find((list) => list.name === 'Work')?.id,
  )
})

test("a list name's leading emoji replaces the list icon", async () => {
  backend.store.lists[0] = { id: 'groceries', name: '📚 Books', order: 0 }
  const user = await setup()
  expect(within(getNav()).getByText('📚')).toBeInTheDocument()
  expect(within(getNav()).getByText('Books')).toBeInTheDocument()
  expect(within(getMain()).getByRole('heading', { name: '📚 Books' })).toBeInTheDocument()

  await user.click(within(getMain()).getByText('Milk'))
  const listRow = within(getAside()).getByRole('button', { name: 'List: Books' })
  expect(within(listRow).getByText('📚')).toBeInTheDocument()
  expect(within(listRow).getByText('Books')).toBeInTheDocument()

  await user.click(listRow)
  const option = screen.getByRole('menuitemcheckbox', { name: 'Books' })
  expect(option).toBeChecked()
  expect(within(option).getByText('📚')).toBeInTheDocument()
  await user.keyboard('{Escape}')

  await rightClick(user, getRow('Milk'))
  const moveRow = screen.getByRole('menuitem', { name: 'Move to list: Books' })
  expect(within(moveRow).getByText('📚')).toBeInTheDocument()
  expect(within(moveRow).getByText('Books')).toBeInTheDocument()
  expect(within(getMain()).queryByText('📋')).not.toBeInTheDocument()
})

test('a plain list name shows the default list icon', async () => {
  const user = await setup()
  expect(within(getMain()).getByText('📋')).toBeInTheDocument()

  await rightClick(user, getRow('Milk'))
  await user.hover(getSubmenuRow('Move to list'))
  const option = screen.getByRole('menuitemcheckbox', { name: 'Groceries' })
  expect(within(option).getByText('📋')).toBeInTheDocument()
})

test('choosing the current list in the panel removes the task from it', async () => {
  const user = await setup()
  await user.click(within(getNav()).getByText('All'))
  await user.click(getRow('Milk'))
  await pick(user, within(getAside()).getByRole('button', { name: 'List: Groceries' }), 'Groceries', 'menuitemcheckbox')
  expect(findTask('g1')?.listId).toBeNull()
  expect(within(getAside()).getByRole('button', { name: 'List' })).toBeInTheDocument()
})

test('the list menu renames and deletes the list', async () => {
  const user = await setup()
  await user.click(within(getNav()).getByText('Work'))
  await user.click(screen.getByLabelText('List actions'))
  await user.click(screen.getByRole('menuitem', { name: 'Rename list' }))
  await user.keyboard('{Control>}a{/Control}Office{Enter}')
  await flush()
  expect(within(getMain()).getByRole('heading', { name: 'Office' })).toBeInTheDocument()

  await user.click(screen.getByLabelText('List actions'))
  await user.click(screen.getByRole('menuitem', { name: 'Delete list' }))
  await flush()
  expect(getListNames()).not.toContain('Office')
})

test('smart lists offer sorting but not rename or delete, and empty ones have no list menu', async () => {
  const user = await setup()
  await user.click(within(getNav()).getByText('All'))
  await user.click(getListActions())
  expect(getSortRow()).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: 'Rename list' })).toBeNull()
  expect(screen.queryByRole('menuitem', { name: 'Delete list' })).toBeNull()
  await user.keyboard('{Escape}')

  await user.click(within(getNav()).getByText('Today'))
  expect(getTaskNames()).toEqual([])
  expect(screen.queryByRole('button', { name: 'List actions' })).toBeNull()
})

test('an empty list offers no sorting', async () => {
  const user = await setup()
  await user.click(within(getNav()).getByText('Home'))
  await user.click(getListActions())
  expect(screen.getByRole('menuitem', { name: 'Rename list' })).toBeInTheDocument()
  expect(screen.queryByRole('menuitem', { name: 'Sort' })).toBeNull()
})

const getAllCount = () => Number(within(getNav()).getByText('All').nextElementSibling?.textContent ?? 0)

test('sidebar counts only open tasks', async () => {
  const user = await setup()
  const before = getAllCount()
  await toggleDone(user, 'Milk')
  expect(getAllCount()).toBe(before - 1)

  await rightClick(user, getRow('Eggs'))
  await clickSubmenuItem(user, 'Set stage', 'Cancelled')
  expect(getAllCount()).toBe(before - 2)
})

const dragRow = async (from: HTMLElement, to: HTMLElement) => {
  const rows = getRowsIn(getMain())
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return DOMRect.fromRect({ x: 0, y: rows.indexOf(this) * 40, width: 100, height: 40 })
  })

  const getY = (element: HTMLElement) => rows.indexOf(element) * 40 + 20
  fireEvent.mouseDown(from, { button: 0, clientX: 50, clientY: getY(from) })
  fireEvent.mouseMove(document, { clientX: 50, clientY: getY(from) + 10 })
  await flush()
  fireEvent.mouseMove(document, { clientX: 50, clientY: getY(to) + 10 })
  await flush()
  fireEvent.mouseUp(document, { clientX: 50, clientY: getY(to) + 10 })
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
  vi.restoreAllMocks()
}

test('dragging a task does not reorder while sorted, and does once the sort is cleared', async () => {
  const user = await setup()
  await sortBy(user, 'Priority')
  const sorted = getTaskNames()
  await dragRow(getRow(sorted[0] ?? ''), getRow(sorted[1] ?? ''))
  expect(getTaskNames()).toEqual(sorted)

  await sortBy(user, 'Priority')
  const before = getTaskNames()
  await dragRow(getRow(before[0] ?? ''), getRow(before[1] ?? ''))
  expect(getTaskNames()).toEqual([before[1], before[0]])
})

test('dragging one of several selected tasks reorders them together', async () => {
  backend.store.tasks.push(
    makeSeedTask('g3', 'Bread', 'groceries'),
    makeSeedTask('g4', 'Butter', 'groceries'),
    makeSeedTask('g5', 'Jam', 'groceries'),
  )
  const user = await setup()
  const before = getTaskNames()
  await user.keyboard('{Control>}')
  await user.click(getRow(before[2] ?? ''))
  await user.click(getRow(before[4] ?? ''))
  await user.keyboard('{/Control}')
  await dragRow(getRow(before[4] ?? ''), getRow(before[0] ?? ''))
  expect(getTaskNames()).toEqual([before[0], before[2], before[4], before[1], before[3]])
})

describe('drag reorder', () => {
  test('dragging tasks, lists and steps saves the order and a reload shows it', async () => {
    const user = await setup()
    await dragDrop(RowKind.Task, 'g1', 'g2', false)
    expect(getTaskNames()).toEqual(['Milk', 'Eggs'])
    expect(getOrder('tasks', 'g1')).toBe(1)

    await dragDrop(RowKind.List, 'groceries', 'home')
    expect(getListNames()).toEqual(['Work', 'Home', 'Groceries'])
    expect(['work', 'home', 'groceries'].map((id) => getOrder('lists', id))).toEqual([0, 1, 2])

    await addMilkSteps(user)
    const oat = backend.store.steps.find((step) => step.title === 'Oat')?.id ?? ''
    await dragDrop(RowKind.Step, oat, 'g1a', false)
    expect(getStepNames()).toEqual(['Oat', '2% lactose free', 'Skim'])

    cleanup()
    const again = await setup()
    expect(getListNames()).toEqual(['Work', 'Home', 'Groceries'])

    await again.click(within(getNav()).getByText('Groceries'))
    expect(getTaskNames()).toEqual(['Milk', 'Eggs'])

    await again.click(getRow('Milk'))
    expect(getStepNames()).toEqual(['Oat', '2% lactose free', 'Skim'])
  })

  test('new lists, tasks and steps get one above the highest order', async () => {
    backend.store.tasks = backend.store.tasks.map((task) => (task.id === 'g1' ? { ...task, order: 5 } : task))
    const user = await setup()
    await user.type(screen.getByPlaceholderText('Add a task'), 'Bread{Enter}')
    await addList(user, 'Fun')
    await flush()
    await user.click(within(getNav()).getByText('Groceries'))
    await user.click(getRow('Milk'))
    await addStep(user, 'Skim')
    await flush()
    const getCreatedOrder = (kind: 'lists' | 'tasks' | 'steps') => backend.store[kind].at(-1)?.order
    expect([getCreatedOrder('tasks'), getCreatedOrder('lists'), getCreatedOrder('steps')]).toEqual([6, 1, 1])
  })

  test('a task dropped on another list lands at its bottom', async () => {
    const user = await setup()
    await dragDrop(RowKind.Task, 'g1', 'work')
    expect(getOrder('tasks', 'g1')).toBe(-1)
    await user.click(within(getNav()).getByText('Work'))
    expect(getTaskNames()).toEqual(['Review PR', 'Update docs', 'Reply to emails', 'Milk'])
  })

  test('a failed reorder keeps the order and shows the banner', async () => {
    await setup()
    const handle = backend.handle
    backend.handle = (method, url, body) =>
      method === 'PATCH' ? { status: 409, body: { error: 'Concurrent update' } } : handle(method, url, body)
    await dragDrop(RowKind.Task, 'g1', 'g2', false)
    expect(screen.getByRole('alert')).toHaveTextContent('Concurrent update')
    expect(getTaskNames()).toEqual(['Eggs', 'Milk'])
    expect(getOrder('tasks', 'g1')).toBe(0)
  })
})
