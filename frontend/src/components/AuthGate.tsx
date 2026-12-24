import { useEffect, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faClover } from '@fortawesome/free-solid-svg-icons'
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
    <main className={'flex h-dvh flex-col items-center justify-center gap-6 font-sans ' + SAFE_AREA_CLASS}>
      <h1 className="flex items-center gap-icon font-serif text-3xl font-medium text-moss">
        <FontAwesomeIcon icon={faClover} className="text-2xl text-clover" />
        Clover
      </h1>

      {error && (
        <p role="alert" className="rounded-lg bg-rosehip/10 px-4 py-2 text-base text-moss">
          {error}
        </p>
      )}

      <button
        onClick={() => void signIn().catch(() => setError('Sign-in failed'))}
        className="cursor-pointer rounded-lg border border-fieldstone bg-parchment px-5 py-3 text-base font-medium text-moss shadow-sm transition hover:bg-selection"
      >
        Sign in with Google
      </button>
    </main>
  )
}
