// The types as an app's TypeScript sees them: tsc -p test/tsconfig.json fails on any line that doesn't hold.
import Fastify from 'fastify'
import fastifyDatacircle, { DatacircleError, fastifyDatacircle as named } from '..'
import type { Api, BestPlans, PlanSearch, Provider, FastifyDatacircleOptions } from '..'

const app = Fastify()
app.register(fastifyDatacircle)
app.register(named, { timeout: 10_000, baseURL: 'https://api.datacircle.dev/v1', fetch: globalThis.fetch })
// @ts-expect-error: no such option
app.register(fastifyDatacircle, { key: 'x' })
// @ts-expect-error: a timeout is a number
const wrong: FastifyDatacircleOptions = { timeout: '10' }

app.get<{ Params: { slug: string } }>('/best/:slug', async (request) => {
  const best: BestPlans = await app.datacircle.bestPlans(request.params.slug, { limit: 3 })
  const score: number | null = best.plans[0].score
  return { best, score }
})
app.get('/apis', async function () {
  const apis: Api[] = await this.datacircle.listApis()
  return apis.map((api) => api.best?.provider ?? null)
})
async function rest () {
  const found: PlanSearch = await app.datacircle.searchPlans({ query: 'bright data', sort: 'price', limit: 5 })
  // @ts-expect-error: no such sort
  await app.datacircle.searchPlans({ sort: 'cheapest' })
  const provider: Provider = await app.datacircle.provider('hunter', { plans: 'best' })
  // @ts-expect-error: no such plans
  await app.datacircle.provider('hunter', { plans: 'some' })
  try {
    await app.datacircle.bestPlans('nope')
  } catch (error) {
    if (error instanceof DatacircleError) {
      const status: number = error.statusCode
      const code: string = error.code
      return { status, code, body: error.body, apiStatus: error.apiStatus, found, provider }
    }
  }
}
void rest
void wrong
