'use client'

import { useSyncExternalStore } from 'react'

const downloads = new Map<string, number>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export function useToolDownloadCount(itemId: string) {
  return useSyncExternalStore(subscribe, () => downloads.get(itemId), () => undefined)
}

/** Report only after the tool has successfully created and started downloading a file. */
export async function recordToolDownload(itemId: string): Promise<void> {
  const eventId = crypto.randomUUID()
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(`/api/tools/${itemId}/downloads`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId }), credentials: 'same-origin', cache: 'no-store', keepalive: true })
      if (!response.ok) { if (response.status >= 500) continue; return }
      const { downloadCount } = await response.json() as { downloadCount: number }
      if (!Number.isSafeInteger(downloadCount) || downloadCount < 0) return
      downloads.set(itemId, Math.max(downloads.get(itemId) ?? 0, downloadCount))
      listeners.forEach(listener => listener())
      return
    } catch { /* Retrying uses the same token; metrics must never block downloading. */ }
  }
}
