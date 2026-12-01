import { expect, test, type Locator, type Page } from '@playwright/test'
import { createSeed, makeSeedTask } from '../fakeBackend'
import {
  getBox,
  captureErrors,
  drag,
  glide,
  grab,
  getDropLineSide,
  getDropLineSides,
  mockApi,
  getNavRow,
  sweep,
  waitForDropAnimation,
} from './helpers'

test('dragging a task onto the last sidebar list moves it, and onto Today adds it', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')
  const main = page.locator('main')
  const nav = page.locator('nav')

  await drag(page, main.getByText('Milk', { exact: true }), nav.getByText('Home'))
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g1')?.listId).toBe('home')
  await expect(main.getByText('Milk', { exact: true })).toHaveCount(0)
  await expect(getNavRow(page, 'Home')).toHaveText('Home1')

  await waitForDropAnimation(page)
  await drag(page, main.getByText('Eggs', { exact: true }), nav.getByText('Today', { exact: true }))
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.isAddedToToday).toBe(true)
  await expect(main.locator('[data-kind="task"]', { hasText: 'Eggs' }).getByTitle('In Today')).toBeVisible()

  await waitForDropAnimation(page)
  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.url()))
  await drag(page, main.getByText('Eggs', { exact: true }), nav.getByText('Today', { exact: true }))
  await waitForDropAnimation(page)
  expect(patches).toEqual([])

  await page.screenshot({ path: 'test-results/drag-task.png' })
  expect(errors).toEqual([])
})

test('dragging a task into a full list shows the limit error and keeps it in place', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  const handle = backend.handle
  backend.handle = (method, url, body) =>
    method === 'PATCH' ? { status: 409, body: { error: 'List is full' } } : handle(method, url, body)
  await page.goto('./')

  await drag(page, page.locator('main').getByText('Milk', { exact: true }), page.locator('nav').getByText('Work'))

  await expect(page.getByRole('alert')).toContainText('List is full')
  expect(backend.store.tasks.find((task) => task.id === 'g1')?.listId).toBe('groceries')
  await expect(page.locator('main [data-kind="task"]', { hasText: 'Milk' })).toBeVisible()

  await waitForDropAnimation(page)
  await page.screenshot({ path: 'test-results/limit-banner.png' })
  expect(errors.filter((error) => !error.startsWith('Failed to load resource'))).toEqual([])
})

const createRichSeed = () => {
  const data = createSeed()
  data.tasks.unshift(
    makeSeedTask('long', 'A very long task title that wraps onto several lines '.repeat(4), 'groceries'),
  )
  data.steps.push(
    {
      id: 's2',
      taskId: 'g1',
      title: 'A long step title that wraps across the narrow detail pane '.repeat(2),
      stage: 'open',
      order: 0,
    },
    { id: 's3', taskId: 'g1', title: 'Short', stage: 'open', order: 0 },
  )
  return data
}

const getDragOverlay = (page: Page) => page.locator('[data-overlay]')

const getTitles = async (rows: Locator) =>
  (await rows.locator('span.break-words').allInnerTexts()).map((title) => title.trim())

const getBoxes = (rows: Locator) =>
  rows.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect()
      return { x: left, y: top, width, height }
    }),
  )

const dragAndCheck = async (page: Page, rows: Locator, row: Locator, to: Locator, side: 'above' | 'below' | null) => {
  const before = await getBox(row)
  const text = (await row.textContent()) ?? ''
  const targetText = await to.textContent()
  const start = await grab(page, row)
  await page.mouse.move(start.x, start.y + 10)
  await expect(row).toBeHidden()

  const settled = await getBoxes(rows)
  await glide(page, start, to, side === 'below' ? 0.75 : 0.25)
  await expect(getDragOverlay(page)).toHaveCount(1)

  const overlay = await getBox(getDragOverlay(page))
  expect(overlay.width).toBeCloseTo(before.width, 0)
  expect(overlay.height).toBeCloseTo(before.height, 0)
  await expect(getDragOverlay(page)).toHaveText(text)
  await expect(row).toBeHidden()
  expect(await getBoxes(rows)).toEqual(settled)

  const sides = await getDropLineSides(rows)
  expect(sides.filter(Boolean)).toEqual(side ? [side] : [])
  if (side) expect(await getDropLineSide(to)).toBe(side)
  await page.mouse.up()
  await waitForDropAnimation(page)
  await expect(getDragOverlay(page)).toHaveCount(0)

  if (!side) return
  const texts = await rows.allTextContents()
  expect(texts.indexOf(text)).toBe(texts.indexOf(targetText ?? '') + (side === 'below' ? 1 : -1))
}

