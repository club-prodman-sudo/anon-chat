import { z } from 'zod'

// The publishable key is public by design, so the REST API is callable
// directly and these rules are also enforced in Postgres (constraints plus
// the checks inside claim_username). Validating here too gives a good error
// message instead of a raw database exception.

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'At least 3 characters.')
  .max(20, 'At most 20 characters.')
  .regex(
    /^[A-Za-z0-9_]+$/,
    'Letters, numbers and underscores only — no spaces.'
  )

export const messageBodySchema = z
  .string()
  .trim()
  .min(1, 'Type something first.')
  .max(2000, 'Messages are limited to 2000 characters.')

export const onboardingSchema = z.object({
  username: usernameSchema,
  acceptedPolicy: z.literal(true, {
    message: 'You must accept the privacy notice to continue.',
  }),
})
