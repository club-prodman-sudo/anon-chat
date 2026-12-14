import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function Banned() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect('/')

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('username, banned_at, ban_reason')
    .eq('id', data.claims.sub as string)
    .maybeSingle()

  if (error) throw error
  // Not actually banned (or unbanned since) — send them back in.
  if (!profile?.banned_at) redirect('/r/general')

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 px-6">
      <h1 className="text-2xl font-semibold">Your access has been removed</h1>

      <div className="rounded-xl border border-line bg-surface p-5 text-sm">
        <p className="text-dim">Username</p>
        <p className="mt-1 font-medium">{profile.username}</p>

        <p className="mt-4 text-dim">Reason given</p>
        <p className="mt-1">{profile.ban_reason || 'No reason was recorded.'}</p>
      </div>

      <p className="text-sm leading-relaxed text-dim">
        Signing in again will not restore access — the ban applies to your
        college account, not your username. If you think this was a mistake,
        contact whoever runs this room and quote your username above.
      </p>

      <form action="/auth/signout" method="post">
        <button className="rounded-lg border border-line px-4 py-2 text-sm transition hover:bg-raised">
          Sign out
        </button>
      </form>
    </main>
  )
}
