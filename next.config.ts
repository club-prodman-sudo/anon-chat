import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // cacheComponents and partialPrefetching are on by default in the Next 16
  // scaffold. They are switched off here deliberately: every page in this app
  // is per-student and cookie-dependent, so there is nothing worth caching,
  // and the caching model would mostly generate Suspense-boundary errors
  // around auth reads. Revisit if public pages are added later.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig
