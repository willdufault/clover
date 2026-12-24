import type { MockInstance } from 'vitest'
import { UserManager } from 'oidc-client-ts'

let requestApi: typeof import('../../src/api').requestApi
let handleRedirect: typeof import('../../src/api').handleRedirect
let logout: typeof import('../../src/api').logout
let signIn: typeof import('../../src/api').signIn
let onSignedOut: typeof import('../../src/api').onSignedOut
let signinRedirect: MockInstance

const issuer = import.meta.env.VITE_COGNITO_ISSUER
const cognitoUrl = import.meta.env.VITE_COGNITO_URL
const userKey = `oidc.user:${issuer}:${import.meta.env.VITE_COGNITO_CLIENT_ID}`
const discovery = {
  issuer,
  authorization_endpoint: `${cognitoUrl}/oauth2/authorize`,
  token_endpoint: `${cognitoUrl}/oauth2/token`,
  revocation_endpoint: `${cognitoUrl}/oauth2/revoke`,
  jwks_uri: `${issuer}/.well-known/jwks.json`,
}

const buildJsonResponse = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const storeUser = (expires_at: number) =>
  localStorage.setItem(
    userKey,
    JSON.stringify({
      access_token: 'old',
      refresh_token: 'r',
      token_type: 'Bearer',
      scope: 'openid email',
      profile: { sub: 'u' },
      expires_at,
    }),
  )

const mockCognito = (token: Response, other: Response) => {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    if (url === `${issuer}/.well-known/openid-configuration`) return buildJsonResponse(discovery)
    if (url === discovery.token_endpoint) return token
    if (url === discovery.revocation_endpoint) return new Response(null, { status: 200 })
    return other
  })

  vi.stubGlobal('fetch', fetch)
  return fetch
}

const getRequestBodies = (fetch: ReturnType<typeof mockCognito>, url: string) =>
  fetch.mock.calls
    .filter(([requestUrl]) => requestUrl === url)
    .map(([, init]) => Object.fromEntries(init?.body as URLSearchParams))

const redirectTo = (search: string) => {
  vi.stubGlobal('location', { ...window.location, search, pathname: '/' })
  return vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
}

beforeEach(async () => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.resetModules()

  signinRedirect = vi.spyOn(UserManager.prototype, 'signinRedirect').mockResolvedValue()
  ;({ requestApi, handleRedirect, logout, signIn, onSignedOut } = await import('../../src/api'))
})

test('requestApi sends the access token and throws the server error message', async () => {
  localStorage.setItem(
    userKey,
    JSON.stringify({ access_token: 'abc', token_type: 'Bearer', profile: { sub: 'u' }, expires_at: 9999999999 }),
  )
  const fetch = vi.fn(async () => ({ status: 409, ok: false, json: async () => ({ error: 'List limit reached' }) }))
  vi.stubGlobal('fetch', fetch)

  await expect(requestApi('POST', '/lists', { name: 'x' })).rejects.toThrow('List limit reached')
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/lists$/),
    expect.objectContaining({
      headers: { authorization: 'Bearer abc', 'content-type': 'application/json' },
    }),
  )
})

test('handleRedirect does nothing without a code', async () => {
  const signinCallback = vi.spyOn(UserManager.prototype, 'signinCallback')
  const replaceState = vi.spyOn(window.history, 'replaceState')

  await handleRedirect()
  expect(signinCallback).not.toHaveBeenCalled()
  expect(replaceState).not.toHaveBeenCalled()
})

test('handleRedirect reports a failed callback and strips the code', async () => {
  const replaceState = redirectTo('?code=c')
  await expect(handleRedirect()).resolves.toBe('Sign-in failed')
  expect(replaceState).toHaveBeenCalledWith(null, '', '/')
  expect(localStorage.getItem(userKey)).toBeNull()
})

test('handleRedirect reports a Cognito error and strips it', async () => {
  const replaceState = redirectTo('?error=access_denied')
  await expect(handleRedirect()).resolves.toBe('Sign-in failed')
  expect(replaceState).toHaveBeenCalledWith(null, '', '/')
})

test('handleRedirect reports nothing after a successful callback', async () => {
  const replaceState = redirectTo('?code=c')
  vi.spyOn(UserManager.prototype, 'signinCallback').mockResolvedValue(undefined)

  await expect(handleRedirect()).resolves.toBeUndefined()
  expect(replaceState).toHaveBeenCalledWith(null, '', '/')
})

test('signIn redirects straight to Google', async () => {
  await signIn()
  expect(signinRedirect).toHaveBeenCalledWith({ extraQueryParams: { identity_provider: 'Google' } })
})

test('requestApi signs out on a 401 without redirecting', async () => {
  storeUser(9999999999)
  const listener = vi.fn()
  onSignedOut(listener)
  vi.stubGlobal('fetch', async () => ({ status: 401, ok: false }))

  await expect(requestApi('GET', '/data')).rejects.toThrow('Session expired')
  expect(listener).toHaveBeenCalled()
  expect(localStorage.getItem(userKey)).toBeNull()
  expect(signinRedirect).not.toHaveBeenCalled()
})

test('requestApi throws a generic error when the response has no error field', async () => {
  vi.stubGlobal('fetch', async () => ({ status: 500, ok: false, json: async () => ({}) }))
  await expect(requestApi('GET', '/data')).rejects.toThrow('Request failed (500)')
})

test('requestApi refreshes an expired token before the request', async () => {
  storeUser(1)
  const fetch = mockCognito(
    buildJsonResponse({ access_token: 'new', token_type: 'Bearer', expires_in: 3600 }),
    buildJsonResponse({}),
  )

  await expect(requestApi('GET', '/data')).resolves.toEqual({})
  expect(getRequestBodies(fetch, discovery.token_endpoint)).toEqual([
    expect.objectContaining({ grant_type: 'refresh_token', refresh_token: 'r' }),
  ])
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/data$/),
    expect.objectContaining({ headers: { authorization: 'Bearer new' } }),
  )
})

test('requestApi does not refresh a valid token', async () => {
  storeUser(9999999999)
  const fetch = mockCognito(buildJsonResponse({}), buildJsonResponse({}))

  await requestApi('GET', '/data')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/data$/),
    expect.objectContaining({ headers: { authorization: 'Bearer old' } }),
  )
})

test('requestApi signs out when the refresh fails', async () => {
  storeUser(1)
  mockCognito(buildJsonResponse({ error: 'invalid_grant' }, 400), new Response(null, { status: 401 }))
  await expect(requestApi('GET', '/data')).rejects.toThrow('Session expired')
  expect(localStorage.getItem(userKey)).toBeNull()
  expect(signinRedirect).not.toHaveBeenCalled()
})

test('logout revokes only the refresh token and redirects to Cognito logout', async () => {
  storeUser(9999999999)
  const fetch = mockCognito(buildJsonResponse({}), buildJsonResponse({}))
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })

  await logout()
  expect(getRequestBodies(fetch, discovery.revocation_endpoint)).toEqual([
    expect.objectContaining({ token: 'r', token_type_hint: 'refresh_token' }),
  ])
  expect(localStorage.getItem(userKey)).toBeNull()
  expect(assign).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${cognitoUrl}/logout\\?`)))
})

test('requestApi never tries a silent sign-in without a stored user', async () => {
  const fetch = mockCognito(buildJsonResponse({}), new Response(null, { status: 401 }))
  const signinSilent = vi.spyOn(UserManager.prototype, 'signinSilent').mockResolvedValue(null)

  await expect(requestApi('GET', '/data')).rejects.toThrow('Session expired')
  expect(signinSilent).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/data$/), expect.anything())
})
