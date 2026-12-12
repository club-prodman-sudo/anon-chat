'use client'

import { useActionState } from 'react'
import { claimUsername, type OnboardingState } from './actions'

const INITIAL: OnboardingState = { error: null }

export function OnboardingForm() {
  const [state, action, pending] = useActionState(claimUsername, INITIAL)

  return (
    <form action={action} className="flex flex-col gap-4">
      <div>
        <input
          name="username"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. quiet_panda"
          maxLength={20}
          className="w-full rounded-lg border border-line bg-surface px-4 py-3
                     outline-none placeholder:text-dim focus:border-brand"
        />
        <p className="mt-2 text-xs text-dim">
          3–20 characters. Letters, numbers and underscores only.
        </p>
      </div>

      <label className="flex items-start gap-3 text-sm text-dim">
        <input
          type="checkbox"
          name="acceptedPolicy"
          className="mt-1 size-4 accent-[var(--color-brand)]"
        />
        <span>
          I understand that this room is pseudonymous, not untraceable, and
          that administrators can link messages to my college account.
        </span>
      </label>

      {state.error && <p className="text-sm text-danger">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand px-4 py-3 font-medium text-ink
                   transition hover:opacity-90 disabled:opacity-50"
      >
        {pending ? 'Claiming…' : 'Enter the chat'}
      </button>
    </form>
  )
}
