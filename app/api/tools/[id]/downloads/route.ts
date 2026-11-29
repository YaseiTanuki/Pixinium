import { createDatabase } from '@/lib/database'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > BigInt('9223372036854775807')) return NextResponse.json({ error: 'Invalid item.' }, { status: 400, headers })
  if (request.headers.get('origin') !== new URL(request.url).origin ||
    !['same-origin', null].includes(request.headers.get('sec-fetch-site')) ||
    request.headers.get('content-type')?.split(';')[0] !== 'application/json') return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
  if (Number(request.headers.get('content-length') || 0) > 300) return NextResponse.json({ error: 'Invalid event.' }, { status: 413, headers })
  let value: unknown
  try {
    const reader = request.body?.getReader()
    if (!reader) throw new Error()
    let text = ''; let bytes = 0; const decoder = new TextDecoder()
    try {
      for (;;) {
        const chunk = await reader.read(); if (chunk.done) break
        bytes += chunk.value.byteLength
        if (bytes > 300) { await reader.cancel(); throw new Error() }
        text += decoder.decode(chunk.value, { stream: true })
      }
      value = JSON.parse(text + decoder.decode())
    } finally { reader.releaseLock() }
  } catch { return NextResponse.json({ error: 'Invalid event.' }, { status: 400, headers }) }
  const body = value as { eventId?: unknown } | null
  if (!body || typeof body.eventId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.eventId)) return NextResponse.json({ error: 'Invalid event.' }, { status: 400, headers })
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: 'Metrics unavailable.' }, { status: 503, headers })
  try {
    const [row] = await createDatabase(process.env.DATABASE_URL).query('SELECT * FROM catalog.record_tool_download($1::bigint,$2::uuid)', [id, body.eventId])
    if (!row) return NextResponse.json({ error: 'Tool unavailable.' }, { status: 404, headers })
    return NextResponse.json({ downloadCount: Number(row.download_count) }, { headers })
  } catch { return NextResponse.json({ error: 'Metrics unavailable.' }, { status: 503, headers }) }
}
