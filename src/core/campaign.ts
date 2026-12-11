import { Battle } from './battle'
import { battleOfficerId, campaignOfficerId, initialCamp, type CampFormation } from './campFormation'
import { REHEARSAL_OPPONENTS, type RehearsalOpponentId } from './rehearsalOpponents'
import { DEFAULT_FORMATION, EXPEDITION_SEED, LANES, ROSTER, ThreeLaneBattle, survivingTroops, type BattleSetup, type Formation, type Officer } from './threeLaneBattle'
import { practiceFrom, type BattleStats, type FieldPractice } from './battleStats'
import { officerAbilities, officerBehavior, type Ability } from './officerAbilities'
import type { BattleDecision, PursuitCapture } from './battleDecision'
import {
  cities,
  factions,
  grow,
  hero,
  Random,
  roads,
  stars,
  type Attribute,
  type City,
  type Faction,
  type Hero,
} from './model'
export const offers = [
  { name: '安家费', cost: 160, value: 15 },
  { name: '高额重金', cost: 320, value: 30 },
  { name: '主将之位', cost: 0, value: 30 },
]
export type Disposition = 'recruit' | 'ransom' | 'release'
export type BattleHonor = {
  officer: Hero
  score: number | null
  damage: number
  survivors: number | null
  practice?: FieldPractice
  condition?: Pick<Hero, 'stamina' | 'injured' | 'captured'>
}
const army = ROSTER.filter((s) => s.side === 'shu')
const defenders = ROSTER.filter((s) => s.side === 'wei')
const expeditionTroops = army.reduce((sum, s) => sum + s.maxTroops, 0)
const garrisonTroops = defenders.reduce((sum, s) => sum + s.maxTroops, 0)
const initialRating: Record<number, number> = { 4: 59, 5: 71, 6: 88, 7: 94 }
export { campaignOfficerId } from './campFormation'

function distribute(total: number, weights: number[]) {
  const sum = weights.reduce((count, weight) => count + weight, 0)
  const exact = weights.map((weight) => total * weight / sum)
  const allotted = exact.map(Math.floor)
  const remaining = total - allotted.reduce((count, value) => count + value, 0)
  const ranked = exact.map((value, index) => ({ index, remainder: value - allotted[index] })).sort((a, b) => b.remainder - a.remainder)
  for (const { index } of ranked.slice(0, remaining)) allotted[index]++
  return allotted
}

const fieldOfficer = (h: Hero) => h.army && h.army.role !== 'strategist' ? h.army : undefined
const defenderIdentity = (city: City, officer: Officer) => officer.identity ?? officer.id.replace(city.id + '-', '')
export function fitForCamp(h: Hero, turn: number) {
  return !!h.army && !h.injured && !h.captured && h.trained !== turn && (h.army.role === 'strategist' || h.army.troops > 0)
}
export interface Result {
  won: boolean
  city: string
  mvp: Hero
  before: number
  after: number
  captive?: Hero
  disposition?: Disposition
  dealt: boolean
  stamped: boolean
  source: string
  survivors: number
  honors?: BattleHonor[]
  decision?: BattleDecision
  statistics?: BattleStats
  pursuitCaptures?: PursuitCapture[]
  engaged?: string[]
  remainingCaptives?: Hero[]
  captiveDispositions?: Record<string, Disposition>
}
export interface March {
  southbound?: boolean
  from: string
  to: string
  owner: Faction
  troops: number
  arrival: number
}
const savedFields = ['cities', 'turn', 'silver', 'grain', 'morale', 'reserve', 'roster', 'lineup', 'board', 'opened', 'dry',
  'issue', 'log', 'marches', 'siege', 'displaced', 'favor', 'trained', 'formation', 'result', 'dispersed'] as const
type CampaignSave = {
  version: 1
  seed: number
  state: Pick<Campaign, (typeof savedFields)[number]>
  targetId?: string
  originId?: string
}

