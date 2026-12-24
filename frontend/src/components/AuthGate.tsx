import { useEffect, useState } from 'react'
import { onSignedOut, signIn } from '../api'
import { SAFE_AREA_CLASS } from '../styles'

export default function AuthGate({
  isSignedIn: wasSignedIn,
  signInError,
  children,
}: {
  isSignedIn: boolean
  signInError?: string
  children: React.ReactNode
}) {
  const [isSignedIn, setIsSignedIn] = useState(wasSignedIn)
  const [error, setError] = useState(signInError)

  useEffect(
    () =>
      onSignedOut(() => {
        setIsSignedIn(false)
        setError(undefined)
      }),
    [],
  )

  if (isSignedIn) return children

  return (
    <main className={'flex h-dvh flex-col items-center justify-center gap-7 font-sans ' + SAFE_AREA_CLASS}>
      <h1 className="flex items-center gap-3 text-[2rem] leading-10 font-semibold tracking-[-0.03em]">
        <span aria-hidden>🍀</span>
        clover
      </h1>

      {error && (
        <p role="alert" className="px-4 text-center text-md text-danger">
          {error}
        </p>
      )}

      <button
        onClick={() => void signIn().catch(() => setError('Sign-in failed'))}
        className="h-12 cursor-pointer rounded-md border border-[#c9d3cc] bg-surface px-5 text-base font-medium transition hover:bg-highlight"
      >
        Sign in with Google
      </button>
    </main>
  )
}
