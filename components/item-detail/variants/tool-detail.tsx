import { notFound } from 'next/navigation'
import type { ComponentType } from 'react'
import type { CatalogDetail } from '@/lib/entities/catalog'
import { isToolKey, type ToolKey } from '@/lib/tools/registry'
import { QrGenerator } from '@/components/tools/qr/qr-generator'

const toolPages = { 'qr-code-generator': QrGenerator } satisfies Record<ToolKey, ComponentType<{ itemId: string }>>

export function ToolDetail({ item }: { item: CatalogDetail }) {
  if (!item.toolKey || !isToolKey(item.toolKey)) notFound()
  const Tool = toolPages[item.toolKey]
  return <Tool itemId={item.item.id} />
}
