import { expect, test, type Locator, type Page } from '@playwright/test'
import { createSeed, makeSeedTask } from '../fakeBackend'
import { getTomorrow } from '../../src/dates'
import {
  openSortMenu,
  pickSort,
  captureErrors,
  getCenter,
  startTouch,
  getDropLineSide,
  getDropLineSides,
  longPress,
  mockApi,
  sweep,
  touchDrag,
  waitForDropAnimation,
  getNavRow,
} from './helpers'

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

test('adding a task while scrolled down brings the new task into view', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 20; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(22)

  await page.locator('main').evaluate((element) => (element.scrollTop = element.scrollHeight))
  await expect(rows.first()).not.toBeInViewport()

  await page.getByPlaceholder('Add a task').fill('Call mom')
  await page.getByPlaceholder('Add a task').press('Enter')

  await expect(rows.filter({ hasText: 'Call mom' })).toBeInViewport()
  expect(errors).toEqual([])
})

const getTitles = async (rows: Locator) =>
  (await rows.locator('[data-title]').allInnerTexts()).map((title) => title.trim())

test('the lists drawer opens and closes', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const nav = page.locator('nav')

  await expect(nav).toBeHidden()
  await page.getByLabel('Open lists').tap()
  await expect(nav).toBeVisible()

  await nav.getByText('Work').tap()
  await expect(nav).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible()

  await page.getByLabel('Open lists').tap()
  await page.getByLabel('Close lists').tap()
  await expect(nav).toBeHidden()

  await page.setViewportSize({ width: 700, height: 800 })
  await page.getByLabel('Open lists').tap()
  await page.mouse.click(600, 300)
  await expect(nav).toBeHidden()
  await page.setViewportSize({ width: 375, height: 667 })

  await page.getByLabel('Open lists').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Close lists')).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(nav).toBeHidden()
  await expect(page.getByLabel('Open lists')).toBeFocused()
  expect(errors).toEqual([])
})

test('task detail opens full screen and closes', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const aside = page.locator('aside')

  await page.locator('[data-kind="task"]', { hasText: 'Milk' }).tap()
  await expect(aside.getByRole('heading', { name: 'Milk' })).toBeVisible()
  await expect
    .poll(async () => Object.values((await aside.boundingBox()) ?? {}).map(Math.round))
    .toEqual([0, 0, 375, 667])

  await aside.getByLabel('Close panel').tap()
  await expect(aside).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a failed save shows its error above the task panel', async ({ page }) => {
  const backend = await mockApi(page)
  const handle = backend.handle
  backend.handle = (method, url, body) =>
    method === 'PATCH' ? { status: 409, body: { error: 'Boom' } } : handle(method, url, body)
  await page.goto('./')
  await page.locator('[data-kind="task"]', { hasText: 'Milk' }).tap()

  await page.locator('aside [data-kind="step"]').getByRole('button', { name: 'Mark done' }).tap()
  await expect(page.getByRole('alert')).toContainText('Boom')

  await page.getByRole('button', { name: 'Dismiss error' }).tap()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('aside')).toBeVisible()
})

test('long-press opens the context menu on screen and a submenu replaces it in place', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  const rows = page.locator('main [data-kind="task"]')
  const row = rows.filter({ hasText: 'Eggs' })

  await longPress(page, row)
  const deleteItem = page.getByRole('menuitem', { name: 'Delete task', exact: true })
  await expect(deleteItem).toBeVisible()
  await expect(page.locator('aside')).toHaveCount(0)
  await expect(page.locator('[data-overlay]')).toHaveCount(0)
  await expect(row).toBeVisible()

  await page.getByRole('menuitem', { name: 'Set stage' }).tap()
  const done = page.getByRole('menuitemradio', { name: 'Done' })
  await expect(done).toBeVisible()
  await expect
    .poll(async () => {
      const box = await done.boundingBox()
      return !!box && box.x >= 0 && box.x + box.width <= 375 && box.y + box.height <= 667
    })
    .toBe(true)

  await done.tap()
  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.stage).toBe('done')
  await expect(deleteItem).toBeHidden()

  await waitForDropAnimation(page)
  await expect.poll(() => getTitles(rows)).toEqual(['Eggs', 'Milk'])

  await row.tap()
  await expect(page.locator('aside').getByRole('heading', { name: 'Eggs' })).toBeVisible()
  expect(errors).toEqual([])
})

