import 'server-only'
import { readDownloadSources, validateSourceLinks, type ExternalDownloadSource } from '@/lib/download-sources'

import { listManagedDownloadProviders } from './download-sources.service'
import { randomUUID } from 'node:crypto'
import { createDatabase } from '@/lib/database'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { hasPermission } from '@/lib/auth/permissions'
import { isAgentActor } from '@/lib/agent-identity'
import { authDiagnostic } from '@/lib/auth/errors'
import { contentUpdateSchema, type ContentResult } from '@/lib/admin/content'
import { replacementRoles, validateContentReplacement, type ExistingContentFile } from '@/lib/admin/content-replacement'
import { CONTENT_SCHEMAS, usesAutomaticFacts } from '@/lib/content-types'
import { parseCategoryMetadata } from '@/lib/entities/metadata'
import { itemStorageDirectory } from '@/lib/admin/storage-paths'
import { editableContentQuery, updateContentStatements, setContentStatusQuery } from '@/server/repositories/content-edit'
import { inspectContentFiles, finalizeContentFiles } from './content-files'
import { requirePrivateStorage, deleteStagingUploads, deleteStoredContent, deleteGeneratedPackFiles } from './storage.service'
import type { ContentActor } from './content-upload.service'

export type EditableContent = {
  noDirectDownload: boolean
  downloadSources?: ExternalDownloadSource[]
  id: string; title: string; summary: string; description: string; status: string; slug: string; category: string
  schemaKey: string; tags: string[]; facts: Array<{ key: string; label: string; value: string }>
  files: Array<ExistingContentFile & { label: string }>
}

export async function getEditableContentForActor(account: ContentActor | null, id: string): Promise<EditableContent | null> {
  if (!account || isAgentActor(account) || !hasPermission(account.role, 'admin:access') || !/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > BigInt('9223372036854775807')) return null
  const connection = process.env.CATALOG_ADMIN_DATABASE_URL
  if (!connection) return null
  const [row] = await createDatabase(connection).query(editableContentQuery, [id])
  if (!row) return null
  return { id: String(row.id), title: String(row.title), summary: String(row.summary), description: String(row.description),
    slug: String(row.slug), status: String(row.status), category: String(row.category), schemaKey: String(row.metadata_schema_key),
    downloadSources: readDownloadSources(row.download_sources), noDirectDownload: Boolean(row.no_direct_download),
    tags: row.tags as string[], facts: row.facts as EditableContent['facts'], files: row.files as EditableContent['files'] }
}

