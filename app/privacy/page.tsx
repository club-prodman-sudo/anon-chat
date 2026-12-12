import Link from 'next/link'

// This page is a shipping requirement, not polish. The whole design stores
// messages unencrypted so that serious incidents can be investigated, which
// means students must be told the truth about it before they type anything.
// Fill in the bracketed owners and timeframes before launch.
export default function Privacy() {
  const domain = process.env.NEXT_PUBLIC_COLLEGE_DOMAIN ?? 'the college domain'

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Link href="/" className="text-sm text-brand underline underline-offset-4">
        Back
      </Link>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight">
        Privacy notice
      </h1>
      <p className="mt-2 text-sm text-dim">
        Written to be read, not to be clicked past.
      </p>

      <div className="mt-8 space-y-8 text-sm leading-relaxed">
        <section>
          <h2 className="font-medium">The short version</h2>
          <p className="mt-2 text-dim">
            Other students never see your identity. Administrators can. This
            room is <strong className="text-text">pseudonymous</strong>, not
            anonymous. If you would be harmed by being identified, do not post
            it here.
          </p>
        </section>

        <section>
          <h2 className="font-medium">What is collected</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-dim">
            <li>
              Your college email address, from Google sign-in. Only {domain}{' '}
              accounts can join.
            </li>
            <li>The username you choose.</li>
            <li>Every message you send, with its time and room.</li>
            <li>Moderation actions taken against your account.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-medium">Who can see what</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-dim">
            <li>
              <span className="text-text">Other students:</span> your username
              and your messages. Nothing else.
            </li>
            <li>
              <span className="text-text">Moderators:</span> the same, plus the
              ability to remove messages and ban accounts. Moderators{' '}
              <strong className="text-text">cannot</strong> see email
              addresses — the app has no screen that shows them and stores no
              email anywhere it can read.
            </li>
            <li>
              <span className="text-text">Administrators:</span> can link a
              message to a college email by querying the database directly.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-medium">When identity is looked up</h2>
          <p className="mt-2 text-dim">
            Messages are not encrypted, so this is technically possible at any
            time. The commitment is that it is done only for: credible threats
            of violence or self-harm, targeted harassment or doxxing of a named
            person, or a formal legal or institutional requirement.
          </p>
          <p className="mt-2 text-dim">
            It is not done to find out who criticised a course, a company, the
            administration, or a member of staff.
          </p>
          <p className="mt-2 text-dim">
            Administrators who may perform a lookup:{' '}
            <strong className="text-text">[name them here]</strong>. Each
            lookup is recorded at{' '}
            <strong className="text-text">[say where]</strong>.
          </p>
        </section>

        <section>
          <h2 className="font-medium">How long it is kept</h2>
          <p className="mt-2 text-dim">
            Messages are kept for{' '}
            <strong className="text-text">[set a window, e.g. 90 days]</strong>{' '}
            and then permanently deleted. Moderation logs are kept for{' '}
            <strong className="text-text">[set a window]</strong>. Deleting
            your account removes your username and messages.
          </p>
        </section>

        <section>
          <h2 className="font-medium">What this is not</h2>
          <p className="mt-2 text-dim">
            It is not run by the institute, and it carries no official status.
            It is a student-run room. There is no end-to-end encryption, and
            you should assume a sufficiently determined administrator can read
            anything you post.
          </p>
        </section>

        <section>
          <h2 className="font-medium">Questions</h2>
          <p className="mt-2 text-dim">
            Contact <strong className="text-text">[add a contact]</strong>.
          </p>
        </section>
      </div>
    </main>
  )
}