test('long-press on a sidebar list opens its menu, as does a step, and remove buttons show on touch', async ({
  page,
}) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  await page.getByLabel('Open lists').tap()
  await longPress(page, page.locator('nav [data-kind="list"]', { hasText: 'Home' }))
  await expect(page.getByRole('menuitem', { name: 'Delete list', exact: true })).toBeVisible()
  await expect(page.getByText('Home', { exact: true }).last()).toBeVisible()

  await page.getByRole('menuitem', { name: 'Delete list', exact: true }).tap()
  await expect.poll(() => backend.store.lists.map((list) => list.id)).toEqual(['groceries', 'work'])
  await page.getByLabel('Close lists').tap()

  await page.locator('[data-kind="task"]', { hasText: 'Milk' }).tap()
  await page.getByRole('button', { name: 'Add to Today' }).tap()
  const removeButton = page.getByRole('button', { name: 'Remove from Today' })
  await expect(removeButton).toBeVisible()
  const hit = await removeButton.evaluate((element) => {
    const { width, height } = getComputedStyle(element, '::before')
    return [parseFloat(width), parseFloat(height)]
  })
  expect(Math.min(...hit)).toBeGreaterThanOrEqual(44)

  await longPress(page, page.locator('aside [data-kind="step"]'))
  await page.getByRole('menuitem', { name: 'Delete step', exact: true }).tap()
  await expect.poll(() => backend.store.steps).toEqual([])
  expect(errors).toEqual([])
})

test('a quick swipe scrolls the list instead of opening the menu', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 20; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(22)
  const before = await rows.allInnerTexts()

  const touch = await startTouch(page, await getCenter(rows.nth(4)))
  await touch.move({ x: 187, y: 100 })
  await touch.up()

  await expect.poll(() => page.locator('main').evaluate((element) => element.scrollTop)).toBeGreaterThan(100)
  expect(await rows.allInnerTexts()).toEqual(before)

  await page.waitForTimeout(600)
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(errors).toEqual([])
})

const touchReorder = async (
  page: Page,
  selector: string,
  expected: string[],
  open?: () => Promise<void>,
  data = createSeed(),
) => {
  const errors = captureErrors(page)
  await mockApi(page, data)
  await page.goto('./')
  await open?.()
  const rows = page.locator(selector)
  await expect(rows).toHaveCount(expected.length)

  await touchDrag(page, rows.last(), rows.first())
  await expect.poll(() => getTitles(rows)).toEqual(expected)
  expect(errors).toEqual([])
}

test('touch hold-then-move reorders a task', async ({ page }) => {
  await touchReorder(page, 'main [data-kind="task"]', ['Milk', 'Eggs'])
  await expect(page.locator('aside')).toHaveCount(0)
})

test('touch hold-then-move reorders a step', async ({ page }) => {
  const data = createSeed()
  data.steps.push({ id: 'g1b', taskId: 'g1', title: 'Whole', stage: 'open', order: 0 })
  await touchReorder(
    page,
    'aside [data-kind="step"]',
    ['Whole', '2% lactose free'],
    () => page.locator('[data-kind="task"]', { hasText: 'Milk' }).tap(),
    data,
  )
})

test('touch hold-then-move reorders a list', async ({ page }) => {
  await touchReorder(page, 'nav [data-kind="list"]', ['Home', 'Groceries', 'Work'], () =>
    page.getByLabel('Open lists').tap(),
  )
})

