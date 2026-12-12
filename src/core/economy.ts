export type PriceBand = { upto?: number; unit: number }

export type PriceRule = {
  base?: number
  unit?: number
  bands?: readonly PriceBand[]
}

// Founding campaign only. All silver amounts are integers after the final rounding.
export const DYNASTY_PRICING = {
  upkeep: 30,
  city: 20,
  sunQuanPercent: 115,
  aidPercent: 50,
  grainPerSilver: 10,
  expedition: { bands: [{ upto: 2000, unit: 0 }, { upto: 4000, unit: 0.05 }, { unit: 0.08 }] },
  enlistment: [0, 0, 0, 100, 250, 500, 1200, 2500],
} as const

export const ECONOMY_PRICING = {
  training: [{ base: 25 }, { base: 55 }, { base: 110 }, { base: 180 }],
  recovery: { base: 100 },
  legacyTraining: { base: 80 },
  expedition: { base: 0 },
  recruitment: { base: 0 },
} as const satisfies { training: readonly PriceRule[] } & Record<string, PriceRule | readonly PriceRule[]>

// Target IDs can override the default expedition rule, for example 'wan' or 'cup-xiang'.
export const EXPEDITION_TARGET_PRICING: Readonly<Partial<Record<string, PriceRule>>> = {}

export const ECONOMY_EXAMPLES = {
  expedition: { base: 40, bands: [{ upto: 1000, unit: 1 }, { upto: 3000, unit: 2 }, { unit: 3 }] },
  recruitment: { base: 10, unit: 1 },
} as const satisfies Record<'expedition' | 'recruitment', PriceRule>

type EconomyScenario = Exclude<keyof typeof ECONOMY_PRICING, 'training'>

// Rates use decimal fractions of a silver. Sum the whole quote before rounding.
const RATE_SCALE = 10_000

function validatedRate(rate = 0): bigint {
  if (!Number.isFinite(rate) || rate < 0) throw new RangeError('计价费率必须是非负有限数')
  const scaled = Math.round(rate * RATE_SCALE)
  if (!Number.isSafeInteger(scaled) || scaled / RATE_SCALE !== rate) {
    throw new RangeError('计价费率须在安全范围内，最多四位小数')
  }
  return BigInt(scaled)
}

export function quotePrice(rule: PriceRule, quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 0) throw new RangeError('计价数量必须是非负安全整数')
  const base = validatedRate(rule.base)
  const unit = validatedRate(rule.unit)
  let variable = BigInt(quantity) * unit
  if (rule.bands !== undefined) {
    if (rule.unit !== undefined || !rule.bands.length) throw new RangeError('分段计价须单独配置')
    variable = 0n
    let previous = 0
    for (const [index, band] of rule.bands.entries()) {
      const last = index === rule.bands.length - 1
      const limit = band.upto
      if (last ? limit !== undefined : limit === undefined || !Number.isSafeInteger(limit) || limit <= previous) {
        throw new RangeError('计价分段须严格递增，且末档须无上限')
      }
      if (band.unit === undefined) throw new RangeError('每个分段都须配置单价')
      const rate = validatedRate(band.unit)
      variable += BigInt(Math.max(0, Math.min(quantity, limit ?? quantity) - previous)) * rate
      if (limit !== undefined) previous = limit
    }
  }
  const price = quantity ? Number((base + variable + BigInt(RATE_SCALE / 2)) / BigInt(RATE_SCALE)) : 0
  if (!Number.isSafeInteger(price)) throw new RangeError('报价超出安全整数范围')
  return price
}

export function quoteScenario(scenario: EconomyScenario, quantity = 1, override?: PriceRule) {
  return quotePrice(override ?? ECONOMY_PRICING[scenario], quantity)
}

export function quoteTrainingTier(tier: 0 | 1 | 2 | 3) {
  return quotePrice(ECONOMY_PRICING.training[tier], 1)
}

export function chargeSilver(balance: number, cost: number) {
  if (!Number.isSafeInteger(balance) || !Number.isSafeInteger(cost) || cost < 0 || balance < cost) {
    return { ok: false as const, balance }
  }
  return { ok: true as const, balance: balance - cost }
}

export function quoteBudget(troops: number, marchGrain: number, silver: number, grain: number,
  localSupply: number | undefined, exempt: boolean, legacyRule?: PriceRule) {
  const rates = DYNASTY_PRICING
  const tax = localSupply ?? 0
  const upkeep = localSupply === undefined ? 0 : Math.max(0, rates.upkeep - tax)
  const raw = localSupply === undefined ? quoteScenario('expedition', troops, legacyRule)
    : exempt ? 0 : quotePrice(rates.expedition, troops)
  const aid = Math.min(Math.max(0, tax - rates.upkeep), Math.floor(raw * rates.aidPercent / 100))
  const cost = raw - aid
  const paid = Math.min(silver, cost)
  const extraGrain = localSupply === undefined ? 0 : (cost - paid) * rates.grainPerSilver
  const total = extraGrain + marchGrain
  return { tax, upkeep, raw, aid, cost, paid, extraGrain, grain: total, cash: silver - paid,
    affordable: total <= grain && (localSupply !== undefined || cost <= silver) }
}

export type Budget = ReturnType<typeof quoteBudget>
export interface Finance {
  opening: number
  closing: number
  conquest: number
  prize: number
  training: number
  recovery: number
  recruiting: number
  military: number
  upkeep: number
  aid: number
  extraGrain: number
  partial?: boolean
}

export function newFinance(silver: number): Finance {
  return { opening: silver, closing: silver, conquest: 0, prize: 0, training: 0, recovery: 0,
    recruiting: 0, military: 0, upkeep: 0, aid: 0, extraGrain: 0 }
}

export type Entry = Exclude<keyof Finance, 'opening' | 'closing' | 'partial'>