test('dragging hides the row and shows a drop line where it lands', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page, createRichSeed())
  await page.goto('./')
  await page.evaluate(() => document.fonts.ready)
  const tasks = page.locator('main [data-kind="task"]')
  const lists = page.locator('nav [data-kind="list"]')
  const steps = page.locator('aside [data-kind="step"]')

  await dragAndCheck(page, tasks, tasks.filter({ hasText: 'very long' }), tasks.first(), 'above')
  await dragAndCheck(page, tasks, tasks.filter({ hasText: 'Eggs' }), tasks.last(), 'below')
  await dragAndCheck(page, lists, lists.first(), lists.last(), 'below')

  await tasks.filter({ hasText: 'Milk' }).click()
  await page
    .locator('aside')
    .evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)))
  await dragAndCheck(page, steps, steps.filter({ hasText: 'long step' }), steps.last(), 'below')

  await dragAndCheck(page, tasks, tasks.filter({ hasText: 'Eggs' }), page.locator('nav').getByText('Work'), null)
  await expect(tasks.filter({ hasText: 'Eggs' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('dropping a task back in its gap keeps the order and the hovered half picks the side', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 3; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(5)

  const before = await rows.allTextContents()
  const start = await grab(page, rows.nth(2))
  await page.mouse.move(start.x, start.y + 10)
  const hover = async (index: number, at: number, side: 'above' | 'below') => {
    await glide(page, start, rows.nth(index), at)
    await expect
      .poll(() => getDropLineSides(rows))
      .toEqual(before.map((_, rowIndex) => (rowIndex === index ? side : null)))
  }

  await hover(4, 0.25, 'above')
  await hover(4, 0.75, 'below')
  await hover(1, 0.75, 'below')
  await hover(3, 0.25, 'above')
  await page.mouse.up()
  await waitForDropAnimation(page)
  expect(await rows.allTextContents()).toEqual(before)
  expect(errors).toEqual([])
})

test('a slow drag keeps the drop line at the gap under the pointer', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 5; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(7)

  const start = await grab(page, rows.nth(2))
  await page.mouse.move(start.x, start.y - 6)
  await sweep(rows, start, (to) => page.mouse.move(to.x, to.y))
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('new tasks show first and a dragged order sticks', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk'])

  await page.getByPlaceholder('Add a task').fill('Bread')
  await page.getByPlaceholder('Add a task').press('Enter')
  await expect.poll(() => getTitles(rows)).toEqual(['Bread', 'Eggs', 'Milk'])

  const start = await grab(page, rows.filter({ hasText: 'Bread' }))
  await page.mouse.move(start.x, start.y + 10)
  await glide(page, start, rows.last(), 0.75)
  await page.mouse.up()
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk', 'Bread'])
  await waitForDropAnimation(page)

  await rows.filter({ hasText: 'Eggs' }).getByRole('button', { name: 'Mark done' }).click()
  await rows.filter({ hasText: 'Eggs' }).getByRole('button', { name: 'Mark open' }).click()
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk', 'Bread'])

  await getNavRow(page, 'Work').click()
  await getNavRow(page, 'Groceries').click()
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk', 'Bread'])

  await getNavRow(page, 'All').click()
  const all = await getTitles(rows)
  expect(all.filter((text) => ['Eggs', 'Milk', 'Bread'].includes(text))).toEqual(['Eggs', 'Milk', 'Bread'])

  await page.reload()
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk', 'Bread'])
  expect(errors).toEqual([])
})

const dropOn = async (page: Page, row: Locator, to: Locator, at: number) => {
  const start = await grab(page, row)
  await page.mouse.move(start.x, start.y + 10)
  await glide(page, start, to, at)
  await page.mouse.up()
  await waitForDropAnimation(page)
}

const getTexts = async (rows: Locator) => (await rows.allInnerTexts()).map((text) => text.trim())

test('a dragged list order survives a reload', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const lists = page.locator('nav [data-kind="list"]')
  const getNames = () => lists.allTextContents()
  await expect.poll(getNames).toEqual(['Groceries2', 'Work3', 'Home'])

  await dropOn(page, lists.first(), lists.last(), 0.75)
  await expect.poll(getNames).toEqual(['Work3', 'Home', 'Groceries2'])

  await page.reload()
  await expect.poll(getNames).toEqual(['Work3', 'Home', 'Groceries2'])
  await expect(page.locator('main').getByRole('heading', { name: 'Work' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a dragged step order survives a reload', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const milk = page.locator('main [data-kind="task"]', { hasText: 'Milk' })
  const steps = page.locator('aside [data-kind="step"]')
  await milk.click()
  const input = page.getByPlaceholder('Add a step')
  for (const name of ['aaa', 'bbb']) {
    await input.fill(name)
    await input.press('Enter')
  }
  await expect.poll(() => getTexts(steps)).toEqual(['2% lactose free', 'aaa', 'bbb'])

  await dropOn(page, steps.last(), steps.first(), 0.25)
  await expect.poll(() => getTexts(steps)).toEqual(['bbb', '2% lactose free', 'aaa'])

  await page.reload()
  await milk.click()
  await expect.poll(() => getTexts(steps)).toEqual(['bbb', '2% lactose free', 'aaa'])
  expect(errors).toEqual([])
})

test('a task dragged to another list shows at its bottom', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')

  await drag(page, rows.filter({ hasText: 'Milk' }), page.locator('nav').getByText('Work'))
  await expect(rows.filter({ hasText: 'Milk' })).toHaveCount(0)

  await waitForDropAnimation(page)
  await getNavRow(page, 'Work').click()
  await expect.poll(() => getTitles(rows)).toEqual(['Review PR', 'Update docs', 'Reply to emails', 'Milk'])

  await page.reload()
  await getNavRow(page, 'Work').click()
  await expect.poll(() => getTitles(rows)).toEqual(['Review PR', 'Update docs', 'Reply to emails', 'Milk'])

  await page.screenshot({ path: 'test-results/drag-to-list-bottom.png' })
  expect(errors).toEqual([])
})

const dragFirstToLast = async (page: Page, rows: Locator) => {
  const start = await grab(page, rows.first())
  await page.mouse.move(start.x, start.y + 10)
  await glide(page, start, rows.last(), 0.75)
  const lines = (await getDropLineSides(rows)).filter(Boolean)
  await page.mouse.up()
  return lines
}

test('dragging a task does not reorder while sorted but still moves it to a list', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page, createRichSeed())
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await page.getByRole('button', { name: 'Sort' }).click()
  await page.getByRole('menuitem', { name: 'Priority' }).click()
  const sorted = await getTitles(rows)

  expect(await dragFirstToLast(page, rows)).toEqual([])
  await waitForDropAnimation(page)
  await expect.poll(() => getTitles(rows)).toEqual(sorted)
  await expect(page.getByRole('button', { name: /^Clear sort/ })).toBeVisible()

  await drag(page, rows.filter({ hasText: 'Eggs' }), page.locator('nav').getByText('Work'))
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.listId).toBe('work')
  await waitForDropAnimation(page)

  await page.getByRole('button', { name: /^Clear sort/ }).click()
  const before = await getTitles(rows)
  expect(await dragFirstToLast(page, rows)).toEqual(['below'])
  await expect.poll(() => getTitles(rows)).toEqual([...before.slice(1), before[0]])
  expect(errors).toEqual([])
})

