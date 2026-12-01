# fastify-datacircle

Find the best GTM APIs. We benchmark all the GTM APIs and we put the results on our website. GTM means go-to-market. GTM APIs are the APIs sales and marketing teams use.

Our website: https://datacircle.dev

This package is a Fastify plugin. The plugin adds a `fastify.datacircle` object to your app. `fastify.datacircle` calls Datacircle's open API at https://api.datacircle.dev/v1. You need no key and no account.

| Method | What the method gives | Call |
| --- | --- | --- |
| `listApis()` | Every GTM API on Datacircle, with the API's slug, number of plans, number of providers and best plan | `GET /apis` |
| `bestPlans(slug, { limit })` | One API's plans, best score out of 100 first. Each plan comes with a rank and a price per 1,000 calls | `GET /apis/{slug}/best` |
| `searchPlans({ api, query, sort, limit, offset })` | Plans that match a provider or plan name, on all APIs or on one API. You can sort them by score, provider or price | `GET /plans` |
| `provider(slug, { plans })` | The APIs a provider sells, and the provider's rank on each API | `GET /providers/{slug}` |

Each method gives the API's answer as typed objects. The plugin works on Fastify 4 and 5, with Node 20 or later.

## Install

```bash
npm install fastify-datacircle
```

## Register the plugin

```js
const fastify = require('fastify')()

fastify.register(require('fastify-datacircle'))

fastify.get('/best/:slug', (request) => {
  return fastify.datacircle.bestPlans(request.params.slug, { limit: 3 })
})

fastify.listen({ port: 3000 })
```

`GET /best/email-finder` answers with the three best plans to find a person's work email. Each plan has a rank, a provider, a score, a price per 1,000 emails and a page on datacircle.dev.

With ES modules or TypeScript:

```ts
import Fastify from 'fastify'
import fastifyDatacircle from 'fastify-datacircle'

const fastify = Fastify()
await fastify.register(fastifyDatacircle)

const { plans } = await fastify.datacircle.searchPlans({ query: 'bright data', sort: 'price', limit: 5 })
```

We wrap the plugin in `fastify-plugin`. Every route and plugin of your app can then use `fastify.datacircle`. In TypeScript, import the package to get the types of `fastify.datacircle`.

## Errors

A call that fails throws a `DatacircleError`. A `DatacircleError` has a `statusCode` and a `code`, as Fastify's errors have. A route that throws the error answers with the API's status and message:

```json
{ "statusCode": 404, "code": "DATACIRCLE_404", "error": "Not Found", "message": "no API has the slug bright-data" }
```

| Case | Status |
| --- | --- |
| The API refuses the call, like an unknown slug or a limit over 50 | The API's own 400 or 404 |
| More than 60 calls in a minute from your server | 429, after one retry at the API's wait time |
| The API fails or can't be reached | 502 |
| No answer within `timeout` | 504 |

`error.apiStatus` is the API's status. `error.body` is the API's answer. On an unknown slug, `error.body` holds the list of every API slug.

## Options

```js
fastify.register(require('fastify-datacircle'), {
  timeout: 10_000, // milliseconds per call, the wait on a 429 too
  fetch: myFetch, // your own fetch, for a proxy or a test
  baseURL: 'https://api.datacircle.dev/v1'
})
```

Each method takes `{ signal }`, an `AbortSignal`, to stop the call.

To call the API outside Fastify, use the client alone:

```js
import { DatacircleClient } from 'fastify-datacircle'

const datacircle = new DatacircleClient({ timeout: 10_000 })
const apis = await datacircle.listApis()
```

## Ask for less

`provider(slug)` gives every plan of the provider on each API. For a big provider, the answer is many megabytes. Pass `{ plans: 'best' }` to get the provider's best plan on each API. Pass `{ plans: 'none' }` to get the ranks alone.

## Links

- Datacircle: https://datacircle.dev
- The API's spec: https://api.datacircle.dev/v1/openapi.json
- The meaning of each key in a plan: https://datacircle.dev/fields

## License

MIT
