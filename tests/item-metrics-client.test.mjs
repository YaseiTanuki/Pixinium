import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import { randomUUID } from 'node:crypto'

const require = createRequire(import.meta.url)
test('download reports reuse their token on transport retry and never send QR contents', async () => {
  const calls = []
  let failFirst = true
  const exports = {}
  const { outputText } = ts.transpileModule(readFileSync(new URL('../lib/catalog-metrics.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } })
  vm.runInNewContext(outputText, { exports, require: name => name === 'react' ? { useSyncExternalStore() {} } : require(name), crypto: { randomUUID }, fetch: async (url, options) => { calls.push({ url, ...JSON.parse(options.body) }); if (failFirst) { failFirst = false; throw new Error('Temporary transport failure') } return { ok: true, json: async () => ({ downloadCount: 9 }) } } })
  assert.equal(calls.length, 0, 'Loading the client must not record a download')
  await exports.recordToolDownload('54')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].eventId, calls[1].eventId)
  await exports.recordToolDownload('54')
  assert.notEqual(calls[1].eventId, calls[2].eventId)
  assert(calls.every(call => Object.keys(call).sort().join(',') === 'eventId,url'))
})
