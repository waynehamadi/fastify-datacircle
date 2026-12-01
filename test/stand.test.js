'use strict'

// The plugin in a Fastify instance, on a stand-in of the API (gzip, 4xx, 429, 5xx, a server that never answers).
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { after, before, test } = require('node:test')
const { gzipSync } = require('node:zlib')
const Fastify = require('fastify')
const fastifyDatacircle = require('..')
const { DatacircleClient, DatacircleError } = fastifyDatacircle

const seen = []
let tooMany = 0
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  seen.push({ path: url.pathname, query: url.search, gzip: /gzip/.test(req.headers['accept-encoding'] ?? ''), agent: req.headers['user-agent'] })
  const json = (status, body, headers = {}) => {
    let data = Buffer.from(JSON.stringify(body))
    if (/gzip/.test(req.headers['accept-encoding'] ?? '')) {
      data = gzipSync(data)
      headers['Content-Encoding'] = 'gzip'
    }
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers })
    res.end(data)
  }
  if (url.pathname === '/v1/apis') return json(200, [{ api: 'Employee email', slug: 'email-finder', plans: 3, providers: 2, sheetPage: null, bestPage: null, best: null }])
  if (url.pathname === '/v1/apis/nope/best') return json(404, { error: 'no API has the slug nope', slugs: ['email-finder'] })
  if (url.pathname === '/v1/apis/email-finder/best') return json(200, { api: 'Employee email', slug: 'email-finder', total: 3, plans: [{ provider: 'A', plan: 'B', rank: 1 }], q: url.search })
  if (url.pathname === '/v1/plans' && url.searchParams.get('limit') === '99') return json(400, { error: 'limit must be 1 or more and 50 or less' })
  if (url.pathname === '/v1/plans') return json(200, { total: 0, offset: 0, plans: [], q: url.search })
  if (url.pathname === '/v1/providers/once') {
    if (tooMany++ === 0) return json(429, { error: 'More than 60 calls in a minute' }, { 'Retry-After': '1' })
    return json(200, { provider: 'Once', slug: 'once', apis: [] })
  }
  if (url.pathname === '/v1/providers/always') return json(429, { error: 'More than 60 calls in a minute' }, { 'Retry-After': '1' })
  if (url.pathname === '/v1/providers/boom') return json(500, { error: 'internal' })
  if (url.pathname === '/v1/providers/html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<html>') }
  if (url.pathname === '/v1/providers/never') return // never answers
  if (url.pathname.startsWith('/v1/providers/')) return json(200, { provider: 'X', slug: decodeURIComponent(url.pathname.split('/')[3]), apis: [], q: url.search })
  json(404, { error: 'not found' })
})
let base
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}/v1`
})
after(() => server.closeAllConnections() || server.close())

async function app (options) {
  const fastify = Fastify({ logger: false })
  await fastify.register(fastifyDatacircle, options)
  fastify.get('/best/:slug', (request) => fastify.datacircle.bestPlans(request.params.slug, { limit: request.query.limit }))
  fastify.get('/plans', (request) => fastify.datacircle.searchPlans(request.query))
  fastify.get('/providers/:slug', (request) => fastify.datacircle.provider(request.params.slug))
  await fastify.ready()
  return fastify
}

test('the plugin: fastify.datacircle, each call, gzip asked and unpacked, the parameters sent', async () => {
  const fastify = await app({ baseURL: base + '/' })
  assert.ok(fastify.hasDecorator('datacircle'))
  assert.ok(fastify.datacircle instanceof DatacircleClient)
  const apis = await fastify.datacircle.listApis()
  assert.equal(apis[0].slug, 'email-finder')
  const last = seen.at(-1)
  assert.ok(last.gzip, 'asked for gzip')
  assert.match(last.agent, /^fastify-datacircle\/0\.1\.0$/)
  assert.equal((await fastify.datacircle.bestPlans('email-finder', { limit: 3 })).q, '?limit=3')
  assert.equal((await fastify.datacircle.bestPlans('email-finder')).q, '')
  assert.equal((await fastify.datacircle.searchPlans({ api: 'Employee email', query: 'bright data', sort: 'price', limit: 5, offset: 10 })).q,
    '?api=Employee+email&query=bright+data&sort=price&limit=5&offset=10')
  assert.equal((await fastify.datacircle.searchPlans()).q, '')
  assert.equal((await fastify.datacircle.provider('bright-data', { plans: 'best' })).q, '?plans=best')
  assert.equal((await fastify.datacircle.provider('a/b')).slug, 'a/b', 'the slug is sent encoded')
  // Through a route, as an app calls it.
  const res = await fastify.inject('/plans?query=bright%20data&limit=2')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().q, '?query=bright+data&limit=2')
  await fastify.close()
})

test('the API\'s 4xx: a DatacircleError with its status and words, a route answering as the API did', async () => {
  const fastify = await app({ baseURL: base })
  await assert.rejects(fastify.datacircle.bestPlans('nope'), (e) => {
    assert.ok(e instanceof DatacircleError)
    assert.equal(e.statusCode, 404)
    assert.equal(e.apiStatus, 404)
    assert.equal(e.code, 'DATACIRCLE_404')
    assert.equal(e.message, 'no API has the slug nope')
    assert.deepEqual(e.body.slugs, ['email-finder'])
    return true
  })
  const res = await fastify.inject('/best/nope')
  assert.equal(res.statusCode, 404)
  assert.deepEqual(res.json(), { statusCode: 404, code: 'DATACIRCLE_404', error: 'Not Found', message: 'no API has the slug nope' })
  const bad = await fastify.inject('/plans?limit=99')
  assert.equal(bad.statusCode, 400)
  assert.equal(bad.json().message, 'limit must be 1 or more and 50 or less')
  await fastify.close()
})

test('a 429 is waited for once, then given', async () => {
  const fastify = await app({ baseURL: base })
  const t0 = Date.now()
  assert.equal((await fastify.datacircle.provider('once')).provider, 'Once')
  assert.ok(Date.now() - t0 >= 900, 'waited for Retry-After')
  const res = await fastify.inject('/providers/always')
  assert.equal(res.statusCode, 429)
  assert.equal(res.json().message, 'More than 60 calls in a minute')
  await fastify.close()
})

test('a failed or missing answer: 502; a slow one past the timeout: 504; the caller\'s signal: its own reason', async () => {
  const fastify = await app({ baseURL: base, timeout: 500 })
  await assert.rejects(fastify.datacircle.provider('boom'), (e) => e instanceof DatacircleError && e.statusCode === 502 && e.apiStatus === 500)
  await assert.rejects(fastify.datacircle.provider('html'), (e) => e instanceof DatacircleError && e.statusCode === 502 && e.apiStatus === 200)
  await assert.rejects(fastify.datacircle.provider('never'), (e) => e instanceof DatacircleError && e.statusCode === 504 && /500 ms/.test(e.message))
  // The timeout cuts a 429's wait too.
  await assert.rejects(fastify.datacircle.provider('always'), (e) => e instanceof DatacircleError && e.statusCode === 504)
  const res = await fastify.inject('/providers/boom')
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().error, 'Bad Gateway')
  const controller = new AbortController()
  setTimeout(() => controller.abort(new Error('mine')), 100)
  await assert.rejects(fastify.datacircle.provider('never', { signal: controller.signal }), { message: 'mine' })
  await fastify.close()
  const down = await app({ baseURL: 'http://127.0.0.1:9/v1' })
  await assert.rejects(down.datacircle.listApis(), (e) => e instanceof DatacircleError && e.statusCode === 502 && e.apiStatus === undefined && e.cause !== undefined)
  await down.close()
})

test('the app\'s fetch; the decorator seen by every encapsulated context; one registration only', async () => {
  const called = []
  const fetch = (input, init) => { called.push(String(input)); return globalThis.fetch(input, init) }
  const fastify = Fastify({ logger: false })
  await fastify.register(fastifyDatacircle, { baseURL: base, fetch })
  let inner
  await fastify.register(async (child) => { inner = child.datacircle })
  await fastify.ready()
  assert.equal(inner, fastify.datacircle)
  await fastify.datacircle.listApis()
  assert.deepEqual(called, [base + '/apis'])
  await fastify.close()

  const twice = Fastify({ logger: false })
  twice.register(fastifyDatacircle)
  twice.register(fastifyDatacircle)
  await assert.rejects(twice.ready(), /datacircle/)
})

test('every way to import it: the function, .default, .fastifyDatacircle, the plugin name', () => {
  assert.equal(typeof fastifyDatacircle, 'function')
  assert.equal(fastifyDatacircle.default, fastifyDatacircle)
  assert.equal(fastifyDatacircle.fastifyDatacircle, fastifyDatacircle)
  assert.equal(fastifyDatacircle[Symbol.for('fastify.display-name')], 'fastify-datacircle')
  assert.equal(fastifyDatacircle[Symbol.for('plugin-meta')].fastify, '4.x || 5.x')
  assert.equal(new DatacircleClient() instanceof DatacircleClient, true)
})
