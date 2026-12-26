import { expect, test, type Page } from '@playwright/test'
import { getToday, getTomorrow } from '../../src/dates'
import { createSeed, makeSeedTask } from '../fakeBackend'
import {
  openSortMenu,
  pickSort,
  getBox,
  longPress,
  captureErrors,
  mockApi,
  getNavRow,
  pick,
  getStageButton,
} from './helpers'

test('create, edit, set stage/due/Today and delete against the API', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  const nav = page.locator('nav')
  const main = page.locator('main')
  const aside = page.locator('aside')

  await page.getByPlaceholder('Add a list').fill('📚 Reading')
  await page.getByPlaceholder('Add a list').press('Enter')
  await expect(main.getByRole('heading', { name: '📚 Reading' })).toBeVisible()

  await main.getByRole('heading', { name: '📚 Reading' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('📚 Books')
  await page.keyboard.press('Enter')
  await expect(main.getByRole('heading', { name: '📚 Books' })).toBeVisible()
  await expect(nav.getByText('📚', { exact: true })).toBeVisible()
  await expect(nav.getByText('Books', { exact: true })).toBeVisible()

  await page.getByPlaceholder('Add a task').fill('Dune')
  await page.getByPlaceholder('Add a task').press('Enter')
  const task = main.locator('[data-kind="task"]', { hasText: 'Dune' })
  await task.click()

  await aside.getByRole('heading', { name: 'Dune' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Dune Messiah')
  await page.keyboard.press('Enter')
  await expect(task).toContainText('Dune Messiah')

  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.postData() ?? ''))
  await aside.getByRole('heading', { name: 'Dune Messiah' }).click()
  await page.keyboard.type('Nope')
  await page.keyboard.press('Escape')
  await expect(aside.getByRole('heading', { name: 'Dune Messiah' })).toBeVisible()
  await expect(task).toContainText('Dune Messiah')
  expect(patches.filter((patch) => patch.includes('Nope'))).toEqual([])

  await page.getByPlaceholder('Add a step').fill('Chapter 1')
  await page.getByPlaceholder('Add a step').press('Enter')
  await page.keyboard.type('Chapter 2')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Chapter 3')
  await page.keyboard.press('Enter')
  const steps = aside.locator('[data-kind="step"]')
  await expect(steps.locator('[data-title]')).toHaveText(['Chapter 1', 'Chapter 2', 'Chapter 3'])

  await steps.getByText('Chapter 2').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Chapter Two')
  await page.keyboard.press('Enter')
  await steps.filter({ hasText: 'Chapter 3' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete step', exact: true }).click()
  await expect(steps.locator('[data-title]')).toHaveText(['Chapter 1', 'Chapter Two'])

  const chapterOne = aside.locator('[data-kind="step"]', { hasText: 'Chapter 1' })
  await chapterOne.getByRole('button', { name: 'Mark done' }).click()
  await expect(chapterOne.getByRole('button', { name: 'Mark open' })).toHaveAttribute('title', 'Done')
  await expect(task).toContainText('1/2')

  await pick(page, getStageButton(aside), 'In progress')
  await aside.getByRole('button', { name: 'Due date' }).click()
  await page.getByLabel('Pick a date').fill('2030-01-02')
  await page.getByLabel('Pick a date').press('Enter')
  await expect(getNavRow(page, 'Today')).toHaveText(/Today$/)

  await aside.getByRole('button', { name: 'Add to Today' }).click()
  await expect(getNavRow(page, 'Today')).toHaveText(/Today1$/)

  await pick(page, aside.getByRole('button', { name: 'Priority' }), 'High', 'menuitemcheckbox')
  await expect(task.getByTitle('In Today')).toBeVisible()
  await expect(task).toContainText('Wed Jan 2')
  await expect(task.getByTitle('High priority')).toBeVisible()
  await expect(task.getByRole('button', { name: 'Mark done' })).toHaveAttribute('title', 'In progress')
  await page.screenshot({ path: 'test-results/crud-panel.png' })

  await getNavRow(page, 'Today').click()
  await expect(main.locator('[data-kind="task"]', { hasText: 'Dune Messiah' })).toBeVisible()
  await page.screenshot({ path: 'test-results/crud.png' })

  expect(backend.store.tasks.find((storedTask) => storedTask.title === 'Dune Messiah')).toMatchObject({
    stage: 'inProgress',
    due: '2030-01-02',
    isAddedToToday: true,
    priority: 'high',
  })
  expect(backend.store.steps.find((step) => step.title === 'Chapter 1')).toMatchObject({ stage: 'done' })
  expect(backend.store.steps.map((step) => step.title)).toEqual(['2% lactose free', 'Chapter 1', 'Chapter Two'])

  await nav.getByText('Books', { exact: true }).click()
  await task.click()
  await aside.getByRole('button', { name: /^Due date: / }).click()
  await page.getByRole('button', { name: 'Clear due date' }).click()
  await expect(task).not.toContainText('Wed Jan 2')
  await expect.poll(() => backend.store.tasks.find((storedTask) => storedTask.title === 'Dune Messiah')?.due).toBeNull()

  await aside.getByRole('button', { name: 'Remove from Today' }).click()
  await expect(getNavRow(page, 'Today')).toHaveText(/Today$/)
  await expect(task.getByTitle('In Today')).toHaveCount(0)

  await page.keyboard.press('Escape')
  await expect(aside).toHaveCount(0)

  await nav.getByText('Books', { exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete list', exact: true }).click()
  await expect(nav.getByText('Books', { exact: true })).toHaveCount(0)
  await expect(main.getByRole('heading', { name: 'Home' })).toBeVisible()

  await getNavRow(page, 'All').click()
  await expect(main.getByText('Dune Messiah')).toHaveCount(0)
  expect(backend.store.tasks.some((storedTask) => storedTask.title === 'Dune Messiah')).toBe(false)
  expect(errors).toEqual([])
})

test('add in All and Today, row stage, single delete, sort', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  const main = page.locator('main')
  const rows = main.locator('[data-kind="task"]')
  await expect(getNavRow(page, 'All')).toHaveText(/All5$/)
  await expect(getNavRow(page, 'Groceries')).toHaveText(/Groceries2$/)
  await expect(getNavRow(page, 'Home')).toHaveText(/Home$/)

  await getNavRow(page, 'All').click()
  await page.getByPlaceholder('Add a task').fill('Call mom')
  await page.getByPlaceholder('Add a task').press('Enter')
  await expect(rows.first()).toContainText('Call mom')
  await expect(getNavRow(page, 'All')).toHaveText(/All6$/)
  expect(backend.store.tasks.find((task) => task.title === 'Call mom')).toMatchObject({
    listId: null,
    isAddedToToday: false,
  })
  for (const list of ['Groceries', 'Work', 'Home']) {
    await getNavRow(page, list).click()
    await expect(main.getByRole('heading', { name: list })).toBeVisible()
    await expect(main.getByText('Call mom')).toHaveCount(0)
  }

  await getNavRow(page, 'Today').click()
  await page.getByPlaceholder('Add a task').fill('Water plants')
  await page.getByPlaceholder('Add a task').press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Water plants')
  await expect(getNavRow(page, 'Today')).toHaveText(/Today1$/)
  await expect(getNavRow(page, 'All')).toHaveText(/All7$/)

  await getNavRow(page, 'All').click()
  const water = rows.filter({ hasText: 'Water plants' })
  await expect(water).toBeVisible()

  await water.getByRole('button', { name: 'Mark done' }).click()
  await expect(water.getByRole('button', { name: 'Mark open' })).toHaveAttribute('title', 'Done')
  await expect.poll(() => backend.store.tasks.find((task) => task.title === 'Water plants')?.stage).toBe('done')

  const call = rows.filter({ hasText: 'Call mom' })
  await call.click()
  await expect(page.locator('aside')).toBeVisible()

  await call.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete task', exact: true }).click()
  await expect(call).toHaveCount(0)
  await expect(page.locator('aside')).toHaveCount(0)
  await expect(getNavRow(page, 'All')).toHaveText(/All5$/)
  expect(backend.store.tasks.some((task) => task.title === 'Call mom')).toBe(false)

  await rows.filter({ hasText: 'Review PR' }).click()
  await page.locator('aside').getByRole('button', { name: 'Delete task' }).click()
  await expect(rows.filter({ hasText: 'Review PR' })).toHaveCount(0)
  await expect(page.locator('aside')).toHaveCount(0)
  expect(backend.store.tasks.some((task) => task.title === 'Review PR')).toBe(false)

  await expect(rows.first()).toContainText('Water plants')
  await pickSort(page, 'Stage')
  await expect(rows.last()).toContainText('Water plants')
  await expect(rows.first()).toContainText('Update docs')

  await page.screenshot({ path: 'test-results/add-sort.png' })
  await pickSort(page, 'Priority')
  await openSortMenu(page)
  await expect(page.getByRole('menuitem', { name: 'Sort' })).toContainText('Priority')
  await expect(page.getByRole('menuitemcheckbox', { name: 'Priority', exact: true })).toBeChecked()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Stage', exact: true })).not.toBeChecked()
  await page.keyboard.press('Escape')

  await pickSort(page, 'Priority')
  await expect(rows.first()).toContainText('Water plants')
  expect(errors).toEqual([])
})

test('bulk range select, menu actions and delete each send one request', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  data.tasks.splice(2, 0, makeSeedTask('g3', 'Bread', 'groceries'))
  const backend = await mockApi(page, data)
  const writes: string[] = []
  page.on(
    'request',
    (request) =>
      ['PATCH', 'DELETE'].includes(request.method()) &&
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`),
  )
  await page.goto('./')

  const main = page.locator('main')
  const milk = main.locator('[data-kind="task"]', { hasText: 'Milk' })
  const eggs = main.locator('[data-kind="task"]', { hasText: 'Eggs' })
  const bread = main.locator('[data-kind="task"]', { hasText: 'Bread' })
  const getGroceryTasks = () => backend.store.tasks.filter((task) => task.listId === 'groceries')
  await milk.click()
  await expect(page.locator('aside')).toBeVisible()

  await bread.click({ modifiers: ['Shift'] })
  await expect(main.getByText('3 selected')).toBeVisible()
  await expect(page.locator('aside')).toHaveCount(0)

  await eggs.click({ modifiers: ['ControlOrMeta'] })
  await expect(main.getByText('2 selected')).toBeVisible()
  await expect(page.locator('aside')).toHaveCount(0)

  await eggs.click({ modifiers: ['ControlOrMeta'] })
  await expect(main.getByText('3 selected')).toBeVisible()

  await eggs.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Set priority' }).hover()
  await page.getByRole('menuitemcheckbox', { name: 'High' }).click()
  await expect(main.getByTitle('High priority')).toHaveCount(3)
  expect(getGroceryTasks().map((task) => task.priority)).toEqual(['high', 'high', 'high'])

  await eggs.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Set stage' }).hover()
  await page.getByRole('menuitemradio', { name: 'In progress' }).click()
  for (const row of [milk, eggs, bread])
    await expect(row.getByRole('button', { name: 'Mark done' })).toHaveAttribute('title', 'In progress')
  expect(getGroceryTasks().map((task) => task.stage)).toEqual(['inProgress', 'inProgress', 'inProgress'])

  await eggs.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Set due date' }).hover()
  await page.getByRole('menuitemcheckbox', { name: 'Today', exact: true }).click()
  await expect(main.getByText('Today', { exact: true })).toHaveCount(3)
  expect(getGroceryTasks().map((task) => task.due)).toEqual([getToday(), getToday(), getToday()])

  await eggs.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Add to Today' }).click()
  await expect(main.getByTitle('In Today')).toHaveCount(3)
  await expect(getNavRow(page, 'Today')).toHaveText(/Today3$/)
  expect(getGroceryTasks().map((task) => task.isAddedToToday)).toEqual([true, true, true])
  await expect(main.getByText('3 selected')).toBeVisible()
  await page.screenshot({ path: 'test-results/bulk.png' })

  await eggs.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete tasks', exact: true }).click()
  await expect(main.locator('[data-kind="task"]')).toHaveCount(0)
  expect(backend.store.tasks.map((task) => task.id)).toEqual(['w1', 'w2', 'w3'])
  expect(backend.store.steps).toEqual([])
  expect(writes).toEqual(['PATCH /tasks', 'PATCH /tasks', 'PATCH /tasks', 'PATCH /tasks', 'DELETE /tasks'])
  expect(errors).toEqual([])
})

test('a failed due date save keeps the saved date', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  data.tasks = data.tasks.map((task) => (task.id === 'g1' ? { ...task, due: '2030-01-02' } : task))
  const backend = await mockApi(page, data)
  await page.goto('./')
  await page.locator('main').getByText('Milk', { exact: true }).click()
  const dueButton = page.locator('aside').getByRole('button', { name: /^Due date/ })

  const handle = backend.handle
  backend.handle = (method, url, body) =>
    method === 'PATCH' ? { status: 409, body: { error: 'Boom' } } : handle(method, url, body)
  await dueButton.click()
  await page.getByLabel('Pick a date').fill('2031-05-06')
  await page.getByLabel('Pick a date').press('Enter')
  await expect(page.getByRole('alert')).toHaveText(/Boom/)
  await expect(dueButton).toHaveAccessibleName('Due date: Wed Jan 2 2030')

  await page.screenshot({ path: 'test-results/due-failed-save.png' })
  expect(backend.store.tasks.find((task) => task.id === 'g1')?.due).toBe('2030-01-02')

  await page.getByRole('button', { name: 'Dismiss error' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(errors.filter((error) => !error.startsWith('Failed to load resource'))).toEqual([])
})

const openDueDateTask = async (page: Page) => {
  const data = createSeed()
  data.tasks = data.tasks.map((task) => (task.id === 'g1' ? { ...task, due: '2030-01-02' } : task))
  const backend = await mockApi(page, data)
  await page.goto('./')

  return () => backend.store.tasks.find((task) => task.id === 'g1')?.due
}

test('the date field saves on Enter or click outside, and Escape cancels', async ({ page }) => {
  const errors = captureErrors(page)
  const getSavedDue = await openDueDateTask(page)
  await page.locator('main').getByText('Milk', { exact: true }).click()
  const dueButton = page.locator('aside').getByRole('button', { name: /^Due date/ })
  const dateInput = page.getByLabel('Pick a date')
  const menu = page.getByRole('menu')

  await dueButton.click()
  await dateInput.focus()
  await page.keyboard.press('ArrowUp')
  await expect(dateInput).toHaveValue('2030-02-02')
  await page.screenshot({ path: 'test-results/due-date-field.png' })
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  expect(getSavedDue()).toBe('2030-01-02')

  await dueButton.click()
  await dateInput.focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(menu).toBeVisible()
  await dateInput.fill('2030-01-09')
  expect(getSavedDue()).toBe('2030-01-02')
  await dateInput.press('Enter')
  await expect(menu).toHaveCount(0)
  await expect(dueButton).toHaveAccessibleName('Due date: Wed Jan 9 2030')
  expect(getSavedDue()).toBe('2030-01-09')

  await dueButton.click()
  await dateInput.fill('2030-01-16')
  await page.mouse.click(5, 5)
  await expect(menu).toHaveCount(0)
  await expect.poll(getSavedDue).toBe('2030-01-16')

  await dueButton.click()
  await dateInput.fill('2030-01-23')
  await page.getByRole('button', { name: 'Clear due date' }).click()
  await expect(menu).toHaveCount(0)
  await expect(dueButton).toHaveAccessibleName('Due date')
  expect(getSavedDue()).toBeNull()

  await dueButton.click()
  await dateInput.fill('2030-01-16')
  await dateInput.press('Enter')
  await dueButton.click()
  await dateInput.fill('')
  await page.mouse.click(5, 5)
  await expect(dueButton).toHaveAccessibleName('Due date')
  expect(getSavedDue()).toBeNull()
  expect(errors).toEqual([])
})

test('clicking a menu option discards the unsaved date', async ({ page }) => {
  const errors = captureErrors(page)
  const getSavedDue = await openDueDateTask(page)
  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.postData() ?? ''))
  const milk = page.locator('main').getByText('Milk', { exact: true })
  const dateInput = page.getByLabel('Pick a date')

  await milk.click()
  await page
    .locator('aside')
    .getByRole('button', { name: /^Due date/ })
    .click()
  await dateInput.focus()
  await page.keyboard.type('03152031')
  await expect(dateInput).toHaveValue('2031-03-15')
  await page.getByRole('menuitemcheckbox', { name: 'Tomorrow' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBe(getTomorrow())

  await milk.click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Set due date/ }).hover()
  await dateInput.focus()
  await page.keyboard.type('04162032')
  await expect(dateInput).toHaveValue('2032-04-16')
  await page.getByRole('menuitem', { name: 'Delete task', exact: true }).click()
  await expect(milk).toHaveCount(0)
  await expect.poll(getSavedDue).toBeUndefined()

  expect(patches.filter((patch) => patch.includes('2031-03-15') || patch.includes('2032-04-16'))).toEqual([])
  expect(errors).toEqual([])
})

test('a partially typed year is never saved', async ({ page }) => {
  const errors = captureErrors(page)
  const getSavedDue = await openDueDateTask(page)
  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.postData() ?? ''))
  await page.locator('main').getByText('Milk', { exact: true }).click()
  const dueButton = page.locator('aside').getByRole('button', { name: /^Due date/ })
  const dateInput = page.getByLabel('Pick a date')

  await dueButton.click()
  await dateInput.focus()
  await page.keyboard.type('010920')
  await expect(dateInput).toHaveValue('0020-01-09')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(dueButton).toHaveAccessibleName('Due date: Wed Jan 2 2030')

  await dueButton.click()
  await dateInput.focus()
  await page.keyboard.type('01092031')
  await page.keyboard.press('Enter')
  await expect.poll(getSavedDue).toBe('2031-01-09')

  expect(patches).toEqual([JSON.stringify([{ id: 'g1', due: '2031-01-09' }])])
  expect(errors).toEqual([])
})

test('the due submenu stays open while the date field has focus', async ({ page }) => {
  const errors = captureErrors(page)
  const getSavedDue = await openDueDateTask(page)
  const dateInput = page.getByLabel('Pick a date')

  await page.locator('main').getByText('Milk', { exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Set due date/ }).hover()
  await dateInput.click()
  await dateInput.fill('2030-01-09')

  await page.getByRole('menuitem', { name: /^Set repeat/ }).hover()
  await page.mouse.move(5, 5)
  await expect(dateInput).toBeVisible()
  expect(getSavedDue()).toBe('2030-01-02')

  await page.mouse.click(5, 5)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBe('2030-01-09')

  await page.locator('main').getByText('Milk', { exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /^Set due date/ }).hover()
  await dateInput.fill('2030-01-16')
  await page.getByRole('button', { name: 'Clear due date' }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBeNull()
  expect(errors).toEqual([])
})

test('the date field in the touch sheet saves on Back and on tapping outside', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })
  const page = await context.newPage()
  const errors = captureErrors(page)
  const getSavedDue = await openDueDateTask(page)
  const dateInput = page.getByLabel('Pick a date')
  const openDueSheet = async () => {
    await page.locator('main').getByText('Milk', { exact: true }).tap()
    await page
      .locator('aside')
      .getByRole('button', { name: /^Due date/ })
      .tap()
  }

  await openDueSheet()
  await dateInput.fill('2030-01-09')
  await page.touchscreen.tap(10, 10)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBe('2030-01-09')

  await page.locator('aside').getByRole('button', { name: 'Close panel' }).tap()
  await longPress(page, page.locator('main').getByText('Milk', { exact: true }))
  await page.getByRole('menuitem', { name: /^Set due date/ }).tap()
  await dateInput.fill('2030-01-16')
  await page.getByRole('button', { name: 'Back' }).tap()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBe('2030-01-16')

  await openDueSheet()
  await dateInput.tap()
  await dateInput.fill('2030-01-23')
  await page.getByRole('button', { name: 'Clear due date' }).tap()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(getSavedDue).toBeNull()
  expect(errors).toEqual([])
  await context.close()
})

test('Move to list from the context menu moves the task', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  await page.locator('main [data-kind="task"]', { hasText: 'Milk' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Move to list' }).hover()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Groceries' })).toBeChecked()
  await page.getByRole('menuitemcheckbox', { name: 'Home' }).click()

  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g1')?.listId).toBe('home')
  await expect(getNavRow(page, 'Home')).toHaveText(/Home1$/)
  expect(errors).toEqual([])
})

test('clicking a hovered submenu row keeps the submenu open', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  await openSortMenu(page)
  await page.getByRole('menuitem', { name: 'Sort' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Priority' }).click()
  await openSortMenu(page)
  await expect(page.getByRole('menuitemcheckbox', { name: 'Priority' })).toBeChecked()
  await page.keyboard.press('Escape')

  await page.locator('main [data-kind="task"]', { hasText: 'Milk' }).click({ button: 'right' })
  const priorityRow = page.getByRole('menuitem', { name: 'Set priority' })
  await priorityRow.hover()
  await priorityRow.click()
  await page.getByRole('menuitemcheckbox', { name: 'High' }).click()
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g1')?.priority).toBe('high')
  expect(errors).toEqual([])
})

test('the submenu stays open while the mouse crosses the gap to it', async ({ page }) => {
  const errors = captureErrors(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await mockApi(page)
  await page.goto('./')
  const row = page.locator('main [data-kind="task"]', { hasText: 'Milk' })
  for (const horizontalFraction of [0.1, 0.98]) {
    const bounds = await getBox(row)
    await row.click({ button: 'right', position: { x: bounds.width * horizontalFraction, y: bounds.height / 2 } })
    const stage = page.getByRole('menuitem', { name: 'Set stage' })
    await stage.hover()
    const from = await getBox(stage)
    const to = await getBox(page.getByRole('menu').nth(1))
    const pointerY = from.y + from.height / 2
    const isSubmenuRight = to.x > from.x
    await page.mouse.move(isSubmenuRight ? from.x + from.width - 2 : from.x + 2, pointerY)
    await page.mouse.move(isSubmenuRight ? to.x + 10 : to.x + to.width - 10, pointerY, { steps: 20 })
    await expect(page.getByRole('menuitemradio', { name: 'In progress' })).toBeVisible()
    await page.keyboard.press('Escape')
  }
  expect(errors).toEqual([])
})

for (const width of [1440, 2560])
  test(`the row actions menu right-aligns inside the row at ${width}px`, async ({ page }) => {
    const errors = captureErrors(page)
    await page.setViewportSize({ width, height: 900 })
    await mockApi(page)
    await page.goto('./')
    const row = page.locator('main [data-kind="task"]').first()
    await row.hover()
    const trigger = row.getByLabel('Task actions')
    await trigger.click()
    const menu = (await page.getByRole('menu').boundingBox()) ?? { x: 0, width: 0 }
    const button = (await trigger.boundingBox()) ?? { x: 0, width: 0 }
    expect(Math.round(menu.x + menu.width)).toBe(Math.round(button.x + button.width))
    expect(errors).toEqual([])
  })

const createMilkStepsSeed = () => {
  const data = createSeed()
  data.steps.push(
    { id: 'g1b', taskId: 'g1', title: 'Skim', stage: 'open', order: 0 },
    { id: 'g1c', taskId: 'g1', title: 'Oat', stage: 'open', order: 0 },
  )
  return data
}

test('steps multi-select and the step menu sets stages and deletes them in one request each', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page, createMilkStepsSeed())
  const writes: string[] = []
  page.on(
    'request',
    (request) =>
      ['PATCH', 'DELETE'].includes(request.method()) &&
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`),
  )

  await page.goto('./')
  await page.locator('main [data-kind="task"]', { hasText: 'Milk' }).click()

  const steps = page.locator('aside [data-kind="step"]')
  const getStep = (name: string) => steps.filter({ hasText: name })
  const getSelectedFlags = () =>
    steps.evaluateAll((rows: HTMLElement[]) => rows.map((row) => row.dataset.selected === 'true'))
  const getStages = () => backend.store.steps.map((step) => step.stage)
  await getStep('Skim').click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(getSelectedFlags).toEqual([false, true, false])

  await getStep('2% lactose free').click({ modifiers: ['Shift'] })
  await expect.poll(getSelectedFlags).toEqual([true, true, false])

  await getStep('Oat').click({ modifiers: ['ControlOrMeta'] })
  await expect.poll(getSelectedFlags).toEqual([true, true, true])

  await getStep('Oat').click({ button: 'right' })
  await expect(page.getByText('3 steps')).toHaveCount(1)

  await page.getByRole('menuitem', { name: 'Set stage' }).hover()
  await page.getByRole('menuitemradio', { name: 'Done' }).click()
  await expect(steps.getByRole('button', { name: 'Mark open' })).toHaveCount(3)
  expect(getStages()).toEqual(['done', 'done', 'done'])

  await getStep('Skim').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Set stage' }).hover()
  await page.getByRole('menuitemradio', { name: 'Cancelled' }).click()
  await expect(steps.getByTitle('Cancelled')).toHaveCount(3)
  expect(getStages()).toEqual(['cancelled', 'cancelled', 'cancelled'])

  await getStep('Skim').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete steps', exact: true }).click()
  await expect(steps).toHaveCount(0)
  expect(backend.store.steps).toEqual([])
  expect(writes).toEqual(['PATCH /steps', 'PATCH /steps', 'DELETE /steps'])
  expect(errors).toEqual([])
})
