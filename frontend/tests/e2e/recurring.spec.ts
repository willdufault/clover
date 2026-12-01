import { expect, test, type Page } from '@playwright/test'
import { task } from '../fakeBackend'
import { captureErrors, mockApi, pick } from './helpers'

const recurringSeed = () => ({
  lists: [{ id: 'home', name: 'Home', order: 0 }],
  tasks: [
    { ...task('water', 'Water plants', 'home'), due: '2026-11-23', order: 3 },
    { ...task('rent', 'Pay rent', 'home'), due: '2026-10-31', order: 2 },
    { ...task('stretch', 'Stretch', 'home'), due: '2026-11-25', order: 1 },
  ],
  steps: [
    { id: 'fill', taskId: 'water', title: 'Fill the can', stage: 'done', order: 0 },
    { id: 'mist', taskId: 'water', title: 'Mist the ferns', stage: 'cancelled', order: 1 },
  ],
})

const open = async (page: Page) => {
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'))
  const backend = await mockApi(page, recurringSeed())
  await page.goto('./')
  return backend
}

const taskRow = (page: Page, title: string) => page.locator('main [data-kind="task"]', { hasText: title })

const setRepeatFromMenu = async (page: Page, title: string, repeat: string) => {
  await taskRow(page, title).click({ button: 'right' })
  await page.getByText('Set repeat').hover()
  await page.getByRole('menuitemradio', { name: repeat, exact: true }).click()
}

test('sets repeat from the detail pane and the context menu, then restarts on check-off', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await open(page)
  const aside = page.locator('aside')
  const patchUrls: string[] = []
  page.on('request', (r) => r.method() === 'PATCH' && patchUrls.push(r.url()))

  await taskRow(page, 'Water plants').click()
  await pick(page, aside.getByRole('button', { name: /^Repeat: / }), 'Weekly')
  await expect(aside.getByRole('button', { name: 'Repeat: Weekly' })).toHaveText('Repeats weekly')
  await expect(taskRow(page, 'Water plants').getByTitle('Repeats weekly')).toBeVisible()
  await setRepeatFromMenu(page, 'Pay rent', 'Monthly')
  await setRepeatFromMenu(page, 'Stretch', 'Daily')
  await expect(taskRow(page, 'Pay rent').getByTitle('Repeats monthly')).toBeVisible()
  await expect(taskRow(page, 'Stretch').getByTitle('Repeats daily')).toBeVisible()
  expect(backend.data.tasks.map((t) => t.repeat)).toEqual(['weekly', 'monthly', 'daily'])

  await taskRow(page, 'Water plants').getByRole('button', { name: 'Mark done' }).click()
  await expect(taskRow(page, 'Water plants')).toContainText('Mon Nov 30')
  await expect(taskRow(page, 'Water plants').getByRole('button', { name: 'Mark done' })).toHaveAttribute(
    'title',
    'Open',
  )
  await expect(taskRow(page, 'Water plants')).toContainText('0/2')
  await expect(aside.locator('[data-kind="step"]').getByRole('button', { name: 'Mark done' })).toHaveCount(2)
  await expect(taskRow(page, 'Water plants').getByTitle('Repeats weekly')).toBeVisible()

  await taskRow(page, 'Stretch').getByRole('button', { name: 'Mark done' }).click()
  await expect(taskRow(page, 'Stretch')).toContainText('Tomorrow')
  await taskRow(page, 'Pay rent').getByRole('button', { name: 'Mark done' }).click()
  await expect(taskRow(page, 'Pay rent')).toContainText('Mon Nov 30')

  expect(backend.data.tasks.map((t) => [t.due, t.stage])).toEqual([
    ['2026-11-30', 'open'],
    ['2026-11-30', 'open'],
    ['2026-11-26', 'open'],
  ])
  expect(backend.data.steps.map((s) => s.stage)).toEqual(['open', 'open'])
  expect(patchUrls.every((url) => url.endsWith('/tasks?today=2026-11-25'))).toBe(true)
  expect(errors).toEqual([])
})

test('clearing the due date turns repeat off', async ({ page }) => {
  const errors = captureErrors(page)
  const backend = await open(page)
  const aside = page.locator('aside')

  await setRepeatFromMenu(page, 'Water plants', 'Weekly')
  await expect(taskRow(page, 'Water plants').getByTitle('Repeats weekly')).toBeVisible()
  await taskRow(page, 'Water plants').click()
  await aside.getByRole('button', { name: 'Clear due date' }).click()
  await expect(taskRow(page, 'Water plants').getByTitle(/^Repeats /)).toHaveCount(0)
  await expect(aside.getByRole('button', { name: /^Repeat: / })).toBeDisabled()
  await expect(aside.getByRole('button', { name: /^Repeat: / })).toHaveText('Does not repeat')
  await taskRow(page, 'Water plants').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Set repeat' })).toBeDisabled()
  expect(backend.data.tasks[0]).toMatchObject({ due: null, repeat: null })
  expect(errors).toEqual([])
})
