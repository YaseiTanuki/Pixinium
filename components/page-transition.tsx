'use client'

import type { ComponentProps } from 'react'

// Route loading.tsx owns full-page skeletons. Query loading stays in results.
export function PageTransition({ className = '', children, loading = false, ...props }: ComponentProps<'main'> & { loading?: boolean }) {
  return <main {...props} className={`page-surface ${className}`} data-route-skeleton={loading || undefined}>
      {children}
    </main>
}
