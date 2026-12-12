import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/lib/types'

// The membership gate, called at the top of every signed-in page.
//
// It lives here rather than in proxy.ts on purpose: the proxy runs on every
// single request, including static assets, and a database round trip there
// would be paid constantly. Here it is paid once per page render.
//
// Note this is defence in depth, not the security boundary. Even if a page
// forgot to call it, RLS would still return no rows to a banned or
// profile-less user. This exists to produce a sensible redirect rather than
// an empty screen.
export async function requireActiveProfile() {
  const supabase = await createClient()

  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect('/')

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.claims.sub as string)
    .maybeSingle<Profile>()

  if (!profile) redirect('/onboarding')
  if (profile.banned_at) redirect('/banned')

  return { supabase, profile }
}

export async function requireModerator() {
  const { supabase, profile } = await requireActiveProfile()
  if (profile.role !== 'moderator' && profile.role !== 'admin') {
    redirect('/r/general')
  }
  return { supabase, profile }
}
