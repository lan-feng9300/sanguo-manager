import type { Hero } from './model'
import { stars } from './model'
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

const specialties: Record<string, Partial<Abilities>> = {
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

export function officerAbilities(identity: string, rating: number, hero?: Hero): Abilities {
  const baseline = {
    siege: hero?.attrs.武勇 ?? rating,
    protection: hero?.attrs.统御 ?? rating,
    composure: hero?.attrs.谋略 ?? rating,
    mobility: hero ? (hero.attrs.武勇 + hero.attrs.治政) / 2 : rating,
    endurance: hero ? (hero.attrs.统御 + hero.attrs.治政) / 2 : rating,
  }
  const aptitudes = hero?.army && hero.army.role !== 'strategist' ? hero.army.aptitudes : undefined
  for (const ability of ABILITIES) {
    const value = 60 + (baseline[ability] - 79) * 0.65 + (specialties[identity]?.[ability] ?? 0) +
      (aptitudes?.[ability] ?? 0) + (hero?.battlePractice?.[ability] ?? 0)
    baseline[ability] = Math.round(Math.max(25, Math.min(100, value)) * 10) / 10
  }
  return baseline
}

export function abilityFactor(value = 60, sensitivity = 0.006) {
  return 1 + (value - 60) * sensitivity
}

export function growthProfile(hero: Hero, identity: string) {
  const baseline = officerAbilities(identity, hero.rating, hero)
  const strengths = rankedAbilities(officerAbilities(identity, hero.rating, { ...hero, battlePractice: undefined }))
  const elite = stars(hero.cap) === 7 ? (hero.cap >= 98 ? 4 : 3) : 0
  const limits = { ...baseline }
  strengths.forEach((ability, index) => {
    const ceiling = Math.round(49 + hero.cap * 0.48 - index * 4)
    const specialtyFloor = index < elite ? 95 : 0
    limits[ability] = Math.min(100, Math.max(baseline[ability], ceiling, specialtyFloor))
  })
  return { rating: hero.rating, baseline, limits }
}

function rankedAbilities(values: Abilities) {
  return [...ABILITIES].sort((left, right) => values[right] - values[left])
}

export function practiceRating(hero: Hero, current: Abilities) {
  const profile = hero.fieldGrowth!
  const weights = [0.32, 0.25, 0.19, 0.14, 0.10]
  const gains = rankedAbilities(profile.baseline).reduce((sum, ability, index) =>
    sum + Math.max(0, current[ability] - profile.baseline[ability]) * weights[index], 0)
  return Math.round(Math.min(hero.cap, Math.max(hero.rating, profile.rating + gains * 2.2)) * 10) / 10
}

export function learningRate(age: number) {
  return age <= 21 ? 1.15 : age <= 27 ? 1 : age <= 33 ? 0.85 : 0.7
}