test('dragging a selected task moves every selected task', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  data.tasks.push(makeSeedTask('g3', 'Bread', 'groceries'), makeSeedTask('g4', 'Butter', 'groceries'))
  const backend = await mockApi(page, data)
  await page.goto('./')
  const main = page.locator('main')
  const nav = page.locator('nav')
  const getRow = (title: string) => main.locator('[data-kind="task"]', { hasText: title })
  const getListId = (id: string) => backend.store.tasks.find((task) => task.id === id)?.listId
  const selectBoth = async (firstTitle: string, secondTitle: string) => {
    await getRow(firstTitle).click({ modifiers: ['ControlOrMeta'] })
    await getRow(secondTitle).click({ modifiers: ['ControlOrMeta'] })
  }

  await selectBoth('Milk', 'Eggs')
  await expect(main.getByText('2 selected')).toBeVisible()

  const start = await grab(page, getRow('Milk'))
  await page.mouse.move(start.x, start.y + 10)
  await expect(getRow('Milk')).toBeHidden()
  await expect(getRow('Eggs')).toBeHidden()

  await page.mouse.move(start.x, start.y + 80)
  await expect(getDragOverlay(page)).toHaveCount(1)

  await page.screenshot({ path: 'test-results/drag-multi-overlay.png' })
  await glide(page, start, nav.getByText('Home'))
  await page.mouse.up()
  await expect.poll(() => [getListId('g1'), getListId('g2')]).toEqual(['home', 'home'])
  await expect(getRow('Milk')).toHaveCount(0)
  await expect(getRow('Eggs')).toHaveCount(0)
  await waitForDropAnimation(page)

  await selectBoth('Bread', 'Butter')
  await drag(page, getRow('Bread'), nav.getByText('Today', { exact: true }))
  await expect
    .poll(() => ['g3', 'g4'].map((id) => backend.store.tasks.find((task) => task.id === id)?.isAddedToToday))
    .toEqual([true, true])
  await expect(getRow('Bread').getByTitle('In Today')).toBeVisible()
  await expect(getRow('Butter').getByTitle('In Today')).toBeVisible()
  await expect(main.getByText(/selected/)).toHaveCount(0)
  await waitForDropAnimation(page)

  await selectBoth('Bread', 'Butter')
  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.url()))
  const again = await grab(page, getRow('Bread'))
  await page.mouse.move(again.x, again.y + 10)
  await expect(getRow('Bread')).toBeHidden()
  await expect(getRow('Butter')).toBeHidden()

  await glide(page, again, nav.getByText('Today', { exact: true }))
  await page.mouse.up()
  await waitForDropAnimation(page)
  await expect(getRow('Bread')).toBeVisible()
  await expect(getRow('Butter')).toBeVisible()
  expect(patches).toEqual([])

  await selectBoth('Bread', 'Butter')
  const cancelled = await grab(page, getRow('Bread'))
  await page.mouse.move(cancelled.x, cancelled.y + 10)
  await expect(getRow('Butter')).toBeHidden()

  await page.keyboard.press('Escape')
  await page.mouse.up()
  await waitForDropAnimation(page)
  await expect(getRow('Bread')).toBeVisible()
  await expect(getRow('Butter')).toBeVisible()

  await page.keyboard.press('Escape')
  await getRow('Bread').click()
  await drag(page, getRow('Butter'), nav.getByText('Work'))
  await expect.poll(() => getListId('g4')).toBe('work')
  expect(getListId('g3')).toBe('groceries')
  await expect(getRow('Bread')).toBeVisible()
  expect(errors).toEqual([])
})

