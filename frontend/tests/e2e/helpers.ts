import { expect, type Locator, type Page } from '@playwright/test'
import { loadEnv } from 'vite'
import { createFakeBackend, createSeed } from '../fakeBackend'

const environment = loadEnv('development', process.cwd())

type Role = Parameters<Page['getByRole']>[0]

export const mockCognito = async (page: Page) => {
  const requests: URL[] = []
  const issuer = environment.VITE_COGNITO_ISSUER
  const cognitoUrl = environment.VITE_COGNITO_URL
  const headers = { 'access-control-allow-origin': '*' }

  await page.route(`${issuer}/.well-known/openid-configuration`, (route) =>
    route.fulfill({
      headers,
      json: {
        issuer,
        authorization_endpoint: `${cognitoUrl}/oauth2/authorize`,
        token_endpoint: `${cognitoUrl}/oauth2/token`,
        revocation_endpoint: `${cognitoUrl}/oauth2/revoke`,
      },
    }),
  )
  await page.route(
    (url) => url.hostname.endsWith('.amazoncognito.com'),
    async (route) => {
      const url = new URL(route.request().url())
      requests.push(url)

      if (url.pathname === '/logout')
        return route.fulfill({ status: 302, headers: { location: url.searchParams.get('logout_uri') ?? '' } })
      if (url.pathname === '/oauth2/token') return route.fulfill({ status: 400, headers, json: {} })
      await route.fulfill({ headers, contentType: 'text/html', body: 'Cognito' })
    },
  )

  return requests
}

export const mockApi = async (page: Page, data = createSeed()) => {
  const backend = createFakeBackend(data)
  const key = `oidc.user:${environment.VITE_COGNITO_ISSUER}:${environment.VITE_COGNITO_CLIENT_ID}`
  const user = JSON.stringify({
    access_token: 'x',
    token_type: 'Bearer',
    profile: { sub: 'u' },
    expires_at: 9999999999,
  })

  await page.addInitScript(
    ({ storageKey, storageValue }) => {
      if (sessionStorage.getItem('isUserSeeded')) return

      localStorage.setItem(storageKey, storageValue)
      sessionStorage.setItem('isUserSeeded', 'true')
    },
    { storageKey: key, storageValue: user },
  )
  await page.addInitScript(() => {
    const styleSheet = new CSSStyleSheet()
    styleSheet.replaceSync('*, ::before, ::after { animation: none !important; transition-duration: 0s !important; }')
    document.adoptedStyleSheets = [styleSheet]
  })
  await page.route(
    (url) => url.hostname.endsWith('.amazonaws.com'),
    async (route) => {
      const request = route.request()
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      }

      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })

      // A font that loads after the tasks render shifts the rows and breaks position checks.
      await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())))

      const { status, body } = backend.handle(request.method(), request.url(), request.postDataJSON() ?? undefined)
      await route.fulfill({ status, headers, json: body })
    },
  )

  return backend
}

export const captureErrors = (page: Page) => {
  const errors: string[] = []
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('pageerror', (error) => errors.push(error.message))

  return errors
}

export const getBox = async (locator: Locator) => {
  const bounds = await locator.boundingBox()
  if (!bounds) throw new Error('Element is not visible')

  return bounds
}

export const getCenter = async (locator: Locator, at = 0.5) => {
  const box = await getBox(locator)
  return { x: box.x + box.width / 2, y: box.y + box.height * at }
}

type Point = { x: number; y: number }

export const getDropLineSide = (row: Locator) =>
  row.evaluate((element) => {
    const style = getComputedStyle(element, '::before')
    if (style.content === 'none') return null
    return style.top === '0px' ? 'above' : 'below'
  })

export const getDropLineSides = async (rows: Locator) => Promise.all((await rows.all()).map(getDropLineSide))

export const computeExpectedSides = (rows: Locator, pointerY: number) =>
  rows.evaluateAll(
    (elements, targetY) =>
      elements.map((element) => {
        const { top, bottom, height } = element.getBoundingClientRect()
        if (!height || targetY < top || targetY >= bottom) return null
        return targetY > top + height / 2 ? 'below' : 'above'
      }),
    pointerY,
  )

export const sweep = async (rows: Locator, start: Point, moveTo: (to: Point) => Promise<unknown>) => {
  const pointerYs = [
    ...Array.from({ length: 26 }, (_, index) => start.y - 27 - 6 * index),
    ...Array.from({ length: 60 }, (_, index) => start.y - 177 + 6 * index),
  ]

  for (const pointerY of pointerYs) {
    await moveTo({ x: start.x, y: pointerY })
    await expect
      .poll(() => getDropLineSides(rows), { timeout: 1000, message: `y=${pointerY}` })
      .toEqual(await computeExpectedSides(rows, pointerY))
  }
}

export const grab = async (page: Page, from: Locator) => {
  const start = await getCenter(from)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()

  return start
}

export const glide = async (page: Page, start: { x: number; y: number }, to: Locator, at = 0.5) => {
  const end = await getCenter(to, at)
  for (let stepIndex = 1; stepIndex <= 10; stepIndex++)
    await page.mouse.move(
      start.x + (end.x - start.x) * (stepIndex / 10),
      start.y + (end.y - start.y) * (stepIndex / 10),
    )
}

export const drag = async (page: Page, from: Locator, to: Locator) => {
  await glide(page, await grab(page, from), to)
  await page.mouse.up()
}

export const getNavRow = (page: Page, name: string) => page.locator('nav > :is(div, button)', { hasText: name })

export const waitForDropAnimation = (page: Page) => page.waitForTimeout(500)

export const pick = async (page: Page, trigger: Locator, option: string, role: Role = 'menuitemradio') => {
  await trigger.click()
  await page.getByRole(role, { name: option, exact: true }).click()
}

export const openSortMenu = async (page: Page, isTouch = false) => {
  const actions = page.getByRole('button', { name: 'List actions' })
  const sortRow = page.getByRole('menuitem', { name: 'Sort' })

  if (isTouch) {
    await actions.tap()
    await sortRow.tap()
  } else {
    await actions.click()
    await sortRow.hover()
  }
}

export const pickSort = async (page: Page, option: string, isTouch = false) => {
  await openSortMenu(page, isTouch)
  const item = page.getByRole('menuitemcheckbox', { name: option, exact: true })
  await (isTouch ? item.tap() : item.click())
}

export const getStageButton = (row: Locator) => row.getByRole('button', { name: /^Stage: / })

export const startTouch = async (page: Page, from: Point) => {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints })
  let at = from
  await send('touchStart', [from])

  return {
    move: async (to: Point, steps = 10) => {
      for (let stepIndex = 1; stepIndex <= steps; stepIndex++)
        await send('touchMove', [
          { x: at.x + (to.x - at.x) * (stepIndex / steps), y: at.y + (to.y - at.y) * (stepIndex / steps) },
        ])
      at = to
    },
    up: () => send('touchEnd', []),
  }
}

export const longPress = async (page: Page, target: Locator) => {
  const touch = await startTouch(page, await getCenter(target))
  await page.waitForTimeout(600)
  await touch.up()
}

export const touchDrag = async (page: Page, from: Locator, to: Locator) => {
  const touch = await startTouch(page, await getCenter(from))
  await page.locator('[data-overlay]').waitFor()
  await touch.move(await getCenter(to))
  await touch.up()
}