export class Campaign {
  rng: Random
  cities = cities()
  turn = 1
  silver = 1800
  grain = 3900
  morale = 92
  formation: CampFormation = initialCamp()
  reserve: Record<Faction, number> = {
    shu: 0,
    wei: 1600,
    wu: 1500,
    local: 1900,
  }
  roster: Hero[] = [
    hero('zhao', '赵云', 24, 91.4, 99, 'lance'),
    hero('fei', '张飞', 31, 85, 96, 'roar'),
    hero('liang', '诸葛亮', 26, 95, 100, 'fire', '谋略'),
    hero('zhou', '周仓', 28, 69, 84),
  ]
  lineup = ['zhao', 'fei', 'liang']
  board: (Hero | null)[] = [null, null, null]
  opened = [false, false, false]
  dry = 0
  issue = 0
  log = ['新野军旗初立，探马已至宛城。']
  marches: March[] = []
  siege = 0
  displaced: { name: string; owner: Faction }[] = []
  favor: Record<string, number> = {}
  trained: string[] = []
  battle?: Battle
  threeLaneBattle?: ThreeLaneBattle
  target?: City
  origin?: City
  result?: Result
  usedNames = new Set<string>()
  private readonly rehearsalOpponent?: (typeof REHEARSAL_OPPONENTS)[number]
  constructor(seed = 207, readonly threeLaneExpedition = false, readonly rehearsal = false, opponent?: RehearsalOpponentId) {
    this.rng = new Random(seed)
    if (threeLaneExpedition) {
      for (const officer of army) {
        const id = campaignOfficerId(officer.id)
        const existing = this.roster.find((h) => h.id === id)
        const grade = rehearsal && id === 'dian-wei' ? 5 : officer.stars
        const commander = hero(id, officer.name, existing?.age ?? 28, initialRating[grade], existing?.cap ?? 98, existing?.skill)
        commander.army = { role: officer.role, arm: officer.arm, troops: officer.maxTroops, raider: officer.raider }
        if (existing) Object.assign(existing, commander)
        else this.roster.push(commander)
      }
      const advisor = this.roster.find((h) => h.id === 'liang')!
      advisor.army = { role: 'strategist' }
      const reserveCaptain = this.roster.find((h) => h.id === 'zhou')!
      reserveCaptain.army = { role: 'fighter', arm: 'infantry', troops: 840 }
      const chen = hero('chen-dao', '陈到', rehearsal ? 17 : 26, initialRating[4], rehearsal ? 96 : 89, undefined, '统御')
      chen.army = { role: 'tank', arm: 'shield', troops: 920 }
      const xu = hero('xu-shu', '徐庶', 29, 83, 96, undefined, '谋略')
      xu.army = { role: 'strategist' }
      this.roster.push(chen, xu)
      if (rehearsal) this.formation = initialCamp(true)
      const objective = this.cities.find((c) => c.id === 'wan')!
      Object.assign(objective, { owner: 'wei', soldiers: garrisonTroops, commander: '曹操' })
      this.source(objective)!.soldiers += expeditionTroops
      if (rehearsal) {
        this.rehearsalOpponent = REHEARSAL_OPPONENTS.find(({ id }) => id === opponent)
        const scenario = this.rehearsalOpponent
        const target = scenario?.garrison && this.cities.find(({ id }) => id === scenario.id)
        if (target) Object.assign(target, scenario.garrison, { commander: scenario.commander })
      }
    }
    this.roster.forEach((h) => this.usedNames.add(h.name))
  }

  snapshot(): CampaignSave {
    return {
      version: 1,
      seed: this.rng.state,
      state: Object.fromEntries(savedFields.map((key) => [key, this[key]])) as CampaignSave['state'],
      targetId: this.target?.id,
      originId: this.origin?.id,
    }
  }