test('a slow touch drag reorders instead of opening the menu', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(2)

  const before = await getTitles(rows)
  const from = await getCenter(rows.last())
  const to = await getCenter(rows.first(), 0.25)

  await rows.last().evaluate(
    async (target, { pointerX, top, bottom }) => {
      const send = (type: string, pointerY: number) => {
        const touch = new Touch({ identifier: 1, target, clientX: pointerX, clientY: pointerY })
        const touches = type === 'touchend' ? [] : [touch]
        target.dispatchEvent(
          new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches: [touch] }),
        )
      }
      send('touchstart', bottom)
      await new Promise((resolve) => setTimeout(resolve, 300))
      for (let pointerY = bottom; pointerY >= top; pointerY -= 3) {
        send('touchmove', pointerY)
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      send('touchend', top)
    },
    { pointerX: from.x, top: to.y, bottom: from.y },
  )

  await expect.poll(() => getTitles(rows)).toEqual(before.toReversed())
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a touch drag from the middle collapses the row and marks the drop target', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 3; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(5)

  const before = await getTitles(rows)
  const third = await rows.nth(2).boundingBox()

  const touch = await startTouch(page, await getCenter(rows.nth(2)))
  await page.locator('[data-overlay]').waitFor()
  await touch.move(await getCenter(rows.first()))
  expect(await rows.nth(2).boundingBox()).toBeNull()
  expect((await rows.nth(3).boundingBox())?.y).toBe(third?.y)
  expect(await getDropLineSide(rows.first())).toBe('above')
  await touch.up()

  await expect.poll(() => getTitles(rows)).toEqual([before[2], before[0], before[1], before[3], before[4]])
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a touch drop back in its gap keeps the order and the hovered half picks the side', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 3; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(5)

  const before = await getTitles(rows)
  const touch = await startTouch(page, await getCenter(rows.nth(2)))
  await page.locator('[data-overlay]').waitFor()
  const hover = async (index: number, at: number, side: 'above' | 'below') => {
    await touch.move(await getCenter(rows.nth(index), at))
    await expect
      .poll(() => getDropLineSides(rows))
      .toEqual(before.map((_, rowIndex) => (rowIndex === index ? side : null)))
  }

  await hover(0, 0.25, 'above')
  await hover(4, 0.25, 'above')
  await hover(4, 0.75, 'below')
  await hover(1, 0.75, 'below')
  await hover(3, 0.25, 'above')
  await touch.up()
  await waitForDropAnimation(page)
  expect(await getTitles(rows)).toEqual(before)
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a slow touch drag keeps the drop line at the gap under the finger', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  for (let index = 0; index < 5; index++) data.tasks.push(makeSeedTask(`x${index}`, `Extra ${index}`, 'groceries'))
  await mockApi(page, data)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(7)

  const start = await getCenter(rows.nth(2))
  const touch = await startTouch(page, start)
  await page.locator('[data-overlay]').waitFor()
  await sweep(rows, start, (to) => touch.move(to, 1))
  await touch.up()
  expect(errors).toEqual([])
})

test('holding still keeps the list in place and shows no drop line before the menu', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const rows = page.locator('main [data-kind="task"]')
  await expect(rows).toHaveCount(2)
  const below = await rows.last().boundingBox()

  const touch = await startTouch(page, await getCenter(rows.first()))
  await page.locator('[data-overlay]').waitFor()
  expect(await rows.last().boundingBox()).toEqual(below)
  expect(await getDropLineSides(rows)).toEqual([null, null])
  await expect(page.getByRole('menu')).toBeVisible()

  await touch.up()
  expect(errors).toEqual([])
})

test.describe('touch laptop', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false })

  test('touch-dragging a selected task moves only that task', async ({ page }) => {
    const errors = captureErrors(page)
    await mockApi(page)
    await page.goto('./')
    await page.locator('nav').getByText('Work').click()
    const rows = page.locator('main [data-kind="task"]')
    await rows.filter({ hasText: 'Reply' }).click()
    await rows.filter({ hasText: 'Update' }).click({ modifiers: ['Shift'] })
    await expect(page.locator('aside')).toHaveCount(0)

    await touchDrag(page, rows.filter({ hasText: 'Update' }), rows.first())

    await expect.poll(() => getTitles(rows)).toEqual(['Update docs', 'Review PR', 'Reply to emails'])
    expect(errors).toEqual([])
  })

  test('touch-dragging a task onto a sidebar list or Today does not move it', async ({ page }) => {
    const errors = captureErrors(page)
    const backend = await mockApi(page)
    await page.goto('./')
    const nav = page.locator('nav')
    const milk = page.locator('main [data-kind="task"]', { hasText: 'Milk' })

    await touchDrag(page, milk, nav.getByText('Home'))
    await waitForDropAnimation(page)
    await touchDrag(page, milk, getNavRow(page, 'Today'))
    await waitForDropAnimation(page)

    await expect(milk).toBeVisible()
    expect(backend.store.tasks.find((task) => task.id === 'g1')).toMatchObject({
      listId: 'groceries',
      isAddedToToday: false,
    })
    expect(errors).toEqual([])
  })
})

