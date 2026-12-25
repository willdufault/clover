import { expect, test } from '@playwright/test'
import { makeSeedTask } from '../fakeBackend'
import { captureErrors, mockApi } from './helpers'

test('setting repeat from the context menu restarts the task on check-off', async ({ page }) => {
  const errors = captureErrors(page)
  await page.clock.setFixedTime(new Date('2026-11-25T12:00:00'))
  await mockApi(page, {
    lists: [{ id: 'home', name: 'Home', order: 0 }],
    tasks: [{ ...makeSeedTask('water', 'Water plants', 'home'), due: '2026-11-23' }],
    steps: [],
  })
  await page.goto('./')
  const taskRow = page.locator('main [data-kind="task"]', { hasText: 'Water plants' })

  await taskRow.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Set repeat' }).hover()
  await page.getByRole('menuitemcheckbox', { name: 'Weekly', exact: true }).click()
  await taskRow.getByRole('button', { name: 'Mark done' }).click()

  await expect(taskRow).toContainText('Mon')
  await expect(taskRow.getByTitle('Repeats weekly, due')).toBeVisible()
  expect(errors).toEqual([])
})
