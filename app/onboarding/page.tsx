import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { OnboardingForm } from './OnboardingForm'

export default async function Onboarding() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) redirect('/')

  // Already onboarded — don't let them claim a second username.
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', data.claims.sub as string)
    .maybeSingle()

  if (error) throw error
  if (profile) redirect('/r/general')

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-16">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Choose your username
        </h1>
        <p className="mt-2 text-sm text-dim">
          This is the only thing other students will see. Pick something that
          isn&apos;t recognisably you — not your roll number, not your initials.
          You cannot change it later.
        </p>
      </div>

      <OnboardingForm />

      <p className="text-xs leading-relaxed text-dim">
        By continuing you confirm you have read the{' '}
        <Link href="/privacy" className="text-brand underline underline-offset-4">
          privacy notice
        </Link>
        : messages are stored unencrypted and administrators can link a message
        to a college email when investigating a serious incident.
      </p>
    </main>
  )
}
