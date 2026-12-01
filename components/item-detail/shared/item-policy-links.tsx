import Link from '@/components/navigation-link'

export function ItemPolicyLinks() {
  return <p className="detail-policy-note"><Link href="/policies/usage-rights">Check usage rights</Link><span aria-hidden="true"> · </span><Link href="/policies/contact#abuse-and-security-concerns">Report an issue</Link></p>
}
