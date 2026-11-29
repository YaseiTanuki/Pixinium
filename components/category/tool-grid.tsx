import Link from '@/components/navigation-link'
import { ArrowUpRight } from 'lucide-react'
import { ItemArtwork } from '@/components/catalog-card'
import { ItemCardStats } from '@/components/item-card-stats'
import { itemHref } from '@/lib/catalog'
import type { CatalogDetail } from '@/lib/entities/catalog'
import styles from './tool-grid.module.css'

export function ToolGrid({ items }: { items: CatalogDetail[] }) {
  return <div className={styles.grid}>{items.map(item => {
    return <article key={item.item.id} className={styles.card}>
      <Link className={styles.artwork} href={itemHref(item)} aria-label={`Open ${item.item.title}`}><ItemArtwork item={item} naturalSize /></Link>
      <div className={styles.copy}><h2><Link href={itemHref(item)}>{item.item.title}<ArrowUpRight size={18} aria-hidden="true" /></Link></h2>
        <p>{item.item.summary}</p><div className={styles.stats}><ItemCardStats item={item} /></div>
        <Link className={styles.open} href={itemHref(item)}>Open tool <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </div>
    </article>
  })}</div>
}
