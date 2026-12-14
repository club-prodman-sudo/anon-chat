'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

const COLLEGE_DOMAIN =
  process.env.NEXT_PUBLIC_COLLEGE_DOMAIN ?? 'iimnagpur.ac.in'

export function AuthForm() {
  const router = useRouter()
  const supabase = createClient()

  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const address = email.trim().toLowerCase()

    // A friendly check only. The real restriction is the
    // enforce_allowed_email_domain trigger in the database, which anything in
    // the browser can bypass.
    if (!address.endsWith(`@${COLLEGE_DOMAIN}`)) {
      setError(`Use your college address ending in @${COLLEGE_DOMAIN}`)
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    setBusy(true)

    const { data, error: authError } = isSignUp
      ? await supabase.auth.signUp({ email: address, password })
      : await supabase.auth.signInWithPassword({ email: address, password })

    setBusy(false)

    if (authError) {
      // Supabase returns an identical message for a wrong password and for an
      // address that does not exist, which is what stops anyone probing who is
      // registered. Pass it through unchanged.
      setError(authError.message)
      return
    }

    if (!data.user) {
      setError('Something went wrong. Please try again.')
      return
    }

    // Signup should return a session immediately. It will not if "Confirm
    // email" is still on in the Supabase dashboard, and routing on without one
    // sends the student to /onboarding, which bounces them back here with no
    // explanation. Say something true instead of failing silently.
    if (!data.session) {
      setError(
        'Your account was created but could not be signed in. Check your college inbox for a confirmation link.'
      )
      return
    }

    // New accounts have no profile yet and need to pick a username.
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, banned_at')
      .eq('id', data.user.id)
      .maybeSingle()

    // A failed lookup is not a missing profile.
    if (profileError) {
      setError('Something went wrong. Please try again.')
      return
    }

    if (!profile) router.push('/onboarding')
    else if (profile.banned_at) router.push('/banned')
    else router.push('/r/general')
  }

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-4">
      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm text-dim">
          College email
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          placeholder={`you@${COLLEGE_DOMAIN}`}
          className="w-full rounded-lg border border-line bg-surface px-4 py-3
                     outline-none placeholder:text-dim focus:border-brand"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm text-dim">
          Password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={isSignUp ? 'new-password' : 'current-password'}
          placeholder="At least 8 characters"
          className="w-full rounded-lg border border-line bg-surface px-4 py-3
                     outline-none placeholder:text-dim focus:border-brand"
        />
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-brand px-4 py-3 font-medium text-ink
                   transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? 'Working…' : isSignUp ? 'Sign up' : 'Log in'}
      </button>

      <button
        type="button"
        onClick={() => {
          setIsSignUp(!isSignUp)
          setError(null)
        }}
        className="text-sm text-dim underline underline-offset-4 hover:text-text"
      >
        {isSignUp
          ? 'Already have an account? Log in'
          : 'New here? Create an account'}
      </button>
    </form>
  )
}
