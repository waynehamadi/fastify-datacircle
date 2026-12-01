// The answers of Datacircle's open API, as its spec gives them: https://api.datacircle.dev/v1/openapi.json
// What each key of a plan means: https://datacircle.dev/fields

import type { FastifyPluginAsync } from 'fastify'

declare module 'fastify' {
  interface FastifyInstance {
    /** The four calls of Datacircle's open API, https://api.datacircle.dev/v1. */
    datacircle: fastifyDatacircle.DatacircleClient
  }
}

type FastifyDatacircle = FastifyPluginAsync<fastifyDatacircle.FastifyDatacircleOptions>

declare namespace fastifyDatacircle {
  /** Where the client calls. Left out, it calls https://api.datacircle.dev/v1 with Node's fetch. */
  export interface FastifyDatacircleOptions {
    /** The API's address, https://api.datacircle.dev/v1 when left out. */
    baseURL?: string
    /** The fetch the client uses (a proxy, a test). Node's fetch when left out. */
    fetch?: typeof globalThis.fetch
    /** Milliseconds a call may take, its wait on a 429 too, before it fails with a 504. No limit when left out. */
    timeout?: number
  }

  /** What each call takes beside its own options. */
  export interface CallOptions {
    /** Stops the call, as a client's cancel or your own timeout would. */
    signal?: AbortSignal
  }

  export interface BestPlansOptions extends CallOptions {
    /** How many plans to give, 1 to 50. 10 when left out. */
    limit?: number
  }

  export interface SearchPlansOptions extends CallOptions {
    /** The API, its name or its slug as listApis() gives them. Every API when left out. */
    api?: string
    /** Words that must all appear in the provider's or plan's name, ignoring case and accents. */
    query?: string
    sort?: PlanSort
    /** How many plans to give, 1 to 50. 10 when left out. */
    limit?: number
    /** How many found plans to skip first. */
    offset?: number
  }

  export interface ProviderOptions extends CallOptions {
    /** Which of its plans each API gives: all (the default), best (its best alone) or none. */
    plans?: ProviderPlans
  }

  /**
   * The four calls of Datacircle's open API, https://api.datacircle.dev/v1. No key. Each gives the API's answer as it is,
   * typed; a call that fails throws a DatacircleError in the API's words.
   */
  export class DatacircleClient {
    constructor (options?: FastifyDatacircleOptions)
    /** GET /apis: every API on the sheet, in its order, with its slug, its counts and its best plan. */
    listApis (options?: CallOptions): Promise<Api[]>
    /** GET /apis/{slug}/best: the API's plans, best first by score, each with its rank. */
    bestPlans (slug: string, options?: BestPlansOptions): Promise<BestPlans>
    /** GET /plans: every plan, or an API's, or those whose provider or plan name holds every word of query. */
    searchPlans (options?: SearchPlansOptions): Promise<PlanSearch>
    /** GET /providers/{slug}: one provider on each API it sells, with its rank there. */
    provider (slug: string, options?: ProviderOptions): Promise<Provider>
  }

  /**
   * A call that failed, as Fastify's errors are: a route that throws it answers with its statusCode and the API's own
   * words. An API that fails or can't be reached is a 502, one that doesn't answer within the plugin's timeout a 504.
   */
  export class DatacircleError extends Error {
    constructor (message: string, statusCode: number, apiStatus?: number, body?: Record<string, unknown>, cause?: unknown)
    name: 'DatacircleError'
    /** DATACIRCLE_ and the status: DATACIRCLE_404, DATACIRCLE_502. */
    code: string
    /** The status a route that throws the error answers with: the API's own 400, 404 or 429, else 502 or 504. */
    statusCode: number
    /** The API's status, undefined when it didn't answer. */
    apiStatus?: number
    /** The API's JSON answer, like {error, slugs} for an unknown API. */
    body?: Record<string, unknown>
  }

  /** The API's address. */
  export const BASE_URL: string
  /** This package's version, sent in each call's User-Agent. */
  export const VERSION: string

  /** An API's best plan, as GET /apis gives it. */
  export interface BestPlan {
    provider: string
    plan: string
    score: number
    /** The plan's price of 1,000 items in dollars. */
    perThousand: number | null
  }

  /** An API on the sheet: GET /apis gives every one, in the sheet's order. */
  export interface Api {
    /** The API's name, like Employee email. */
    api: string
    /** The API's slug, like email-finder: bestPlans() and searchPlans() take it. */
    slug: string
    /** How many plans it has. */
    plans: number
    /** How many providers sell it. */
    providers: number
    /** The API's sheet on datacircle.dev, its plans and their prices. */
    sheetPage: string | null
    /** The API's best page on datacircle.dev, which ranks its providers. Null where it has none. */
    bestPage: string | null
    best: BestPlan | null
  }

  /** A plan: about 90 keys, the main ones typed here. Every key: https://datacircle.dev/fields */
  export interface Plan {
    /** Who sells the endpoint. */
    provider: string
    /** The API's name, like Employee email. */
    api: string
    /** The plan's name. */
    plan: string
    /** Its rank on the API's best page, best first. Null where it has none. */
    rank?: number | null
    /** Our score out of 100. Null for a plan we haven't tested. */
    score: number | null
    /** The plan's price of 1,000 items in dollars. */
    perThousand: number | null
    /** What 1,000 calls that find nothing cost, in dollars. */
    notFoundPerThousand: number | null
    /** The plan's whole price, in its currency. */
    pay: number | null
    currency: string
    billing: string
    units: number | null
    unit: string
    strengths: string[]
    /** How long a call took, in milliseconds. */
    latencyMs: number | null
    website: string
    pricingPage: string
    docs: string
    /** The plan's page on datacircle.dev. */
    page: string
    [key: string]: unknown
  }

  /** GET /apis/{slug}/best: an API's plans, best first. */
  export interface BestPlans {
    api: string
    slug: string
    sheetPage: string | null
    bestPage: string | null
    /** How many plans the API has. */
    total: number
    plans: Plan[]
  }

  /** GET /plans: the plans found. */
  export interface PlanSearch {
    /** How many plans were found. */
    total: number
    /** How many found plans were skipped first. */
    offset: number
    sheetPage: string | null
    bestPage: string | null
    plans: Plan[]
  }

  /** One API a provider sells, in GET /providers/{slug}. */
  export interface ProviderApi {
    api: string
    slug: string
    /** The provider's rank on the API's best page. Null where it has none. */
    rank: number | null
    sheetPage: string | null
    bestPage: string | null
    /** The provider's plans on this API: all, its best alone, or none, as the call asked. */
    plans?: Plan[]
    /** How many plans the provider has on this API. */
    planCount: number
  }

  /** GET /providers/{slug}: one provider on every API it sells. */
  export interface Provider {
    provider: string
    slug: string
    website: string
    apis: ProviderApi[]
  }

  /** How searchPlans() sorts: score, best first (the default); provider, A to Z; price, lowest $ per 1,000 first. */
  export type PlanSort = 'score' | 'provider' | 'price'

  /** Which of a provider's plans provider() gives on each API: all (the default), best (its best alone) or none. */
  export type ProviderPlans = 'all' | 'best' | 'none'

  export const fastifyDatacircle: FastifyDatacircle
  export { fastifyDatacircle as default }
}

/** Decorates the instance with fastify.datacircle, a DatacircleClient on the plugin's options. */
declare function fastifyDatacircle (...params: Parameters<FastifyDatacircle>): ReturnType<FastifyDatacircle>
export = fastifyDatacircle
