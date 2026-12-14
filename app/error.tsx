'use client'

import { useEffect } from 'react'

// Shown when a page throws, which in practice means a database query failed.
// The message is deliberately generic: the real error is in the server logs.
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown
  retry: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 px-6">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-sm leading-relaxed text-dim">
        We could not load this page. Your account and messages are not affected.
        Wait a moment, then try again.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="self-start rounded-lg border border-line px-4 py-2 text-sm transition hover:bg-raised"
      >
        Try again
      </button>
    </main>
  )
}