  static restore(value: unknown) {
    const save = value as Partial<CampaignSave> | null
    if (save?.version !== 1 || !Number.isFinite(save.seed) || !save.state ||
        !Array.isArray(save.state.cities) || save.state.cities.length !== cities().length || !Array.isArray(save.state.roster) ||
        !Array.isArray(save.state.formation?.starters) || !Array.isArray(save.state.formation?.reserves)) return
    const campaign = new Campaign(save.seed, true)
    for (const key of savedFields) {
      if (key in save.state) Object.assign(campaign, { [key]: save.state[key] })
    }
    campaign.target = campaign.cities.find((city) => city.id === save.targetId)
    campaign.origin = campaign.cities.find((city) => city.id === save.originId)
    const match = (officer: Hero) => campaign.roster.find((h) => h.id === officer.id) ?? officer
    campaign.board = campaign.board.map((sign) => sign && match(sign))
    campaign.usedNames = new Set(campaign.roster.map((officer) => officer.name))
    if (campaign.result) {
      campaign.result.mvp = match(campaign.result.mvp)
      for (const honor of campaign.result.honors ?? []) honor.officer = match(honor.officer)
    }
    return campaign
  }

  get inBattle() { return !!(this.battle || this.threeLaneBattle) }
  get south() {
    return Math.max(0, 4 - this.turn)
  }
  private northernBase() {
    return this.cities.find((c) => c.owner === 'wei' && (this.threeLaneExpedition ? c.id === 'xu' : c.commander === '曹操'))
  }
  get southStrength() {
    if (this.south === 0) return this.siege
    return (
      this.marches.find((m) => m.southbound)?.troops ??
      Math.min(3200, this.northernBase()?.soldiers ?? 0)
    )
  }
  get active() {
    return this.lineup.map((id) => this.roster.find((h) => h.id === id)!)
  }
  get holdings() {
    return this.cities.filter((c) => c.owner === 'shu').length
  }
  source(c: City) {
    return this.cities
      .filter(
        (s) =>
          s.owner === 'shu' &&
          roads.some(
            (pair) =>
              pair.includes(s.id) && pair.includes(c.id) && s.id !== c.id,
          ),
      )
      .sort((a, b) => b.soldiers - a.soldiers)[0]
  }
  field(s: City) {
    return Math.max(0, Math.floor((s.soldiers * 0.95) / 10) * 10)
  }
  recruit(i: number) {
    if (i < 0 || i > 2 || this.opened[i]) return
    const pool = [
      hero('jiangwei', '姜维', 17, 56, 97, undefined, '统御'),
      hero('luxun', '陆逊', 18, 59, 95, undefined, '谋略'),
      hero('liao', '廖化', 20, 68, 84),
      hero('lei', '雷铜', 25, 63, 76),
      hero('yi', '伊籍', 29, 65, 81, undefined, '治政'),
    ].filter((h) => !this.usedNames.has(h.name))
    const must = this.dry >= 9
    let h: Hero
    if (pool.length && this.rng.next() < 0.75) {
      const list = must ? pool.filter((p) => stars(p.cap) >= 6) : pool
      h = list[this.rng.int(list.length)] ?? this.cadet(must)
    } else h = this.cadet(must)
    if (this.threeLaneExpedition) h.army = h.specialty === '谋略' ? { role: 'strategist' } :
      { role: 'fighter', arm: 'infantry', troops: 660 + Math.floor(h.rating * 2) }
    this.dry = stars(h.cap) >= 6 ? 0 : this.dry + 1
    this.usedNames.add(h.name)
    this.board[i] = h
    this.opened[i] = true
    this.roster.push(h)
    return h
  }
  private cadet(must: boolean) {
    const given = ['珩', '岳', '衡', '昭', '昂', '恪', '烈', '朗', '瑾', '晟'],
      family = ['韩', '杜', '许', '邵', '杨', '陈', '凌', '沈', '顾', '何']
    let n = this.rng.int(100)
    while (
      this.usedNames.has(
        family[Math.floor((n % 100) / 10)] +
          given[n % 10] +
          (n >= 100 ? String(Math.floor(n / 100)) : ''),
      )
    )
      n++
    const name =
      family[Math.floor((n % 100) / 10)] +
      given[n % 10] +
      (n >= 100 ? String(Math.floor(n / 100)) : '')
    return hero(
      'cadet' + n,
      name,
      17 + this.rng.int(4),
      48 + this.rng.int(15),
      must ? 94 : 72 + this.rng.int(26),
    )
  }
  renew(paid = true) {
    if (paid && (!this.opened.every(Boolean) || this.silver < 240)) return false
    if (paid) this.silver -= 240
    this.board = [null, null, null]
    this.opened = [false, false, false]
    this.issue++
    return true
  }
  swap(slot: number, id: string) {
    const h = this.roster.find((v) => v.id === id)
    if (
      this.inBattle ||
      slot < 0 ||
      slot > 2 ||
      !h ||
      h.injured || h.captured ||
      h.trained === this.turn ||
      this.lineup.includes(id)
    )
      return false
    this.lineup[slot] = id
    return true
  }
  train(id: string, attr: Attribute) {
    const h = this.roster.find((v) => v.id === id)
    if (
      this.inBattle ||
      !h ||
      h.injured || h.captured ||
      h.attrs[attr] >= h.cap ||
      this.lineup.includes(id) ||
      this.trained.includes(id) ||
      this.trained.length >= 2 ||
      this.silver < 80
    )
      return false
    this.silver -= 80
    this.trained.push(id)
    h.trained = this.turn
    grow(h, attr, 0.8 + this.rng.int(8) / 10)
    return true
  }
  combatAbilities(h: Hero) {
    return officerAbilities(fieldOfficer(h)?.identity ?? battleOfficerId(h.id), h.rating, h)
  }