test.describe('iPad portrait', () => {
  test.use({ viewport: { width: 1024, height: 1366 }, isMobile: false })

  test('detail is a sheet closed by its scrim, and the long-press menu stays by the row', async ({ page }) => {
    const errors = captureErrors(page)
    await mockApi(page)
    await page.goto('./')
    const row = page.locator('[data-kind="task"]', { hasText: 'Eggs' })

    await expect(page.locator('nav')).toBeVisible()
    await row.tap()
    await expect(page.locator('aside')).toBeVisible()

    await page.mouse.click(300, 1000)
    await expect(page.locator('aside')).toHaveCount(0)

    await longPress(page, row)
    const deleteItem = page.getByRole('menuitem', { name: 'Delete task', exact: true })
    await expect(deleteItem).toBeVisible()

    const menu = await page.getByRole('menu').boundingBox()
    const rowBox = await row.boundingBox()
    expect(menu && rowBox && menu.y >= rowBox.y + rowBox.height).toBe(true)

    await page.getByRole('menuitem', { name: 'Set stage' }).tap()
    await expect(page.getByRole('menuitemradio', { name: 'Done' })).toBeVisible()

    await page.getByLabel('Back').tap()
    await expect(page.getByRole('menuitemradio', { name: 'Done' })).toHaveCount(0)
    expect(errors).toEqual([])
  })
})

test('detail is a modal dialog on phones and stops being modal when the screen widens', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const row = page.locator('[data-kind="task"]', { hasText: 'Milk' })

  await row.tap()
  await expect(page.getByRole('dialog', { name: 'Milk' })).toBeVisible()
  await expect(page.getByLabel('Close panel')).toBeFocused()
  await expect(page.locator('main')).toHaveAttribute('inert')

  await page.keyboard.press('Escape')
  await expect(page.locator('aside')).toHaveCount(0)

  await page.getByLabel('Open lists').tap()
  await expect(page.locator('main')).toHaveAttribute('inert')

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('main')).not.toHaveAttribute('inert')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await row.click()
  await expect(page.locator('aside')).not.toHaveAttribute('role')
  expect(errors).toEqual([])
})

test('long-press Move to list moves the task to another list', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await mockApi(page)
  await page.goto('./')

  await longPress(page, page.locator('[data-kind="task"]', { hasText: 'Eggs' }))
  await page.getByRole('menuitem', { name: 'Move to list' }).tap()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Groceries' })).toBeChecked()
  await page.getByRole('menuitemcheckbox', { name: 'Work' }).tap()

  await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.listId).toBe('work')
  await expect(page.locator('main [data-kind="task"]', { hasText: 'Eggs' })).toHaveCount(0)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.locator('aside')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the sort menu stays on screen and Sort hides on an empty list', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  await page.goto('./')
  const menu = page.getByRole('menu')
  const actions = page.getByRole('button', { name: 'List actions' })
  const sortRow = page.getByRole('menuitem', { name: 'Sort' })
  const isMenuOnScreen = async () => {
    const box = await menu.boundingBox()
    return !!box && box.x >= 0 && box.x + box.width <= 375
  }

  await actions.tap()
  expect(await isMenuOnScreen()).toBe(true)

  await sortRow.tap()
  await expect(page.getByLabel('Back')).toBeVisible()
  expect(await isMenuOnScreen()).toBe(true)

  await page.getByRole('menuitemcheckbox', { name: 'Priority' }).tap()
  await expect(menu).toHaveCount(0)
  await openSortMenu(page, true)
  await expect(page.getByRole('menuitemcheckbox', { name: 'Priority' })).toBeChecked()
  await page.getByLabel('Back').tap()
  await expect(sortRow).toContainText('Priority')
  await page.keyboard.press('Escape')

  await pickSort(page, 'Priority', true)
  await actions.tap()
  await expect(sortRow).not.toContainText('Priority')
  await page.keyboard.press('Escape')

  await page.getByLabel('Open lists').tap()
  await page.locator('nav').getByText('Home').tap()
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible()
  await actions.tap()
  await expect(page.getByRole('menuitem', { name: 'Rename list' })).toBeVisible()
  await expect(sortRow).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.getByLabel('Open lists').tap()
  await page.locator('nav').getByText('Today').tap()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(actions).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('phone sheet submenus', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })

  test('long-press shows press feedback, then due date submenu replaces the sheet', async ({ page }) => {
    const errors = captureErrors(page)
    const backend = await mockApi(page)
    await page.goto('./')
    const row = page.locator('[data-kind="task"]', { hasText: 'Eggs' })
    const menu = page.getByRole('menu')

    const touch = await startTouch(page, await getCenter(row))
    await expect(row).toHaveClass(/scale-98/)
    await expect(menu).toBeVisible()

    await touch.up()
    await expect(row).not.toHaveClass(/scale-98/)

    await menu.getByRole('menuitem', { name: 'Set due date' }).tap()
    await expect(menu.getByLabel('Back')).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Delete task', exact: true })).toHaveCount(0)

    await menu.getByRole('menuitemcheckbox', { name: 'Tomorrow' }).tap()
    await expect(menu).toHaveCount(0)
    await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.due).toBe(getTomorrow())
    expect(errors).toEqual([])
  })
})

