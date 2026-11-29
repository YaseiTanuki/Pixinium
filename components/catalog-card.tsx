'use client'



import Link from '@/components/navigation-link'
import { Gamepad2, Image as ImageIcon, Music2 } from 'lucide-react'
import { categoryHref, itemHref } from '@/lib/catalog'
import type { CatalogCard as Card } from '@/lib/entities/catalog'
import { categoryIcon } from '@/lib/category-icons'
import { CollectButton } from '@/components/collect-button'
import { ArtworkImage } from '@/components/artwork-image'
import { TOOL_DEFINITIONS, isToolKey } from '@/lib/tools/registry'
import { ItemCardStats } from '@/components/item-card-stats'

export function ItemArtwork({ item, naturalSize = false }: { item: Card; naturalSize?: boolean }) {
  const ToolIcon = categoryIcon(item.category.iconKey)
  const cover = item.cover ?? (item.toolKey && isToolKey(item.toolKey) ? TOOL_DEFINITIONS[item.toolKey].cover : null)
  const width = cover?.width && cover.width > 0 ? cover.width : 600
  const height = cover?.height && cover.height > 0 ? cover.height : 400
  return <div className="item-artwork" style={{ backgroundColor: item.item.accentColor, position: 'relative', aspectRatio: cover && naturalSize ? `${width} / ${height}` : undefined }}>
    {cover ? <ArtworkImage key={cover.url} cover={cover} title={item.item.title} /> : item.category.iconKey === 'wrench' ? <ToolIcon size={64} strokeWidth={1.25} aria-label={`${item.category.name} tool`} /> : item.category.artworkStyle === 'record' ? <div className="record-art" aria-hidden="true"><div className="record-disc"><span><Music2 size={25} /></span></div><span className="record-caption">PIXINIUM RECORDS / SIDE B</span></div> : <ImageIcon size={36} aria-label="No cover artwork" />}
  </div>
}

export function CatalogCard({ item, variant = 'compact' }: { item: Card; variant?: 'compact' | 'detailed' | 'cartridge' }) {
  const Icon = categoryIcon(item.category.iconKey)
  return <article className={`discovery-card discovery-card-${variant}`}>
    {variant === 'cartridge' && <div className="cartridge-shell-top" aria-hidden="true"><span className="cartridge-brand">pixinium<span>.</span></span><span className="cartridge-play"><Gamepad2 size={15} /> PLAY</span></div>}
    <div className={variant === 'cartridge' ? 'relative cartridge-label' : 'relative'}>
      <Link className="artwork-button" href={itemHref(item)} aria-label={`View ${item.item.title}`}><ItemArtwork item={item} naturalSize={variant !== 'cartridge'} /></Link>
      <Link href={categoryHref(item.category.slug)} className="card-category-chip" aria-label={item.category.name} title={item.category.name}><Icon size={15} aria-hidden="true" /></Link>
      <div className="discovery-card-overlay" style={variant === 'cartridge' ? { flexDirection: 'row', alignItems: 'center', gap: 4, padding: '40px 6px 4px' } : undefined}>
        <h3 style={variant === 'cartridge' ? { flex: 1, minWidth: 0, fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : undefined}><Link href={itemHref(item)} title={item.item.title}>{item.item.title}</Link></h3>
        {variant !== 'compact' && <div className="card-stats" style={variant === 'cartridge' ? { flex: 'none', gap: 3, fontSize: 10 } : undefined}>
          <ItemCardStats item={item} iconSize={variant === 'cartridge' ? 12 : 15} />
        </div>}
      </div>
      {variant === 'compact' && <CollectButton item={item} className="save-item" />}
    </div>
    {variant === 'cartridge' && <div className="cartridge-shell-bottom" aria-hidden="true"><span className="cartridge-grip" /><span className="cartridge-contacts">{Array.from({ length: 8 }, (_, index) => <i key={index} />)}</span><span className="cartridge-grip" /></div>}
  </article>
}