  fieldBehavior(h: Hero) {
    const profile = fieldOfficer(h)
    if (profile) return officerBehavior(profile.identity ?? battleOfficerId(h.id), profile.arm)
  }

  canTrainBattle(h: Hero, ability: Ability) {
    return this.threeLaneExpedition && !this.inBattle && !!fieldOfficer(h) && !h.injured && !h.captured &&
      h.trained !== this.turn && this.trained.length < 2 && this.silver >= 80 && this.combatAbilities(h)[ability] < 100
  }

  private practiceBattle(h: Hero, ability: Ability, amount: number): FieldPractice {
    const applied = Math.round(Math.min(amount, 100 - this.combatAbilities(h)[ability]) * 10) / 10
    if (applied > 0) {
      h.battlePractice = { ...h.battlePractice, [ability]: Math.round(((h.battlePractice?.[ability] ?? 0) + applied) * 10) / 10 }
    }
    return { ability, amount: applied }
  }

  trainBattle(id: string, ability: Ability) {
    const h = this.campOfficer(id)
    if (!h || !this.canTrainBattle(h, ability)) return
    this.silver -= 80
    this.trained.push(h.id)
    h.trained = this.turn
    return this.practiceBattle(h, ability, 6)
  }

  start(id: string) {
    const c = this.cities.find((c) => c.id === id)
    if (
      !c ||
      c.owner === 'shu' ||
      this.inBattle ||
      this.south === 0 ||
      this.active.some((h) => h.injured || h.captured || h.trained === this.turn)
    )
      return
    const source = this.source(c)
    if (!source || this.field(source) < 60) return
    this.origin = source
    this.target = c
    const own = this.field(source)
    source.soldiers -= own
    this.result = undefined
    this.battle = new Battle(
      this.rng.int(2 ** 31),
      this.active,
      own,
      c.soldiers,
      c.commander,
      c.name,
    )
    return this.battle
  }

  campOfficer(id: string) {
    return this.roster.find((h) => h.id === campaignOfficerId(id))
  }

  canExpedition(city: City) {
    const origin = this.source(city)
    return city.owner !== 'shu' && !this.inBattle && (!this.result || this.result.stamped) && !!origin && this.field(origin) >= 60
  }

  scoutableFrom(city: City) {
    return this.cities.filter((target) => target.owner !== 'shu' &&
      roads.some((road) => road.includes(city.id) && road.includes(target.id)))
  }

  get expeditionMorale() { return Math.min(100, this.morale + 8) }

  defenderAbilities(city: City, officer: Officer) {
    return officerAbilities(defenderIdentity(city, officer), initialRating[officer.stars] ?? 60)
  }