test('dragging selected tasks within the list moves them together and the order sticks', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  data.tasks.push(
    makeSeedTask('g3', 'Bread', 'groceries'),
    makeSeedTask('g4', 'Butter', 'groceries'),
    makeSeedTask('g5', 'Jam', 'groceries'),
  )

  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  const getRow = (title: string) => rows.filter({ hasText: title })
  await expect.poll(() => getTitles(rows)).toEqual(['Jam', 'Butter', 'Bread', 'Eggs', 'Milk'])

  await getRow('Butter').click({ modifiers: ['ControlOrMeta'] })
  await getRow('Eggs').click({ modifiers: ['ControlOrMeta'] })
  const start = await grab(page, getRow('Eggs'))
  await page.mouse.move(start.x, start.y - 10)
  await expect(getRow('Butter')).toBeHidden()

  await glide(page, start, rows.first(), 0.25)
  expect((await getDropLineSides(rows)).filter(Boolean)).toEqual(['above'])

  await page.mouse.up()
  await expect.poll(() => getTitles(rows)).toEqual(['Butter', 'Eggs', 'Jam', 'Bread', 'Milk'])
  await waitForDropAnimation(page)

  await getNavRow(page, 'Work').click()
  await getNavRow(page, 'Groceries').click()
  await expect.poll(() => getTitles(rows)).toEqual(['Butter', 'Eggs', 'Jam', 'Bread', 'Milk'])
  expect(errors).toEqual([])
})

test('dragging a task in a smart list does not reorder but still moves it to a list', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (const task of data.tasks) task.isAddedToToday = true
  const backend = await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  const patches: string[] = []
  page.on('request', (request) => request.method() === 'PATCH' && patches.push(request.url()))

  for (const smartList of ['All', 'Today']) {
    await getNavRow(page, smartList).click()
    await expect(page.locator('main').getByRole('heading', { name: smartList })).toBeVisible()
    await expect(rows).toHaveCount(5)

    const before = await getTitles(rows)
    expect(await dragFirstToLast(page, rows)).toEqual([])

    await waitForDropAnimation(page)
    await expect.poll(() => getTitles(rows)).toEqual(before)
  }
  expect(patches).toEqual([])

  await drag(page, rows.filter({ hasText: 'Milk' }), page.locator('nav').getByText('Home'))
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g1')?.listId).toBe('home')
  expect(errors).toEqual([])
})
