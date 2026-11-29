import Link from '@/components/navigation-link'
import { FolderHeart } from 'lucide-react'
import { ItemArtwork } from '@/components/catalog-card'
import { ItemCardStats } from '@/components/item-card-stats'
import { itemHref } from '@/lib/catalog'
import type { CatalogDetail } from '@/lib/entities/catalog'


export function AssetGrid({ items }: { items: CatalogDetail[] }) {
  return <div className="category-asset-grid">{items.map(item => <article className="asset-pack-card" key={item.item.id}>
    <div className="asset-pack-tab" aria-hidden="true"><FolderHeart size={14} /></div>
    <div className="asset-pack-sleeve">
      <div className="asset-pack-paper" aria-hidden="true" />
      <Link className="asset-folder-preview" href={itemHref(item)} aria-label={`View ${item.item.title}`}><ItemArtwork item={item} /></Link>
      <div className="asset-pack-copy">
        <div className="asset-pack-title-row"><h2><Link href={itemHref(item)} title={item.item.title}>{item.item.title}</Link></h2>
          <div className="asset-pack-stats"><ItemCardStats item={item} iconSize={13} /></div>
        </div>
      </div>
    </div>
  </article>)}</div>
}
