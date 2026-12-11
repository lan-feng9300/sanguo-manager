import type { Campaign } from './campaign'
import type { ForecastInput } from './battleForecast'
import type { City } from './model'
import { abilityFactor, type Abilities } from './officerAbilities'
import { ARM_STATS, combatModifiers, initialSquadMorale, isCavalry, type Arm, type Officer } from './threeLaneBattle'

export const ARM_LABELS: Record<Arm, string> = {
  shield: '重盾', spear: '长枪', infantry: '步兵', archer: '弓弩', lightCavalry: '轻骑', spearCavalry: '槊骑',
}

export const FORCE_LABELS = {
  breach: '正面破阵', shield: '重盾承伤', ranged: '远程火力', cavalry: '骑兵机动', morale: '当前士气',
} as const
export type ForceMetric = keyof typeof FORCE_LABELS

type ForceOfficer = Pick<Officer, 'id' | 'side' | 'arm' | 'maxTroops' | 'abilities'>
type PublicOfficer = Pick<Officer, 'id' | 'name' | 'stars' | 'arm' | 'maxTroops' | 'abilities'>
export type ScoutOfficer = Omit<PublicOfficer, 'maxTroops'> & { abilities: Abilities }
const byName = new Intl.Collator('zh-Hans-u-co-pinyin')
const officerOrder = (left: Pick<Officer, 'name' | 'id'>, right: Pick<Officer, 'name' | 'id'>) =>
  byName.compare(left.name, right.name) || byName.compare(left.id, right.id)
const infantryRate = ARM_STATS.infantry.damage / ARM_STATS.infantry.interval

export function summarizeForce(officers: readonly ForceOfficer[], friendlyMorale: number, stamina: Readonly<Record<string, number>> = {}) {
  const arms = { shield: 0, spear: 0, infantry: 0, archer: 0, lightCavalry: 0, spearCavalry: 0 }
  const metrics = { breach: 0, shield: 0, ranged: 0, cavalry: 0, morale: 0 }
  let troops = 0
  for (const officer of officers) {
    const { arm, maxTroops: count, abilities } = officer
    const morale = initialSquadMorale(officer.side, friendlyMorale)
    const stats = ARM_STATS[arm]
    // Neutral terrain and orders keep the comparison independent of deployment and timing.
    const mods = combatModifiers({ arm, lane: 'mid', stamina: stamina[officer.id] ?? 100 }, 'push')
    const damage = count * (stats.damage / stats.interval) / infantryRate * mods.attack *
      abilityFactor(abilities?.siege) * (0.8 + morale * 0.002)
    if (arm === 'archer') metrics.ranged += damage
    else metrics.breach += damage
    if (arm === 'shield') metrics.shield += count * abilityFactor(abilities?.protection, 0.009) / mods.damageTaken
    if (isCavalry(arm)) metrics.cavalry += count * stats.speed / ARM_STATS.infantry.speed * abilityFactor(abilities?.mobility) * mods.speed
    metrics.morale += count * morale
    arms[arm] += count
    troops += count
  }
  metrics.morale = troops ? metrics.morale / troops : 0
  return { troops, arms, metrics }
}

export function scoutGarrison(campaign: Campaign, city: City, managed: boolean) {
  const defense = campaign.defenderPlan(city, managed)
  const officers: ScoutOfficer[] = defense.map((officer) => ({
    id: officer.id, name: officer.name, stars: officer.stars, arm: officer.arm,
    abilities: officer.abilities ?? campaign.defenderAbilities(city, officer),
  })).sort(officerOrder)
  return { ...summarizeForce(defense, campaign.expeditionMorale), officers }
}

export type PublicForecast = { friendly: ForecastInput; garrison: PublicOfficer[] }

export function publicForecastInput({ formation, stamina, setup }: ForecastInput): PublicForecast {
  const { officers, ...battle } = setup
  const defenders = officers.filter(({ side }) => side === 'wei').sort(officerOrder)
  const garrison = (Object.keys(ARM_LABELS) as Arm[]).flatMap((arm) => {
    const group = defenders.filter((officer) => officer.arm === arm)
    if (!group.length) return []
    const total = group.reduce((sum, officer) => sum + officer.maxTroops, 0)
    const share = Math.floor(total / group.length)
    const remainder = total % group.length
    return group.map(({ id, name, stars, abilities }, index) => ({
      id, name, stars, arm, abilities, maxTroops: share + Number(index < remainder),
    }))
  }).sort(officerOrder)
  return { friendly: { formation, stamina, setup: { ...battle, officers: officers.filter(({ side }) => side === 'shu') } }, garrison }
}
