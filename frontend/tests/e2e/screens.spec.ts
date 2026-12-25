import { expect, test, type Locator } from '@playwright/test'
import { addDays, getToday } from '../../src/dates'
import { makeSeedTask } from '../fakeBackend'
import { openSortMenu, pickSort, captureErrors, getNavRow, longPress, mockApi } from './helpers'

const VIEWPORTS: [number, number, boolean][] = [
  [320, 568, true],
  [375, 812, true],
  [430, 932, true],
  [768, 1024, true],
  [1024, 768, true],
  [1440, 900, false],
  [2560, 1440, false],
]

const createGardenSeed = () => ({
  lists: [
    { id: 'garden', name: 'Garden', order: 0 },
    { id: 'errands', name: 'Errands', order: 0 },
    { id: 'reading', name: 'Reading list for the long winter evenings', order: 0 },
    { id: 'someday', name: 'Someday', order: 0 },
  ],
  tasks: [
    {
      ...makeSeedTask('t1', 'Turn the compost heap', 'garden'),
      stage: 'inProgress',
      priority: 'high',
      due: addDays(getToday(), -2),
      isAddedToToday: true,
    },
    {
      ...makeSeedTask(
        't2',
        'Order seed potatoes and onion sets before the spring rush sells out the good varieties',
        'garden',
      ),
      priority: 'low',
      due: addDays(getToday(), 1),
    },
    { ...makeSeedTask('t3', 'Sharpen pruning shears', 'garden'), stage: 'waiting' },
    {
      ...makeSeedTask(
        't4',
        'Mend the gap in the north fence where the deer keep getting through near the old apple tree',
        'garden',
      ),
      priority: 'high',
      due: addDays(getToday(), 5),
    },
    makeSeedTask('t5', 'Prick out tomato seedlings', 'garden'),
    { ...makeSeedTask('t6', 'Plant garlic', 'garden'), stage: 'done' },
    { ...makeSeedTask('t7', 'Repaint the shed', 'garden'), stage: 'cancelled' },
    makeSeedTask('t8', 'Pick up twine', 'errands'),
  ],
  steps: [
    { id: 's1', taskId: 't1', title: 'Fork over the top layer', stage: 'done', order: 0 },
    {
      id: 's2',
      taskId: 't1',
      title: 'Add a barrow of leaf mould and the coffee grounds from the café',
      stage: 'open',
      order: 0,
    },
    { id: 's3', taskId: 't1', title: 'Water if dry', stage: 'inProgress', order: 0 },
    { id: 's4', taskId: 't1', title: 'Buy a new fork', stage: 'cancelled', order: 0 },
  ],
})

