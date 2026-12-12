'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { Profile } from '@/lib/types'

export function ModPanel({
  students,
  me,
}: {
  students: Profile[]
  me: Profile
}) {
  const supabase = createClient()
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const visible = students.filter((s) =>
    s.username.toLowerCase().includes(query.trim().toLowerCase())
  )

  async function ban(target: Profile) {
    const reason = window.prompt(`Why are you banning ${target.username}?`)
    if (reason === null) return
    if (!reason.trim()) {
      setError('A reason is required — it is shown to the student and logged.')
      return
    }

    setBusy(target.id)
    setError(null)
    const { error: rpcError } = await supabase.rpc('ban_user', {
      target_id: target.id,
      reason,
    })
    setBusy(null)

    if (rpcError) setError(rpcError.message)
    else router.refresh()
  }

  async function unban(target: Profile) {
    const reason = window.prompt(`Why are you unbanning ${target.username}?`) ?? ''
    setBusy(target.id)
    setError(null)
    const { error: rpcError } = await supabase.rpc('unban_user', {
      target_id: target.id,
      reason,
    })
    setBusy(null)

    if (rpcError) setError(rpcError.message)
    else router.refresh()
  }

  return (
    <section className="mt-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h2 className="text-sm font-medium text-dim">
          Students ({students.length})
        </h2>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search username"
          aria-label="Search students by username"
          className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm
                     outline-none placeholder:text-dim focus:border-brand sm:w-56"
        />
      </div>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line">
        {visible.length === 0 && (
          <li className="px-4 py-3 text-sm text-dim">No matches.</li>
        )}

        {visible.map((s) => (
          <li
            key={s.id}
            className="flex items-center justify-between gap-4 px-4 py-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {s.username}
                {s.id === me.id && (
                  <span className="ml-2 text-xs text-dim">(you)</span>
                )}
              </p>
              <p className="text-xs text-dim">
                {s.role}
                {s.banned_at && (
                  <span className="text-danger">
                    {' '}
                    · banned{s.ban_reason ? `: ${s.ban_reason}` : ''}
                  </span>
                )}
              </p>
            </div>

            {s.id !== me.id && (
              <button
                onClick={() => (s.banned_at ? unban(s) : ban(s))}
                disabled={busy === s.id}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs transition
                            disabled:opacity-50 ${
                              s.banned_at
                                ? 'border-line hover:bg-raised'
                                : 'border-danger text-danger hover:bg-danger/10'
                            }`}
              >
                {busy === s.id ? '…' : s.banned_at ? 'Unban' : 'Ban'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
