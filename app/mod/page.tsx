import Link from 'next/link'
import { requireModerator } from '@/lib/auth'
import { stampFmt } from '@/lib/datetime'
import { ModPanel } from './ModPanel'
import type { Profile } from '@/lib/types'

type LogRow = {
  id: number
  action: string
  reason: string | null
  created_at: string
  actor_id: string
  target_user_id: string | null
}

export default async function ModPage() {
  const { supabase, profile } = await requireModerator()

  const { data: students, error: studentsError } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)
    .overrideTypes<Profile[], { merge: false }>()
  if (studentsError) throw studentsError

  const { data: log, error: logError } = await supabase
    .from('moderation_actions')
    .select('id, action, reason, created_at, actor_id, target_user_id')
    .order('created_at', { ascending: false })
    .limit(50)
    .overrideTypes<LogRow[], { merge: false }>()
  if (logError) throw logError

  const byId = new Map(students.map((s) => [s.id, s.username]))

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Moderation</h1>
        <Link
          href="/r/general"
          className="text-sm text-brand underline underline-offset-4"
        >
          Back to chat
        </Link>
      </div>

      {/* Stated plainly so moderators know the limit of their own powers and
          do not promise students something untrue. */}
      <p className="mt-3 rounded-lg border border-line bg-surface p-4 text-sm text-dim">
        You can remove messages and ban accounts. You cannot see any
        student&apos;s real identity — this panel shows usernames only, and no
        email address is stored anywhere the app can read. Every action you
        take is logged below with your name against it.
      </p>

      <ModPanel students={students} me={profile} />

      <section className="mt-10">
        <h2 className="text-sm font-medium text-dim">Recent actions</h2>
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line">
          {log.length === 0 && (
            <li className="px-4 py-3 text-sm text-dim">Nothing yet.</li>
          )}
          {log.map((row) => (
            <li key={row.id} className="px-4 py-3 text-sm">
              <span className="font-medium">
                {byId.get(row.actor_id) ?? 'someone'}
              </span>{' '}
              <span className="text-dim">{row.action.replace('_', ' ')}</span>
              {row.target_user_id && (
                <>
                  {' '}
                  <span className="font-medium">
                    {byId.get(row.target_user_id) ?? 'a user'}
                  </span>
                </>
              )}
              {row.reason && (
                <span className="text-dim"> — {row.reason}</span>
              )}
              <span className="ml-2 text-xs text-dim">
                {stampFmt.format(new Date(row.created_at))}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