for (const [width, height, isTouch] of VIEWPORTS)
  test.describe(`${width}px screens`, () => {
    test.use({
      viewport: { width, height },
      hasTouch: isTouch,
      isMobile: isTouch,
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    })

    test('capture', async ({ page }, testInfo) => {
      const errors = captureErrors(page)
      await mockApi(page, createGardenSeed())
      await page.goto('./')
      await page.evaluate(() => document.fonts.ready)
      const takeShot = async (name: string, shouldKeepMouse = false) => {
        if (!shouldKeepMouse && !isTouch) await page.mouse.move(width - 1, height - 1)
        await page.screenshot({ path: testInfo.outputPath(`${width}-${name}.png`) })
      }

      const press = (target: Locator) => (isTouch ? target.tap() : target.click())
      const dismiss = () => (isTouch ? page.touchscreen.tap(width / 2, 4) : page.mouse.click(width / 2, 4))
      const openMenuOn = (target: Locator) => (isTouch ? longPress(page, target) : target.click({ button: 'right' }))
      const main = page.locator('main')
      const rows = main.locator('[data-kind="task"]')
      const compost = rows.filter({ hasText: 'Turn the compost heap' })
      const isNarrow = width < 1024

      await expect(compost).toBeVisible()
      await takeShot('list')

      await press(page.getByLabel('List actions'))
      await expect(page.getByRole('menuitem', { name: 'Rename list' })).toBeVisible()

      await takeShot('list-menu')
      await dismiss()

      await openSortMenu(page, isTouch)
      await expect(page.getByRole('menuitemcheckbox', { name: 'Due date' })).toBeVisible()
      await takeShot('sort-menu', true)
      await dismiss()

      await pickSort(page, 'Due date', isTouch)
      await takeShot('list-sorted')
      await press(page.getByLabel('List actions'))
      const sortRow = page.getByRole('menuitem', { name: 'Sort' })
      await expect(sortRow).toContainText('Due date')
      const renameRow = page.getByRole('menuitem', { name: 'Rename list' })
      expect((await sortRow.boundingBox())?.height).toBe((await renameRow.boundingBox())?.height)
      await takeShot('list-menu-sorted')
      await dismiss()
      await pickSort(page, 'Due date', isTouch)

      if (!isTouch) {
        const mend = rows.filter({ hasText: 'Mend the gap' })
        await mend.hover()
        await takeShot('row-hover', true)
        await mend.getByLabel('Task actions').click()
        await expect(page.getByRole('menu')).toBeVisible()

        await takeShot('row-hover-menu', true)
        await dismiss()
      }

      await openMenuOn(rows.filter({ hasText: 'Mend the gap' }))
      await expect(page.getByRole('menu')).toBeVisible()

      await takeShot('context-menu')
      const dueItem = page.getByRole('menuitem', { name: /^Set due date/ })
      await (isTouch ? dueItem.tap() : dueItem.hover())
      await expect(page.getByRole('menuitem', { name: 'Pick a date…' })).toBeVisible()

      await takeShot('context-submenu', true)
      await dismiss()

      if (isNarrow) await press(page.getByLabel('Open lists'))
      await expect(page.locator('nav')).toBeInViewport({ ratio: 1 })

      await takeShot('sidebar')
      await press(getNavRow(page, 'Today'))
      await expect(main.getByRole('heading', { name: 'Today' })).toBeVisible()

      await takeShot('today-list')
      if (isNarrow) await press(page.getByLabel('Open lists'))
      await press(getNavRow(page, 'All'))
      await expect(main.getByRole('heading', { name: 'All' })).toBeVisible()

      await takeShot('all-list')
      if (isNarrow) await press(page.getByLabel('Open lists'))
      await press(page.locator('nav').getByText('Someday'))
      await expect(main.getByRole('heading', { name: 'Someday' })).toBeVisible()
      await takeShot('empty-list')

      if (isNarrow) await press(page.getByLabel('Open lists'))
      await press(page.locator('nav').getByText('Garden'))
      await press(compost.getByText('Turn the compost heap'))
      const aside = page.locator('aside')
      await expect(aside.getByText('Water if dry')).toBeVisible()

      await takeShot('detail')
      await openMenuOn(aside.locator('[data-kind="step"]').filter({ hasText: 'Water if dry' }))
      const buildStageItem = page.getByRole('menuitem', { name: 'Set stage' })
      await (isTouch ? buildStageItem.tap() : buildStageItem.hover())
      await expect(page.getByRole('menuitemradio', { name: 'Cancelled' })).toBeVisible()

      await takeShot('step-stage-menu', true)
      await dismiss()
      await press(aside.getByRole('button', { name: /^Due date/ }))
      await takeShot('due-picker')
      await dismiss()
      await press(aside.getByRole('button', { name: /^Priority/ }))
      await takeShot('detail-picker')
      await dismiss()
      await press(aside.getByRole('button', { name: /^Stage: / }))
      await takeShot('stage-picker')
      await dismiss()
      await press(aside.getByRole('button', { name: /^List: / }))
      await expect(page.getByRole('menuitemcheckbox', { name: /Errands/ })).toBeVisible()

      await takeShot('move-to-list')
      await dismiss()
      expect(errors).toEqual([])
    })
  })
