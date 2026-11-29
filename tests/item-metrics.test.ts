import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { migrate } from '../scripts/migrations'

test('tool downloads deduplicate retries, retain views and collections, and protect action receipts', async () => {
  const db = new PGlite()
  try {
    await migrate({ query: async (sql, values) => values ? db.query(sql, values) : (await db.exec(sql)).at(-1) })
    const tool = (await db.query<{ id: string }>("SELECT id::text FROM catalog.items WHERE metadata->>'tool_key'='qr-code-generator'")).rows[0].id
    const media = (await db.query<{ id: string }>("INSERT INTO catalog.items(category_id,slug,title,status,published_at,view_count,download_count) SELECT id,'metrics-image','Metrics image','published',now(),17,5 FROM catalog.categories WHERE slug='images' RETURNING id::text")).rows[0].id
    await db.query('UPDATE catalog.items SET view_count=1402,download_count=7 WHERE id=$1', [tool])
    await db.exec(`CREATE ROLE metric_runtime NOSUPERUSER NOBYPASSRLS;
      GRANT USAGE ON SCHEMA catalog TO metric_runtime;
      GRANT SELECT ON ALL TABLES IN SCHEMA catalog TO metric_runtime;
      GRANT EXECUTE ON FUNCTION catalog.record_tool_download(bigint,uuid) TO metric_runtime;
      SET ROLE metric_runtime;`)
    const record = (id: string, token = randomUUID()) => db.query<{ download_count: string }>('SELECT * FROM catalog.record_tool_download($1,$2)', [id, token])
    const token = randomUUID()
    assert.deepEqual((await record(tool, token)).rows[0], { download_count: '8' })
    assert.deepEqual((await record(tool, token)).rows[0], { download_count: '8' })
    assert.equal((await record(tool)).rows[0].download_count, '9')
    assert.equal((await record(media)).rows.length, 0)
    assert.equal((await record('9223372036854775807')).rows.length, 0)
    assert.equal((await db.query('SELECT * FROM catalog.tool_download_receipts')).rows.length, 0)
    await assert.rejects(db.query('INSERT INTO catalog.tool_download_receipts(item_id,event_id) VALUES($1,$2)', [tool, randomUUID()]), /permission denied/)
    await db.exec('RESET ROLE')
    assert.equal((await db.query<{ view_count: string }>('SELECT view_count::text FROM catalog.items WHERE id=$1', [tool])).rows[0].view_count, '1402')
    assert.equal((await db.query<{ download_count: string }>('SELECT download_count::text FROM catalog.items WHERE id=$1', [media])).rows[0].download_count, '5')
    assert.equal((await db.query('SELECT * FROM catalog.collection_items')).rows.length, 0)
    await db.query("UPDATE catalog.items SET status='archived' WHERE id=$1", [tool])
    assert.equal((await record(tool)).rows.length, 0)
    await db.query("UPDATE catalog.items SET status='published' WHERE id=$1", [tool])
    await db.exec("UPDATE catalog.categories SET is_active=false WHERE metadata_schema_key='tools.v1'")
    assert.equal((await record(tool)).rows.length, 0)
  } finally { await db.close() }
})
