import type { Hero } from './model'
import type { Arm } from './threeLaneBattle'

export const ABILITIES = ['siege', 'protection', 'composure', 'mobility', 'endurance'] as const
export type Ability = typeof ABILITIES[number]
export type Abilities = Record<Ability, number>
export type Behavior = 'hold' | 'press'
export const ABILITY_LABELS: Record<Ability, string> = {
  siege: '攻坚', protection: '防护', composure: '镇定', mobility: '机动', endurance: '耐力',
}
export const ABILITY_DETAILS: Record<Ability, string> = {
  siege: '提高普攻、齐射和破阵伤害', protection: '降低所部承受的兵员伤害',
  composure: '减轻伤亡、疲劳和侧击造成的士气损失', mobility: '提高推进、协防和侧击速度',
  endurance: '减慢接战和行军的体能消耗',
}
export const BEHAVIOR_LABELS: Record<Behavior, string> = { hold: '持阵', press: '进取' }
const naturalBehavior: Record<string, Behavior> = {
  'zhang-fei': 'press', 'guan-yu': 'hold', 'wei-yan': 'press', zhou: 'hold', 'chen-dao': 'hold',
  'cao-cao': 'hold', 'xu-chu': 'press', liao: 'hold', lei: 'press', jiangwei: 'hold', yi: 'hold',
}
export function officerBehavior(identity: string, arm: Arm): Behavior {
  if (naturalBehavior[identity]) return naturalBehavior[identity]
  if (identity.startsWith('cadet')) return Number(identity.slice(5)) % 2 === 0 ? 'hold' : 'press'
  return arm === 'shield' || arm === 'spear' || arm === 'archer' ? 'hold' : 'press'
}

// Only used to recover the value shown before the v2 migration.
const legacySpecialties: Record<string, Partial<Abilities>> = {
  'chen-dao': { siege: -8, protection: 38, composure: 21 },
  'dian-wei': { protection: 12, endurance: 8 },
  'huang-zhong': { siege: 13, composure: 9, endurance: 12 },
  'wei-yan': { siege: 12, mobility: 13 },
  'zhang-fei': { siege: 16, composure: -10 },
  'guan-yu': { siege: 15, composure: 8 },
  'zhao-yun': { mobility: 17, endurance: 8 },
  'ma-chao': { mobility: 19, endurance: -6 },
  'jiang-wei': { protection: 8, composure: 11 },
  'cao-ren': { protection: 12, composure: 10 },
  'xiahou-yuan': { siege: 10, mobility: 8 },
  'zhang-liao': { mobility: 16, composure: 7 },
}

function legacyAbilities(identity: string, hero: Hero): Abilities {
  const baseline = {
    siege: hero.attrs.武勇,
    protection: hero.attrs.统御,
    composure: hero.attrs.谋略,
    mobility: (hero.attrs.武勇 + hero.attrs.治政) / 2,
    endurance: (hero.attrs.统御 + hero.attrs.治政) / 2,
  }
  const aptitudes = hero.army && hero.army.role !== 'strategist' ? hero.army.aptitudes : undefined
  for (const ability of ABILITIES) {
    const value = 60 + (baseline[ability] - 79) * 0.65 + (legacySpecialties[identity]?.[ability] ?? 0) +
      (aptitudes?.[ability] ?? 0) + (hero.battlePractice?.[ability] ?? 0)
    baseline[ability] = Math.round(Math.max(25, Math.min(100, value)) * 10) / 10
  }
  return baseline
}

export function abilityFactor(value = 60, sensitivity = 0.006) {
  return 1 + (value - 60) * sensitivity
}

export function learningRate(age: number) {
  return age <= 21 ? 1.15 : age <= 27 ? 1 : age <= 33 ? 0.85 : 0.7
}

// Rows follow ABILITIES. The first row describes the officer at the listed rating,
// the second is the personal ceiling, independent of the officer's current stars.
type Row = [number, number, number, number, number]
type Talent = [arm: Arm, role: string, rating: number, base: Row, ceiling: Row]
const talents: Record<string, Talent> = {
  'zhang-fei': ['spear', '长枪破阵 · 断喝', 94, [86, 66, 52, 55, 64], [98, 87, 68, 65, 83]],
  'guan-yu': ['infantry', '正面稳攻', 94, [85, 67, 75, 65, 64], [97, 85, 94, 76, 82]],
  'zhao-yun': ['lightCavalry', '驰援续战', 94, [73, 71, 76, 86, 79], [90, 84, 93, 98, 97]],
  'ma-chao': ['lightCavalry', '高速冲锋', 94, [82, 57, 55, 90, 61], [96, 72, 71, 100, 78]],
  'dian-wei': ['shield', '重盾死守', 88, [65, 79, 69, 39, 76], [84, 99, 88, 48, 96]],
  'huang-zhong': ['archer', '远射需掩护', 88, [82, 41, 76, 44, 62], [100, 51, 96, 53, 77]],
  'wei-yan': ['infantry', '机动奇袭', 71, [74, 51, 46, 73, 56], [91, 73, 66, 89, 84]],
  'jiang-wei': ['spearCavalry', '稳健枪骑', 88, [65, 70, 76, 72, 69], [83, 86, 95, 88, 90]],
  'chen-dao': ['shield', '持盾护弓', 59, [36, 85, 61, 35, 51], [58, 95, 90, 45, 87]],
  zhou: ['infantry', '耐用轮换', 69, [55, 51, 46, 43, 65], [78, 76, 65, 58, 88]],
  'cao-ren': ['shield', '重盾固守', 88, [64, 74, 73, 40, 70], [82, 98, 93, 49, 89]],
  'cao-cao': ['infantry', '稳守主阵', 94, [71, 72, 81, 59, 72], [88, 90, 98, 71, 91]],
  'xiahou-yuan': ['archer', '快弓压阵', 88, [78, 49, 68, 64, 63], [96, 61, 87, 78, 82]],
  'zhang-liao': ['lightCavalry', '突进破阵', 94, [69, 67, 77, 86, 70], [92, 81, 94, 99, 88]],
  'xu-chu': ['infantry', '强攻缠斗', 71, [58, 57, 47, 48, 61], [95, 86, 68, 63, 91]],
  'xu-huang': ['spear', '长枪稳进', 88, [68, 66, 69, 55, 70], [89, 83, 88, 69, 94]],
  'yu-jin': ['lightCavalry', '机动持久', 88, [63, 61, 71, 76, 75], [81, 78, 89, 92, 95]],
}

