'use client'

import { Download, Eye } from 'lucide-react'
import type { CatalogCard } from '@/lib/entities/catalog'
import { useToolDownloadCount } from '@/lib/catalog-metrics'
import { CollectButton } from './collect-button'

const countFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })
export function ItemCardStats({ item, iconSize = 15, labelClassName }: { item: CatalogCard; iconSize?: number; labelClassName?: string }) {
  const observed = useToolDownloadCount(item.item.id)
  const views = item.viewCount ?? 0
  const downloads = observed === undefined ? item.downloadCount : Math.max(observed, item.downloadCount ?? 0)
  const tool = Boolean(item.toolKey)
  return <>
    <span title="Views" aria-label={views === undefined ? 'Views unavailable' : `${views} views`}><Eye size={iconSize} aria-hidden="true" />{views === undefined ? '—' : countFormat.format(views)}{labelClassName && <span className={labelClassName}> views</span>}</span>
    <CollectButton item={item} showCount />
    <span title={tool ? 'Successful download actions; a batch ZIP counts once' : 'Downloads'} aria-label={downloads === undefined ? 'Downloads unavailable' : `${downloads} downloads`}><Download size={iconSize} aria-hidden="true" />{downloads === undefined ? '—' : countFormat.format(downloads)}{labelClassName && <span className={labelClassName}> downloads</span>}</span>
  </>
}
