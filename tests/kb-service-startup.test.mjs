import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { atomic } from '../packages/kb-service/io.js'
import { startClipper } from '../packages/kb-service/clipper.js'

test('atomic retries while a Windows reader briefly holds the destination handle', async () => {
  const parent = path.resolve('.test-runs')
  await mkdir(parent, { recursive: true })
  const dir = await mkdtemp(path.join(parent, 'atomic-ready-'))
  try {
    const file = path.join(dir, 'ready.json')
    await writeFile(file, JSON.stringify({ ready: false }))
    const handle = await open(file, 'r')
    const release = new Promise(resolve => setTimeout(() => {
      handle.close().then(() => resolve(), () => resolve())
    }, 250))
    await Promise.all([release, atomic(file, { ready: true })])
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { ready: true })
    assert.deepEqual(await readdir(dir), ['ready.json'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('clipper falls back to an ephemeral loopback port when the recorded port is unavailable', async () => {
  const parent = path.resolve('.test-runs')
  await mkdir(parent, { recursive: true })
  const dir = await mkdtemp(path.join(parent, 'clipper-port-'))
  const blocker = createServer()
  let clipper
  try {
    blocker.listen(0, '127.0.0.1')
    await once(blocker, 'listening')
    const port = blocker.address().port
    await writeFile(path.join(dir, 'clipper-endpoint.json'), JSON.stringify({ port, endpoint: `http://127.0.0.1:${port}` }))
    clipper = await startClipper({ privateDir: dir, dispatch: async () => ({}) })
    assert.notEqual(clipper.endpoint, `http://127.0.0.1:${port}`)
    const saved = JSON.parse(await readFile(path.join(dir, 'clipper-endpoint.json'), 'utf8'))
    assert.equal(saved.endpoint, clipper.endpoint)
    assert.notEqual(saved.port, port)
  } finally {
    await clipper?.close().catch(() => {})
    await new Promise(resolve => blocker.close(resolve))
    await rm(dir, { recursive: true, force: true })
  }
})