type Unit = { id: string; name: string; arm: Arm; raider?: boolean; aptitudes?: Partial<Abilities> }
const templates: Record<Arm | 'raider', [string, Row]> = {
  shield: ['持盾护阵', [71, 95, 86, 44, 87]],
  spear: ['长枪迎击', [88, 84, 75, 62, 86]],
  infantry: ['步军强攻', [90, 80, 71, 60, 85]],
  archer: ['远射需掩护', [95, 52, 87, 55, 76]],
  lightCavalry: ['轻骑驰援', [83, 64, 75, 96, 80]],
  spearCavalry: ['枪骑突阵', [82, 81, 87, 90, 64]],
  raider: ['快速奇袭', [84, 67, 64, 91, 83]],
}
function talent(unit: Unit) {
  const key = unit.name === '曹操' ? 'cao-cao' : unit.id === 'jiangwei' ? 'jiang-wei' : unit.id
  const row = talents[key]
  return row?.[0] === unit.arm ? row : undefined
}
const template = (unit: Unit) => templates[unit.raider ? 'raider' : unit.arm]
export function specialty(unit: Unit) {
  return talent(unit)?.[1] ?? template(unit)[0]
}

function individualSeed(unit: Unit) {
  let seed = 2166136261
  for (const char of unit.id + unit.name) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  return seed
}
export function fieldProfile(unit: Unit, rating: number, cap: number) {
  const personal = talent(unit)
  const [, traits] = template(unit)
  const baseline = {} as Abilities, limits = {} as Abilities
  let seed = individualSeed(unit)
  ABILITIES.forEach((key, index) => {
    if (personal) {
      const [, , reference, initial, ceiling] = personal
      limits[key] = ceiling[index]
      baseline[key] = Math.max(25, Math.min(limits[key], Math.round(initial[index] + (rating - reference) * 0.55)))
      return
    }
    // Local variation never consumes a campaign RNG draw, including when scouting.
    seed = Math.imul(seed, 1664525) + 1013904223
    const variation = (seed >>> 16) % 11 - 5
    const affinity = unit.aptitudes?.[key] ?? 0
    const ceiling = traits[index] + (cap - 97) * 0.42 + variation + affinity * 0.16
    limits[key] = Math.min(99, Math.round(ceiling))
    const start = traits[index] * 0.8 + (rating - 88) * 0.6 + variation + affinity * 0.48
    baseline[key] = Math.max(25, Math.min(limits[key] - 5, Math.round(start)))
  })
  return { version: 2 as const, rating, baseline, limits }
}

export function fieldUnit(hero: Hero, identity: string): Unit {
  const army = hero.army
  if (!army || army.role === 'strategist') throw new Error('无带兵档案')
  return { ...army, id: identity, name: hero.name }
}

export function growthProfile(hero: Hero, identity: string, paid?: { ability: Ability; gain?: number }) {
  const profile: NonNullable<Hero['fieldGrowth']> = fieldProfile(fieldUnit(hero, identity), hero.fieldGrowth?.rating ?? hero.rating, hero.cap)
  if (!hero.battlePractice && !paid && !hero.ironWall?.learned) return profile
  const previous = legacyAbilities(identity, hero)
  // The saved practice is already reflected in the migrated baseline. Count only future gains.
  profile.credited = { ...hero.battlePractice }
  profile.rating = hero.rating
  for (const key of ABILITIES) {
    const booked = paid?.ability === key
    if (!(hero.battlePractice?.[key] || booked || (key === 'protection' && hero.ironWall?.learned))) continue
    profile.baseline[key] = previous[key]
    const gain = booked ? paid.gain ?? 6 * learningRate(hero.age) : 0
    profile.limits[key] = Math.max(profile.limits[key], Math.min(100, Math.round((previous[key] + gain) * 10) / 10))
  }
  return profile
}

export function officerAbilities(hero: Hero): Abilities {
  const profile = hero.fieldGrowth
  if (!profile) return legacyAbilities(hero.id, hero)
  const current = { ...profile.baseline }
  for (const key of ABILITIES) {
    const delta = (hero.battlePractice?.[key] ?? 0) - (profile.credited?.[key] ?? 0)
    current[key] = Math.min(profile.limits[key], Math.round((current[key] + delta) * 10) / 10)
  }
  return current
}

export function practiceRating(hero: Hero, current: Abilities) {
  const { baseline, limits, rating } = hero.fieldGrowth!
  let earned = 0, available = 0
  const weights = [0.32, 0.25, 0.19, 0.14, 0.10]
  const ranked = [...ABILITIES].sort((a, b) => limits[b] - limits[a])
  ranked.forEach((key, index) => {
    available += (limits[key] - baseline[key]) * weights[index]
    earned += (current[key] - baseline[key]) * weights[index]
  })
  const projected = available > 0 ? rating + (hero.cap - rating) * earned / available : rating
  return Math.max(hero.rating, Math.min(hero.cap, Math.round(projected * 10) / 10))
}
