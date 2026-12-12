'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { onboardingSchema } from '@/lib/validation'

export type OnboardingState = { error: string | null }

export async function claimUsername(
  _prev: OnboardingState,
  formData: FormData
): Promise<OnboardingState> {
  const parsed = onboardingSchema.safeParse({
    username: formData.get('username'),
    acceptedPolicy: formData.get('acceptedPolicy') === 'on',
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Check your details.' }
  }

  const supabase = await createClient()
  const { data: claims } = await supabase.auth.getClaims()
  if (!claims?.claims) redirect('/')

  // claim_username re-validates everything server-side: the email domain, the
  // format, the reserved list and uniqueness. This action's validation is for
  // error messages, not for security.
  const { error } = await supabase.rpc('claim_username', {
    desired_username: parsed.data.username,
  })

  if (error) return { error: error.message }

  redirect('/r/general')
}
