import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { readMigrations } from '../scripts/migrations'
import { QR_PAYLOADS, buildQrPayload, batchPayloads, MAX_QR_BYTES } from '../lib/tools/qr/payloads'
import { DEFAULT_QR_DESIGN, designContrast, escapeSvgText } from '../lib/tools/qr/design'
import { parseCategoryMetadata } from '../lib/entities/metadata'
import { cardsQuery } from '../server/repositories/catalog.queries'
import { contentKind } from '../lib/content-types'

test('QR content encoders preserve protocol delimiters and Unicode without record injection', () => {
  assert.equal(buildQrPayload('url', { url: 'example.com/a?q=hello&x=2' }), 'https://example.com/a?q=hello&x=2')
  assert.equal(buildQrPayload('text', { text: 'Xin chào 🌷' }), 'Xin chào 🌷')
  assert.equal(buildQrPayload('wifi', { ssid: 'Cafe;name', password: 'a:b\\c', hidden: 'Yes' }), 'WIFI:T:WPA;S:Cafe\\;name;P:a\\:b\\\\c;H:true;;')
  assert.equal(buildQrPayload('wifi', { ssid: 'Guest', security: 'nopass' }), 'WIFI:T:nopass;S:Guest;P:;H:false;;')
  const contact = buildQrPayload('contact', { first: 'An', last: 'Nguyễn;X', company: 'A\r\nEND:VCARD' })
  assert(contact.includes('N:Nguyễn\\;X;An;;;'))
  assert(contact.includes('ORG:A\\nEND:VCARD'))
  assert.equal(contact.match(/\r\nEND:VCARD/g)?.length, 1)
  const email = buildQrPayload('email', { email: 'hello@example.com', subject: 'A & B', message: 'One\nTwo' })
  assert.equal(email, 'mailto:hello@example.com?subject=A%20%26%20B&body=One%0ATwo')
  assert.equal(buildQrPayload('sms', { phone: '+66 81 234 5678', message: 'hi & bye' }), 'sms:+66812345678?body=hi%20%26%20bye')
  assert.equal(buildQrPayload('whatsapp', { phone: '+66 81 234 5678' }), 'https://wa.me/66812345678')
  assert.equal(buildQrPayload('location', { latitude: '0', longitude: '180' }), 'geo:0,180')
  assert.equal(buildQrPayload('upi', { payee: 'shop@bank', amount: '12.5', note: 'A & B' }), 'upi://pay?pa=shop%40bank&cu=INR&tn=A+%26+B&am=12.50')
})

test('all QR content types have an encoder and form fields; invalid and oversized content is rejected', () => {
  for (const definition of Object.values(QR_PAYLOADS)) { assert(definition.fields.length); assert.equal(typeof definition.encode, 'function') }
  for (const input of ['javascript:alert(1)', 'https://user:password@example.com', 'data:text/html,hello']) assert.throws(() => buildQrPayload('url', { url: input }))
  assert.throws(() => buildQrPayload('phone', { phone: '+12;ext=123' }))
  assert.throws(() => buildQrPayload('location', { latitude: '91', longitude: '0' }))
  assert.throws(() => buildQrPayload('upi', { payee: 'shop@bank', amount: '-2' }))
  assert.throws(() => buildQrPayload('event', { title: 'Hi', start: '2026-11-30T12:00', end: '2026-11-30T11:00' }))
  const event = buildQrPayload('event', { title: 'Meetup\nBEGIN:VEVENT', start: '2026-11-30T12:00', end: '2026-11-30T13:00' })
  assert.equal(event.match(/\r\nBEGIN:VEVENT/g)?.length, 1)
  assert(event.includes('SUMMARY:Meetup\\nBEGIN:VEVENT'))
  assert.throws(() => buildQrPayload('text', { text: '界'.repeat(Math.floor(MAX_QR_BYTES / 3) + 1) }))
  assert.deepEqual(batchPayloads('Hello\r\n\n World '), ['Hello', 'World'])
  assert.throws(() => batchPayloads('a\n'.repeat(51)))
  assert.throws(() => batchPayloads('   '))
  assert(designContrast(DEFAULT_QR_DESIGN) > 4.5)
  assert.equal(escapeSvgText('<script>&"\''), '&lt;script&gt;&amp;&quot;&apos;')
})

test('tool registration uses stable metadata keys and fails closed for unknown code', () => {
  assert.equal(contentKind('tools.v1'), 'tool')
  assert.deepEqual(parseCategoryMetadata('tools.v1', { tool_key: 'qr-code-generator' }), { tool_key: 'qr-code-generator' })
  for (const key of ['toString', '__proto__', 'https://evil.example/script.js']) assert.throws(() => parseCategoryMetadata('tools.v1', { tool_key: key }))
  assert.throws(() => parseCategoryMetadata('tools.v1', { tool_key: 'qr-code-generator', script: 'anything' }))
})

test('Tools migration creates one discoverable QR item, preserves media, and is replay safe', async () => {
  const db = new PGlite()
  try {
    const migrations = await readMigrations()
    for (const m of migrations.filter(m => m.name < '0029')) await db.exec(`BEGIN;\n${m.sql}\nCOMMIT;`)
    const before = (await db.query('SELECT row_to_json(c)::text AS row FROM catalog.categories c ORDER BY id')).rows
    const migration = await readFile('db/migrations/0029_tools_qr_generator.sql', 'utf8')
    for (let i = 0; i < 2; i++) await db.exec(`BEGIN;\n${migration}\nCOMMIT;`)
    assert.deepEqual((await db.query("SELECT row_to_json(c)::text AS row FROM catalog.categories c WHERE slug<>'tools' ORDER BY id")).rows, before)
    const tools = (await db.query<{ tool_key: string; assets: unknown[] }>(cardsQuery, ['tools', null, null])).rows
    assert.equal(tools.length, 1)
    assert.equal(tools[0].tool_key, 'qr-code-generator')
    assert.deepEqual(tools[0].assets, [])
    assert.equal((await db.query("SELECT * FROM catalog.items WHERE status<>'published'")).rows.length, 0)
    await db.exec("UPDATE catalog.items SET slug='renamed-qr' WHERE metadata->>'tool_key'='qr-code-generator'")
    assert.equal((await db.query<{ tool_key: string }>(cardsQuery, ['tools', 'renamed-qr', null])).rows[0].tool_key, 'qr-code-generator')
  } finally { await db.close() }
})