  defenderPlan(city: City, managed = false): Officer[] {
    const amounts = distribute(city.soldiers, defenders.map((officer) => officer.maxTroops))
    const wan = city.id === 'wan' && city.commander === '曹操'
    const scenarioStars = this.rehearsalOpponent?.id === city.id ? this.rehearsalOpponent.stars : undefined
    const titles = ['盾将', '主将', '弓将', '轻骑将', '步军将', '枪阵将', '轻骑都尉']
    const officers = defenders.flatMap((officer, index) => {
      const maxTroops = amounts[index]
      if (maxTroops === 0) return []
      if (this.rehearsal && wan && officer.id === 'xu-chu') {
        return [{ ...officer, id: 'wei-engineer', name: '工兵屯长', stars: 4, potentialStars: 4, age: 32, maxTroops }]
      }
      if (this.rehearsal && wan && officer.id === 'xiahou-yuan') return [{ ...officer, stars: 5, maxTroops }]
      const name = index === 1 && !this.usedNames.has(city.commander) ? city.commander : city.name + titles[index]
      const grade = index === 1 ? 7 : officer.stars
      const stars = scenarioStars ? Math.max(scenarioStars.min, Math.min(scenarioStars.max, grade)) : grade
      return [wan && !this.usedNames.has(officer.name) ? { ...officer, maxTroops } :
        { ...officer, id: city.id + '-' + officer.id, name, maxTroops, stars }]
    })
    return managed ? officers.map((officer) => ({
      ...officer,
      abilities: this.defenderAbilities(city, officer),
      behavior: officerBehavior(defenderIdentity(city, officer), officer.arm),
    })) : officers
  }

  musterThreeLane(ids: readonly (string | null)[], origin: City, managed: boolean) {
    const order = new Map<string, Hero>()
    for (const id of ids) {
      const commander = id && this.campOfficer(id)
      if (id && commander && fitForCamp(commander, this.turn) && fieldOfficer(commander)) order.set(id, commander)
    }
    // Keep the sealed rehearsal's roster order so its seed and skill timings remain reproducible.
    const rosterOrder = new Map(army.map((officer, index) => [officer.id, index]))
    const ordered = Array.from(order.entries()).sort(([a], [b]) => (rosterOrder.get(a) ?? army.length) - (rosterOrder.get(b) ?? army.length))
    const troops = ordered.map(([, commander]) => fieldOfficer(commander)!.troops)
    const committed = Math.min(troops.reduce((sum, count) => sum + count, 0), this.field(origin))
    const allotment = distribute(committed, troops)
    const supply = Math.ceil(committed / 20)
    const officers: Officer[] = ordered.map(([id, commander], index) => {
      const profile = fieldOfficer(commander)!
      const original = army.find((s) => s.id === id)
      return { id, name: commander.name, side: 'shu', arm: profile.arm, role: profile.role, raider: profile.raider,
        identity: profile.identity, abilities: managed ? this.combatAbilities(commander) : undefined,
        behavior: managed ? this.fieldBehavior(commander) : undefined, maxTroops: allotment[index], stars: stars(commander.rating), age: commander.age, potentialStars: stars(commander.cap),
        lane: original?.lane ?? 'mid', offset: original?.offset ?? 0, x: original?.x ?? -5.2 }
    })
    const stamina = Object.fromEntries(ordered.map(([id, commander]) => [id, commander.stamina]))
    return { officers, stamina, committed, supply }
  }

  planThreeLane(formation: Formation, targetId = 'wan') {
    const target = this.cities.find((c) => c.id === targetId)
    if (!target || !this.threeLaneExpedition || !this.canExpedition(target)) return
    const origin = this.source(target)!
    const ids = [...formation.starters, ...formation.reserves]
    if (formation.starters.length !== DEFAULT_FORMATION.starters.length ||
        formation.reserves.length !== DEFAULT_FORMATION.reserves.length ||
        new Set(ids.map(campaignOfficerId)).size !== army.length ||
        formation.lanes && (formation.lanes.length !== 5 || formation.lanes.some((lane) => !LANES.includes(lane)))) return

    const advisor = this.campOfficer(formation.advisor ?? 'liang')
    if (!advisor || advisor.army?.role !== 'strategist' || !fitForCamp(advisor, this.turn)) return
    const managed = formation.rules === 'manager'
    const { officers, stamina, committed, supply } = this.musterThreeLane(ids, origin, managed)
    if (officers.length !== ids.length || this.grain < supply || officers.some(({ maxTroops }) => maxTroops < 1)) return
    const setup: BattleSetup = {
      officers: [...officers, ...this.defenderPlan(target, managed)], city: target.name,
      enemyName: ({ wei: '魏', wu: '吴', local: '守' } as const)[target.owner as Exclude<Faction, 'shu'>],
      morale: this.expeditionMorale,
      ...(this.rehearsalOpponent?.id === target.id && { capEnemyFrontline: true }),
      advisor: { id: battleOfficerId(advisor.id), name: advisor.name, strategy: Math.round(55 + advisor.attrs.谋略 * 0.28) },
    }
    return { setup, formation, stamina, committed, supply, target, origin }
  }

