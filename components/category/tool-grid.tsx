import Link from '@/components/navigation-link'
import { ArrowUpRight, Wrench } from 'lucide-react'
import { categoryIcon } from '@/lib/category-icons'
import { TOOL_DEFINITIONS, isToolKey } from '@/lib/tools/registry'
import { itemHref } from '@/lib/catalog'
import type { CatalogDetail } from '@/lib/entities/catalog'
import styles from './tool-grid.module.css'

export function ToolGrid({ items }: { items: CatalogDetail[] }) {
  return <div className={styles.grid}>{items.map(item => {
    const Icon = item.toolKey && isToolKey(item.toolKey) ? categoryIcon(TOOL_DEFINITIONS[item.toolKey].icon) : Wrench
    return <Link href={itemHref(item)} key={item.item.id} className={styles.card}>
      <span className={styles.icon}><Icon size={32} aria-hidden="true" /></span>
      <h2>{item.item.title}<ArrowUpRight size={18} aria-hidden="true" /></h2>
      <p>{item.item.summary}</p><span className={styles.open}>Open tool <ArrowUpRight size={14} aria-hidden="true" /></span>
    </Link>
  })}</div>
}
