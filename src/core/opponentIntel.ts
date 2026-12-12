import type { Campaign } from './campaign'
import type { ForecastInput } from './battleForecast'
import type { City } from './model'
import { ABILITIES, abilityFactor, type Abilities } from './officerAbilities'
import { ARM_STATS, combatModifiers, initialSquadMorale, isCavalry, power, type Arm, type Officer } from './threeLaneBattle'

export const ARM_LABELS: Record<Arm, string> = {
  shield: '重盾', spear: '长枪', infantry: '步兵', archer: '弓弩', lightCavalry: '轻骑', spearCavalry: '槊骑',
}

export const FORCE_LABELS = {
  breach: '正面破阵', shield: '重盾承伤', ranged: '远程火力', cavalry: '骑兵机动', morale: '当前士气',
} as const
export type ForceMetric = keyof typeof FORCE_LABELS

export const TEAM_LABELS = {
  siege: '全军进攻', protection: '全军防御', composure: '全军韧性', mobility: '全军机动', endurance: '持续作战',
} as const
export const TEAM_METHOD = '首发和预备队按可出战兵力加权。机动取将领机动的 75% 和兵种相对速度的 25%。各队五维均值以 70 为基准，乘以兵力及开战时的士气、体能系数，再相加得到综合战力。仅供参考，不参与胜负判定。'
export type TeamStrength = { abilities: Abilities; score: number }

type ForceOfficer = Pick<Officer, 'id' | 'side' | 'arm' | 'maxTroops' | 'abilities'>
type PublicOfficer = Pick<Officer, 'id' | 'name' | 'stars' | 'arm' | 'maxTroops' | 'abilities'>
export type ScoutOfficer = PublicOfficer & { abilities: Abilities; limits: Abilities; specialty: string }
const byName = new Intl.Collator('zh-Hans-u-co-pinyin')
const officerOrder = (left: Pick<Officer, 'name' | 'id'>, right: Pick<Officer, 'name' | 'id'>) =>
  byName.compare(left.name, right.name) || byName.compare(left.id, right.id)
const infantryRate = ARM_STATS.infantry.damage / ARM_STATS.infantry.interval
const fastest = Math.max(...Object.values(ARM_STATS).map(stats => stats.speed))

export function summarizeForce(officers: readonly ForceOfficer[], friendlyMorale: number, stamina: Readonly<Record<string, number>> = {}) {
  const arms = { shield: 0, spear: 0, infantry: 0, archer: 0, lightCavalry: 0, spearCavalry: 0 }
  const metrics = { breach: 0, shield: 0, ranged: 0, cavalry: 0, morale: 0 }
  const team: TeamStrength = { abilities: { siege: 0, protection: 0, composure: 0, mobility: 0, endurance: 0 }, score: 0 }
  let troops = 0
  for (const officer of officers) {
    const { arm, maxTroops: count, abilities } = officer
    const morale = initialSquadMorale(officer.side, friendlyMorale)
    const stats = ARM_STATS[arm]
    // Keep unit strength separate from the specialty indices. The score is presentation only.
    let sum = 0
    for (const key of ABILITIES) {
      const value = abilities?.[key] ?? 60
      const rating = key === 'mobility' ? 0.75 * value + 25 * stats.speed / fastest : value
      team.abilities[key] += count * rating
      sum += rating
    }
    team.score += power({ troops: count, morale, stamina: stamina[officer.id] ?? 100 }) * sum / (70 * ABILITIES.length)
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
  // Remove floating point noise without losing small gains before display rounding.
  for (const key of ABILITIES) team.abilities[key] = troops ? +(team.abilities[key] / troops).toFixed(6) : 0
  team.score = +team.score.toFixed(6)
  return { troops, arms, metrics, team }
}

// The training preview and the comparison must draw from the same city, even
// when the player switches scouting targets while viewing a friendly city.
export function scoutPlan(campaign: Campaign, city: City, targetId: string) {
  const defending = campaign.isBesieged(city)
  const targets = city.owner === 'shu' ? campaign.scoutableFrom(city) : [city]
  const target = defending ? undefined : targets.find(t => t.id === targetId) ?? targets[0]
  const origin = target ? campaign.source(target) : city
  return { targets, target, origin }
}

export function scoutGarrison(campaign: Campaign, city: City, managed: boolean) {
  const defense = campaign.defenderPlan(city, managed)
  const officers: ScoutOfficer[] = defense.map((officer) => ({
    id: officer.id, name: officer.name, stars: officer.stars, arm: officer.arm, maxTroops: officer.maxTroops,
    ...campaign.defenderStats(officer),
  })).sort(officerOrder)
  return { ...summarizeForce(defense, campaign.expeditionMorale), officers }
}

export type PublicForecast = { friendly: ForecastInput; garrison: PublicOfficer[] }

export function publicForecastInput({ formation, stamina, setup }: ForecastInput): PublicForecast {
  const { officers, ...battle } = setup
  const garrison = officers.filter(({ side }) => side === 'wei').map(({ id, name, stars, arm, abilities, maxTroops }) =>
    ({ id, name, stars, arm, abilities, maxTroops })).sort(officerOrder)
  return { friendly: { formation, stamina, setup: { ...battle, officers: officers.filter(({ side }) => side === 'shu') } }, garrison }
}