  startThreeLane(formation: Formation, targetId = 'wan') {
    const plan = this.planThreeLane(formation, targetId)
    if (!plan) return
    const { setup, stamina, target, origin, committed, supply } = plan
    this.threeLaneBattle = new ThreeLaneBattle(EXPEDITION_SEED, formation, stamina, setup)
    this.origin = origin
    this.target = target
    this.result = undefined
    origin.soldiers -= committed
    this.grain -= supply
    return this.threeLaneBattle
  }

  cancelUnstartedBattle() {
    const battle = this.threeLaneBattle
    if (!battle || battle.tick > 0 || !this.origin) return false
    this.origin.soldiers += battle.initialStrength.shu
    this.grain += Math.ceil(battle.initialStrength.shu / 20)
    this.threeLaneBattle = undefined
    return true
  }

  settleThreeLane() {
    const battle = this.threeLaneBattle, city = this.target, origin = this.origin
    if (!battle?.winner || !city || !origin || this.result) return this.result
    const won = battle.winner === 'shu'
    const score = (damage: number, adjustment: number) => Math.round(10 * Math.max(0, Math.min(10,
      5.4 + (won ? 0.8 : 0) + Math.min(2.8, damage / 430) + adjustment,
    ))) / 10
    const engaged: string[] = []
    const honors = battle.squads.filter((s) => s.side === 'shu').map((s): BattleHonor => {
      const officer = this.campOfficer(s.id)!
      if (!s.deployed) return { officer, score: null, damage: 0, survivors: s.maxTroops }
      engaged.push(officer.id)
      // A tactical breather readies a squad for another sortie. Only a campaign turn restores those reserves of stamina.
      const fieldStamina = Math.min(officer.stamina, s.stamina - s.campStaminaGained)
      officer.stamina = Math.max(0, Math.floor(fieldStamina + 1e-8))
      if (s.casualty === 'injured') officer.injured = 3
      if (s.casualty === 'captured') officer.captured = true
      const survivors = survivingTroops(s)
      const profile = fieldOfficer(officer)!
      profile.troops = Math.max(0, profile.troops - (s.maxTroops - survivors))
      const ability = battle.managed ? practiceFrom(s.numbers, s.arm) : undefined
      return {
        officer, damage: s.damageDealt, survivors,
        score: score(s.damageDealt, 0.42 * (survivors / s.maxTroops) + 0.34 * s.flankHits - (s.casualty ? 1.3 : 0)
          + Math.min(0.9, s.numbers.protected / 12 + s.numbers.counters / 25 + (s.arm === 'shield' ? s.numbers.taken / 2000 : 0))),
        practice: ability && this.practiceBattle(officer, ability, 0.8),
      }
    })
    const strategist = this.campOfficer(battle.advisor.id)!
    if (battle.strategyCasts > 0) {
      engaged.push(strategist.id)
      strategist.stamina = Math.max(0, strategist.stamina - battle.strategyCasts * 6)
    }
    const advisorScore = battle.strategyCasts ? score(battle.strategyDamage, battle.strategyCasts * 0.2) : null
    honors.push({ officer: strategist, score: advisorScore, damage: battle.strategyDamage, survivors: null })
    const scored = honors.filter((honor): honor is BattleHonor & { score: number } => honor.score !== null)
    const mvp = scored.reduce((best, item) => item.score > best.score ? item : best).officer
    const before = mvp.rating
    for (const honor of honors) {
      const { officer, score } = honor
      if (battle.managed) {
        honor.condition = { stamina: officer.stamina, injured: officer.injured, captured: officer.captured }
      } else if (score !== null) {
        grow(officer, officer.specialty, officer === mvp && won ? 1.6 : 0.5)
      }
    }
    const statistics = battle.managed ? battle.review() : undefined
    const survivors = honors.reduce((sum, item) => sum + (item.survivors ?? 0), 0)
    city.soldiers = battle.strength('wei')
    if (!won) origin.soldiers += survivors
    this.morale = Math.max(55, Math.min(100, this.morale + (won ? 4 : -10)))
    const captives = (won ? battle.pursuit?.captured ?? [] : []).map((id) => {
      const prisoner = battle.unit(id)!
      const officer = hero('capt-' + id, prisoner.name, prisoner.age ?? 29, initialRating[prisoner.stars] ?? 75,
        prisoner.potentialStars ? initialRating[prisoner.potentialStars] : 97)
      officer.army = { arm: prisoner.arm, role: prisoner.role, raider: prisoner.raider, identity: prisoner.identity ?? prisoner.id, troops: Math.floor(prisoner.troops) }
      return officer
    })
    this.result = {
      won, city: city.name, mvp, before, after: mvp.rating, captive: captives[0],
      dealt: captives.length === 0, stamped: false, source: origin.id, survivors,
      honors, engaged, remainingCaptives: captives.slice(1), captiveDispositions: {},
      decision: battle.decision, statistics, pursuitCaptures: battle.pursuit?.captures,
    }
    return this.result
  }
  settle() {
    const b = this.battle,
      c = this.target,
      s = this.origin
    if (!b || !c || !s || !['won', 'lost'].includes(b.phase) || this.result)
      return this.result
    const won = b.phase === 'won',
      mvp = this.active[b.clip().mvp],
      before = mvp.rating
    const loss =
      won && b.own >= b.enemy && b.survivors(true) >= b.own * 0.95 ? 35 : 45
    this.active.forEach((h) => {
      if (h.stamina < 40 && this.rng.next() < 0.35) h.injured = 2
      h.stamina = Math.max(0, h.stamina - loss)
      grow(h, h.specialty, h === mvp && won ? 1.6 : 0.5)
    })
    const survivors = b.survivors(true)
    c.soldiers = b.survivors(false)
    if (!won) s.soldiers += survivors
    const captive =
      won && b.caught
        ? hero('capt-' + c.commander, c.commander, 29, 78.8, 92)
        : undefined
    this.result = {
      won,
      city: c.name,
      mvp,
      before,
      after: mvp.rating,
      captive,
      dealt: !captive,
      stamped: false,
      source: s.id,
      survivors,
    }
    return this.result
  }
  terms(selected: number[]) {
    const bits = [...new Set(selected)].map((i) => offers[i]).filter(Boolean)
    return {
      cost: bits.reduce((s, b) => s + b.cost, 0),
      will: Math.min(
        100,
        42 +
          (this.favor[this.result?.captive?.name ?? this.target?.commander ?? ''] ?? 0) +
          bits.reduce((s, b) => s + b.value, 0),
      ),
    }
  }
  dispose(action: Disposition, chips: number[] = []) {
    const r = this.result,
      h = r?.captive
    if (!r || r.dealt || !h || !this.target) return false
    const { cost, will } = this.terms(chips),
      owner = this.target.owner
    if (action === 'recruit') {
      if (will < 80 || cost > this.silver || this.roster.some((officer) => officer.id === h.id)) return false
      this.silver -= cost
      this.reserve[owner] += cost
      this.roster.push(h)
      this.usedNames.add(h.name)
      if (this.threeLaneExpedition) {
        this.log.unshift(h.name + '受印归附，归入大军名册。')
      }
    }
    if (action === 'ransom') {
      const cash = Math.min(450, this.reserve[owner])
      this.reserve[owner] -= cash
      this.silver += cash
    }
    if (action === 'release')
      this.favor[h.name] = (this.favor[h.name] ?? 0) + 15
    r.disposition = action
    if (r.captiveDispositions) r.captiveDispositions[h.name] = action
    const next = r.remainingCaptives?.shift()
    if (next) r.captive = next
    r.dealt = !next
    return true
  }
  stamp() {
    const r = this.result,
      c = this.target
    if (!r || !c || !r.dealt || r.stamped) return false
    if (r.won) {
      const refuge = this.cities.find((s) => s !== c && s.owner === c.owner)
      if (refuge) refuge.soldiers += c.soldiers
      else this.dispersed += c.soldiers
      if ((r.captiveDispositions ? r.captiveDispositions[c.commander] : r.disposition) !== 'recruit') {
        if (refuge) {
          this.displaced.push({ name: refuge.commander, owner: refuge.owner })
          refuge.commander = c.commander
        } else this.displaced.push({ name: c.commander, owner: c.owner })
      }
      c.owner = 'shu'
      c.soldiers = r.survivors
      c.commander = r.mvp.name
      this.log.unshift('克复' + c.name + '，新军入驻。')
    }
    r.stamped = true
    this.battle = undefined
    this.threeLaneBattle = undefined
    this.advanceTurn(r.engaged ?? this.lineup)
    return true
  }
  dispersed = 0
  advanceTurn(fought: string[] = []) {
    if (this.inBattle || this.result && !this.result.stamped || (!this.threeLaneExpedition && this.south === 0)) return false
    this.turn++
    this.roster.forEach((h) => {
      if (!h.captured && !fought.includes(h.id)) {
        h.stamina = Math.min(100, h.stamina + 30)
        h.injured = Math.max(0, h.injured - 1)
      }
    })
    this.trained = []
    if (this.threeLaneExpedition) this.grain += 180
    if ((this.turn - 1) % 3 === 0) this.renew(false)
    for (const m of this.marches.filter((m) => m.arrival <= this.turn)) {
      if (m.southbound) {
        this.siege = m.troops
        this.log.unshift('曹操率' + m.troops + '精锐进抵新野，城外扎营。')
        continue
      }
      const c = this.cities.find((v) => v.id === m.to)!
      if (c.owner === m.owner) c.soldiers += m.troops
      else {
        const def = c.soldiers
        if (m.troops > def) {
          c.owner = m.owner
          c.commander = m.owner === 'wei' ? '曹仁' : '韩当'
          c.soldiers = m.troops - def
        } else c.soldiers -= m.troops
      }
      this.log.unshift(
        factions[m.owner] +
          '抵达' +
          c.name +
          '，' +
          factions[c.owner] +
          '据城。',
      )
    }
    this.marches = this.marches.filter((m) => m.arrival > this.turn)
    if (this.south === 0) return true
    const base = this.northernBase()
    if (this.south === 1 && base && base.soldiers > 0) {
      const troops = Math.min(3200, base.soldiers)
      base.soldiers -= troops
      base.commander = '荀彧'
      this.marches.push({
        from: base.id,
        to: 'xin',
        owner: 'wei',
        troops,
        arrival: this.turn + 1,
        southbound: true,
      })
      this.log.unshift(
        '曹操亲率' + troops + '精锐离开' + base.name + '，直取新野。',
      )
    }
    for (const owner of ['wei', 'wu'] as const) {
      const candidates = this.cities.filter(
        (c) => c.owner === 'local' && !this.marches.some((m) => m.to === c.id),
      )
      for (const dest of candidates) {
        const src = this.cities.find(
          (s) =>
            s.owner === owner &&
            s !== base &&
            s.soldiers * 0.8 > dest.soldiers &&
            roads.some((p) => p.includes(s.id) && p.includes(dest.id)),
        )
        if (!src) continue
        const troops = Math.floor(src.soldiers * 0.8)
        src.soldiers -= troops
        this.marches.push({
          from: src.id,
          to: dest.id,
          owner,
          troops,
          arrival: this.turn + 1,
        })
        this.log.unshift(
          src.name +
            '发兵' +
            troops +
            '，' +
            factions[owner] +
            '进军' +
            dest.name +
            '。',
        )
        break
      }
    }
    return true
  }
}