export async function updateContentForActor(account: ContentActor | null, input: unknown): Promise<ContentResult> {
  if (!account || isAgentActor(account) || !hasPermission(account.role, 'admin:access')) return { error: 'Admin access is required to edit content.' }
  const parsed = contentUpdateSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the content fields.' }
  const value = parsed.data
  if (BigInt(value.id) > BigInt('9223372036854775807')) return { error: 'Choose a valid content item.' }
  const connection = process.env.CATALOG_ADMIN_DATABASE_URL
  if (!connection) return { error: 'Content writing is not configured.' }
  const sql = createDatabase(connection)
  let pendingFiles: { directory: string; paths: string[] } | undefined
  let committed = false
  try {
    const [current] = await sql.query(editableContentQuery, [value.id])
    if (!current) return { error: 'Content no longer exists. Refresh the studio.' }
    if (value.downloadSources !== undefined) {
      const sourceError = validateSourceLinks(value.downloadSources, await listManagedDownloadProviders(), readDownloadSources(current.download_sources))
      if (sourceError) return { error: sourceError }
    }
    const schemaKey = String(current.metadata_schema_key)
    if (schemaKey === CONTENT_SCHEMAS.tool && (value.attachments?.length || value.downloadSources?.length)) return { error: 'Tool files and downloads are managed by their registered implementation.' }
    let files: Parameters<typeof updateContentStatements>[0]['files']
    if (value.attachments?.length) {
      const existing = current.files as EditableContent['files']
      const replacedRoles = replacementRoles(schemaKey, value.attachments)
      const fileError = validateContentReplacement(schemaKey, value.attachments, existing)
      if (fileError) return { error: fileError }
      const { bucket } = await requirePrivateStorage()
      const inspected = await inspectContentFiles(account.id, value.attachments)
      if ('error' in inspected) return { error: inspected.error }
      // Each replacement gets its own folder so generated names (thumbnail, pack.zip) never collide with the old files.
      const directory = itemStorageDirectory(String(current.category), value.id, randomUUID())
      const { finalized, musicMetadata } = await finalizeContentFiles(schemaKey, inspected.attachments, directory, true)
      pendingFiles = { directory, paths: finalized.map(asset => asset.path) }
      const metadata = schemaKey === CONTENT_SCHEMAS.asset
        ? parseCategoryMetadata(schemaKey, {})
        : musicMetadata
      files = { oldAssetIds: existing.filter(asset => replacedRoles.includes(asset.role)).map(asset => asset.assetId),
        replacedRoles, attachments: finalized, bucket, metadata }
    }
    const results = await sql.transaction(txn => updateContentStatements({
      actor: account.id, id: value.id, editFacts: !usesAutomaticFacts(schemaKey), files,
      text: { title: value.title, summary: value.summary, description: value.description, tags: value.tags, facts: value.facts,
        ...(value.noDirectDownload !== undefined ? { noDirectDownload: value.noDirectDownload } : {}),
        ...(value.downloadSources !== undefined ? { downloadSources: value.downloadSources } : {}) },
    }).map(([text, values]) => txn.query(text, values)))
    const [row] = results[results.length - 1] as Array<Record<string, unknown>>
    if (!row) return { error: 'Content was deleted or your admin access changed. Refresh the studio.' }
    committed = true
    let message = 'Content updated.'
    if (files && value.attachments?.length) {
      try { await deleteStagingUploads(value.attachments.map(asset => asset.path)) }
      catch (error) { console.error('[content.staging-cleanup]', authDiagnostic(error)) }
      const replaced = results[1] as Array<{ provider: string; bucket: string | null; object_path: string | null }>
      try { await deleteStoredContent(replaced) } catch (error) {
        console.error('[content.replace-storage]', authDiagnostic(error), { assets: replaced })
        message = 'Content updated, but some replaced files could not be removed from storage. Contact an administrator for cleanup.'
      }
    }
    try {
      for (const path of ['/', '/search', '/admin', '/profile', `/items/${row.category}/${row.slug}`]) revalidatePath(path)
    } catch (error) { console.error('[content.edit-revalidate]', authDiagnostic(error)) }
    return { id: String(row.id), slug: String(row.slug), category: String(row.category), status: String(row.status), message,
      ...(row.status === 'published' ? { href: `/items/${row.category}/${row.slug}` } : {}) }
  } catch (error) {
    console.error('[content.edit]', authDiagnostic(error))
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? 'Check the content fields.' }
    return { error: 'Content could not be updated. Your changes are preserved; please try again.' }
  } finally {
    if (pendingFiles && !committed) {
      // A transport failure can hide a successful commit; keep any objects the catalog already references.
      try {
        const linked = await sql.query('SELECT 1 FROM catalog.assets WHERE provider = $1 AND object_path = ANY($2::text[]) LIMIT 1', ['s3', pendingFiles.paths])
        if (!linked.length) await deleteGeneratedPackFiles(pendingFiles.directory, pendingFiles.paths)
      } catch (error) { console.error('[content.replace-cleanup]', authDiagnostic(error)) }
    }
  }
}

export async function setContentStatusForActor(account: ContentActor | null, input: unknown): Promise<ContentResult> {
  if (!account || isAgentActor(account) || !hasPermission(account.role, 'admin:access')) return { error: 'Admin access is required.' }
  const parsed = z.object({ id: z.string().regex(/^[1-9][0-9]{0,18}$/), status: z.enum(['draft', 'published']) }).safeParse(input)
  if (!parsed.success || BigInt(parsed.data.id) > BigInt('9223372036854775807')) return { error: 'Choose a valid item and status.' }
  if (!process.env.CATALOG_ADMIN_DATABASE_URL) return { error: 'Content writing is not configured.' }
  try {
    const [row] = await createDatabase(process.env.CATALOG_ADMIN_DATABASE_URL).query(setContentStatusQuery, [account.id, parsed.data.id, parsed.data.status])
    if (!row) return { error: 'Item unavailable, permissions changed, or an active category and cover image are required to publish.' }
    for (const path of ['/', '/search', '/admin', '/profile', '/sitemap.xml', `/items/${row.category}/${row.slug}`]) revalidatePath(path)
    return { id: String(row.id), status: String(row.status), message: row.status === 'published' ? 'Content published.' : 'Content moved to drafts.',
      ...(row.status === 'published' ? { href: `/items/${row.category}/${row.slug}` } : {}) }
  } catch (error) {
    console.error('[content.status]', authDiagnostic(error))
    return { error: authDiagnostic(error).code === '23514' ? 'This item is restricted and cannot be published. Review its takedown restriction first.' : 'Could not change publication status. Please retry.' }
  }
}
