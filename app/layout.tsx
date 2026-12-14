import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'IIM Nagpur Anonymous Chat',
  description: 'A pseudonymous chat room for IIM Nagpur students.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    // `dark` is required, not cosmetic. shadcn's installer added
    // `@custom-variant dark (&:is(.dark *))` to globals.css, so every
    // `dark:` utility in the coss components — 35 of them across 11 files —
    // only applies inside a `.dark` ancestor. Without this class they would
    // render their light treatment on a near-black page, and
    // --destructive-foreground would resolve to the light red-700.
    // The app has no light mode; this is permanent, not a toggle.
    <html lang="en" className="dark">
      <body className="min-h-full">
        {/* Base UI portals its popups to the end of <body>. Isolating the app
            in its own stacking context keeps every popup above it, whatever
            z-index the page uses. */}
        <div className="isolate">{children}</div>
      </body>
    </html>
  )
}
