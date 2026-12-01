'use strict'

// The plugin on the live API, https://api.datacircle.dev/v1: one real call of each method, and the API's own refusals.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const Fastify = require('fastify')
const fastifyDatacircle = require('..')
const { DatacircleError } = fastifyDatacircle

test('live: the four calls and two refusals', async () => {
  const fastify = Fastify({ logger: false })
  await fastify.register(fastifyDatacircle, { timeout: 60_000 })
  await fastify.ready()
  const dc = fastify.datacircle

  const apis = await dc.listApis()
  assert.ok(apis.length > 50 && apis.some((api) => api.slug === 'email-finder'))

  const best = await dc.bestPlans('email-finder', { limit: 3 })
  assert.equal(best.slug, 'email-finder')
  assert.equal(best.plans.length, 3)
  assert.equal(best.plans[0].rank, 1)
  assert.ok(best.plans[0].score > 0 && best.plans[0].page.startsWith('https://datacircle.dev/'))

  const found = await dc.searchPlans({ api: 'email-finder', query: 'hunter', sort: 'price', limit: 2 })
  assert.ok(found.total >= 1 && found.plans.length <= 2 && found.plans.every((plan) => /hunter/i.test(plan.provider + plan.plan)))

  const provider = await dc.provider('hunter', { plans: 'best' })
  assert.equal(provider.slug, 'hunter')
  assert.ok(provider.apis.length > 0 && provider.apis.every((api) => (api.plans ?? []).length <= 1 && api.planCount >= 1))
  const none = await dc.provider('hunter', { plans: 'none' })
  assert.ok(none.apis.every((api) => api.plans === undefined))

  await assert.rejects(dc.bestPlans('not-an-api'), (e) => e instanceof DatacircleError && e.statusCode === 404 && /no API has the slug/.test(e.message) && Array.isArray(e.body.slugs))
  await assert.rejects(dc.searchPlans({ limit: 99 }), (e) => e instanceof DatacircleError && e.statusCode === 400 && e.message === 'limit must be 1 or more and 50 or less')
  console.log(`live: ${apis.length} APIs; best for email-finder: ${best.plans[0].provider} ${best.plans[0].plan} ${best.plans[0].score}; hunter on ${provider.apis.length} APIs`)
  await fastify.close()
})
