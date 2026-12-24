import { expect, test, type Page } from '@playwright/test'
import { captureErrors, mockApi, mockCognito } from './helpers'

const getSignInButton = (page: Page) => page.getByRole('button', { name: 'Sign in with Google' })

test('a signed-out visitor goes to Google only after pressing the button', async ({ page }) => {
  const errors = captureErrors(page)
  const requests = await mockCognito(page)
  await page.goto('./')

  await expect(getSignInButton(page)).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(requests).toEqual([])

  await getSignInButton(page).click()
  await page.waitForURL((url) => url.pathname === '/oauth2/authorize')

  expect(new URL(page.url()).searchParams.get('identity_provider')).toBe('Google')
  expect(errors).toEqual([])
})

test('a failed sign-in shows an error instead of looping', async ({ page }) => {
  const errors = captureErrors(page)
  const requests = await mockCognito(page)
  await page.goto('./?code=bogus')

  await expect(page.getByRole('alert')).toHaveText('Sign-in failed')
  await expect(getSignInButton(page)).toBeVisible()
  expect(new URL(page.url()).host).toBe('localhost:5173')
  expect(new URL(page.url()).search).toBe('')
  expect(requests).toEqual([])
  expect(errors).toEqual([])
})

test('a rejected token lands on the signed-out screen without an error', async ({ page }) => {
  const backend = await mockApi(page)
  const requests = await mockCognito(page)
  backend.handle = () => ({ status: 401, body: {} })
  await page.goto('./')

  await expect(getSignInButton(page)).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('logging out lands on the signed-out screen', async ({ page }) => {
  const errors = captureErrors(page)
  await mockApi(page)
  const requests = await mockCognito(page)
  await page.goto('./')

  await page.getByRole('button', { name: 'Log out' }).click()

  await expect.poll(() => requests.map((url) => url.pathname)).toContain('/logout')
  await expect(getSignInButton(page)).toBeVisible()
  expect(errors).toEqual([])
})
