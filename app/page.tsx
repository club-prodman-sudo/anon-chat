import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AuthForm } from '@/components/AuthForm'

export default async function Landing() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()

  // Already signed in? Skip the landing page.
  if (data?.claims) {
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', data.claims.sub as string)
      .maybeSingle()

    if (error) throw error
    redirect(profile ? '/r/general' : '/onboarding')
  }

  const domain = process.env.NEXT_PUBLIC_COLLEGE_DOMAIN ?? 'your college'

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-8 px-6 py-16">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          IIM Nagpur Anonymous Chat
        </h1>
        <p className="mt-3 text-dim">
          Talk to other students under a name you choose. Sign up with your
          college email — your real name is never shown to anyone.
        </p>
      </div>

      <AuthForm />

      {/* This block is a shipping requirement, not decoration. Students are
          told what is and is not private BEFORE they type anything. */}
      <section className="rounded-xl border border-line bg-surface p-5 text-sm leading-relaxed">
        <h2 className="font-medium text-text">Read this first</h2>
        <ul className="mt-3 space-y-2 text-dim">
          <li>
            <span className="text-text">Other students see only your username.</span>{' '}
            Not your name, not your email.
          </li>
          <li>
            <span className="text-text">Moderators cannot see who you are.</span>{' '}
            They can delete messages and ban accounts, but the system does not
            show them any student&apos;s email.
          </li>
          <li>
            <span className="text-text">
              Messages are stored unencrypted, and administrators can link a
              message to a college email.
            </span>{' '}
            This exists so threats, harassment and doxxing can be acted on. It
            means this room is pseudonymous, not truly anonymous — please do
            not treat it as untraceable.
          </li>
          <li>
            Only {domain} accounts can join.
          </li>
        </ul>
        <Link
          href="/privacy"
          className="mt-4 inline-block text-brand underline underline-offset-4"
        >
          Full privacy notice
        </Link>
      </section>
    </main>
  )
}