test.describe('tablet', () => {
  test.use({ viewport: { width: 820, height: 1180 }, reducedMotion: 'reduce' })

  test('long-press menu floats at the press point and Move to list replaces it in place', async ({ page }) => {
    const errors = captureErrors(page)
    const data = createSeed()
    for (let index = 1; index <= 20; index++) data.lists.push({ id: `l${index}`, name: `List ${index}`, order: 0 })
    const backend = await mockApi(page, data)
    await page.goto('./')
    const row = page.locator('main [data-kind="task"]', { hasText: 'Eggs' })
    const menu = page.getByRole('menu')
    const press = await getCenter(row)
    const isMenuOnScreen = async () => {
      const box = await menu.boundingBox()
      return !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 820 && box.y + box.height <= 1180
    }

    await longPress(page, row)
    await expect(menu.getByRole('menuitem', { name: 'Delete task', exact: true })).toBeVisible()

    const box = await menu.boundingBox()
    const rowBox = await row.boundingBox()
    expect(
      box && rowBox && Math.abs(box.x - press.x) < 10 && box.y >= rowBox.y + rowBox.height && box.width < 300,
    ).toBe(true)
    expect(await isMenuOnScreen()).toBe(true)

    await menu.getByRole('menuitem', { name: 'Move to list' }).tap()
    const back = menu.getByLabel('Back')
    await expect(back).toBeVisible()
    await expect(menu.getByRole('menuitem', { name: 'Delete task', exact: true })).toHaveCount(0)
    expect(await isMenuOnScreen()).toBe(true)
    expect((await menu.boundingBox())?.height).toBeLessThanOrEqual(384)
    expect(await menu.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)

    await menu.evaluate((element) => (element.scrollTop = element.scrollHeight))
    await expect.poll(() => menu.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)

    const menuBox = await menu.boundingBox()
    const backBox = await back.boundingBox()
    expect(menuBox && backBox && backBox.y >= menuBox.y && backBox.y - menuBox.y < 12).toBe(true)

    const last = menu.getByRole('menuitemcheckbox', { name: 'List 20' })
    await expect(last).toBeInViewport()

    await last.tap()
    await expect.poll(() => backend.store.tasks.find((task) => task.id === 'g2')?.listId).toBe('l20')
    await expect(menu).toHaveCount(0)
    expect(errors).toEqual([])
  })
})

test('long-press on a step opens its menu and marks only that step done', async ({ page }) => {
  const errors = captureErrors(page)
  const data = createSeed()
  data.steps.push({ id: 'g1b', taskId: 'g1', title: 'Skim', stage: 'open', order: 0 })
  const backend = await mockApi(page, data)
  await page.goto('./')
  await page.locator('[data-kind="task"]', { hasText: 'Milk' }).tap()

  await longPress(page, page.locator('aside [data-kind="step"]', { hasText: 'Skim' }))
  await page.getByRole('menuitem', { name: 'Set stage' }).tap()
  await page.getByRole('menuitemradio', { name: 'Done' }).tap()
  await expect(page.getByRole('menuitemradio', { name: 'Done' })).toHaveCount(0)
  await expect.poll(() => backend.store.steps.map((step) => step.stage)).toEqual(['open', 'done'])
  await expect(page.locator('aside')).toBeVisible()
  expect(errors).toEqual([])
})
