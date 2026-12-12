import { Battle } from './battle'
import { battleOfficerId, campaignOfficerId, completeCamp, initialCamp, type CampFormation } from './campFormation'
import { defenderDoctrine, REHEARSAL_OPPONENTS, type RehearsalOpponentId } from './rehearsalOpponents'
import { DEFAULT_FORMATION, EXPEDITION_SEED, LANES, ROSTER, ThreeLaneBattle, survivingTroops, type BattleSetup, type Formation, type Officer } from './threeLaneBattle'
import { IRON_WALL_REQUIREMENTS, ironWallRank, practiceFrom, type BattleStats, type FieldPractice, type IronWallLevel, type IronWallProgress } from './battleStats'
import { ABILITIES, ABILITY_LABELS, growthProfile, learningRate, officerAbilities, officerBehavior, practiceRating, type Ability } from './officerAbilities'
import { CAMP_SEATS, RECOVERY_COST, REST_STAMINA, courseOutlook, recoveryOutlook, type CampActivity, type CampAssignment } from './trainingCamp'
import { chargeSilver, EXPEDITION_TARGET_PRICING, quoteScenario, type PriceRule } from './economy'
import { TOURNAMENT_FINISH, TOURNAMENT_ROUNDS, tournamentCity, tournamentSchedule, type Tournament } from './shortTournament'
import type { BattleDecision, PursuitCapture } from './battleDecision'
import { fillRecruitProfile, fitsRecruitFocus, RECRUIT_FOCUS, type RecruitFocus } from './recruiting'
import { garrisonTotal, garrisonUnitReady, type Garrison, type GarrisonUnit, type TroopMovement } from './garrison'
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
  ironWall?: IronWallProgress & { addedRounds?: number; addedImpacts?: number; protection?: number; level?: IronWallLevel }
  promotion?: number
  returnedFromCapture?: true
  condition?: Pick<Hero, 'stamina' | 'injured' | 'captured'>
}
const army = ROSTER.filter((s) => s.side === 'shu')
const defenders = ROSTER.filter((s) => s.side === 'wei')
const expeditionTroops = army.reduce((sum, s) => sum + s.maxTroops, 0)
const garrisonTroops = defenders.reduce((sum, s) => sum + s.maxTroops, 0)
const initialRating: Record<number, number> = { 4: 59, 5: 71, 6: 88, 7: 94 }
const REST_GRAIN = 180
const BESIEGED_REST_GRAIN = 60
const SERIOUS_INJURY_TURNS = 3
const REST_REPLACEMENTS = 150
export { campaignOfficerId } from './campFormation'

function distribute(total: number, weights: number[]) {
  const sum = weights.reduce((count, weight) => count + weight, 0)
  if (!sum) return weights.map(() => 0)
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
  return !!h.army && !h.injured && !h.captured && h.trained !== turn && (h.campUntil ?? 0) <= turn &&
    (h.army.role === 'strategist' || h.army.troops > 0)
}
export interface Result {
  won: boolean
  defense?: true
  tournamentRound?: number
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
  relief?: true
  from: string
  to: string
  owner: Faction
  troops: number
  arrival: number
}
const savedFields = ['cities', 'turn', 'silver', 'grain', 'morale', 'reserve', 'roster', 'lineup', 'board', 'opened', 'dry',
  'issue', 'log', 'marches', 'siege', 'displaced', 'favor', 'trained', 'formation', 'result', 'dispersed', 'recruitFocus', 'recruitFocusTurn',
  'garrisons', 'troopMovements', 'siegeSource', 'campAssignments', 'tournament'] as const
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
  recruitFocus: RecruitFocus = 'open'
  recruitFocusTurn = 0
  garrisons: Record<string, Garrison> = {}
  troopMovements: TroopMovement[] = []
  log = ['新野军旗初立，探马已至宛城。']
  marches: March[] = []
  siege = 0
  siegeSource?: string
  displaced: { name: string; owner: Faction }[] = []
  favor: Record<string, number> = {}
  trained: string[] = []
  campAssignments: CampAssignment[] = []
  tournament?: Tournament
  battle?: Battle
  threeLaneBattle?: ThreeLaneBattle
  target?: City
  origin?: City
  result?: Result
  usedNames = new Set<string>()
  private battleTournamentRound?: number
  private expeditionPrep?: {
    troops: number
    grain: number
    silver: number
    previous: Pick<Campaign, 'target' | 'origin' | 'result'>
  }
  private readonly rehearsalOpponent?: (typeof REHEARSAL_OPPONENTS)[number]
  constructor(seed = 207, readonly threeLaneExpedition = false, readonly rehearsal = false, opponent?: RehearsalOpponentId) {
    this.rng = new Random(seed)
    if (threeLaneExpedition) {
      for (const officer of army) {
        const id = campaignOfficerId(officer.id)
        const existing = this.roster.find((h) => h.id === id)
        const grade = rehearsal && id === 'dian-wei' ? 5 : officer.stars
        const commander = hero(id, officer.name, existing?.age ?? 28, initialRating[grade], existing?.cap ?? 98, existing?.skill)
        commander.army = { role: officer.role, arm: officer.arm, troops: officer.maxTroops, strengthLimit: officer.maxTroops, raider: officer.raider }
        if (existing) Object.assign(existing, commander)
        else this.roster.push(commander)
      }
      const advisor = this.roster.find((h) => h.id === 'liang')!
      advisor.army = { role: 'strategist' }
      const reserveCaptain = this.roster.find((h) => h.id === 'zhou')!
      reserveCaptain.army = { role: 'fighter', arm: 'infantry', troops: 840, strengthLimit: 840 }
      const chen = hero('chen-dao', '陈到', rehearsal ? 17 : 19, initialRating[4], rehearsal ? 96 : 89, undefined, '统御')
      chen.army = { role: 'tank', arm: 'shield', troops: 920, strengthLimit: 920 }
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
    this.roster.forEach((h) => {
      this.usedNames.add(h.name)
      this.initializeFieldGrowth(h)
    })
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
    campaign.normalizeCampAssignments()
    campaign.target = campaign.cities.find((city) => city.id === save.targetId) ?? tournamentCity(save.targetId ?? '')
    campaign.origin = campaign.cities.find((city) => city.id === save.originId)
    const match = (officer: Hero) => campaign.roster.find((h) => h.id === officer.id) ?? officer
    campaign.board = campaign.board.map((sign) => sign && match(sign))
    campaign.usedNames = new Set(campaign.roster.map((officer) => officer.name))
    if (campaign.result) {
      campaign.result.mvp = match(campaign.result.mvp)
      for (const honor of campaign.result.honors ?? []) honor.officer = match(honor.officer)
    }
    for (const officer of campaign.roster) {
      campaign.initializeFieldGrowth(officer)
      const profile = fieldOfficer(officer)
      if (!profile || profile.strengthLimit !== undefined) continue
      const initial = army.find((entry) => entry.id === battleOfficerId(officer.id))?.maxTroops
      profile.strengthLimit = Math.max(profile.troops, initial ?? (officer.id === 'zhou' ? 840 : officer.id === 'chen-dao' ? 920 : profile.troops))
    }
    campaign.migrateGarrison()
    campaign.migrateTournamentCaptures()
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
    if (tournamentCity(c.id)) return this.cities.find((city) => city.id === 'xin' && city.owner === 'shu')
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
    if (!Number.isInteger(i) || i < 0 || i > 2 || this.opened[i] || this.inBattle) return
    const unavailable = new Set([...this.usedNames, ...this.board.flatMap((h) => h ? [h.name] : [])])
    const pool = [
      hero('jiangwei', '姜维', 17, 56, 97, undefined, '统御'),
      hero('luxun', '陆逊', 18, 59, 95, undefined, '谋略'),
      hero('liao', '廖化', 20, 68, 84),
      hero('lei', '雷铜', 25, 63, 76),
      hero('yi', '伊籍', 29, 65, 81, undefined, '治政'),
    ].filter((h) => !unavailable.has(h.name) && (!this.threeLaneExpedition || fitsRecruitFocus(h.id, this.recruitFocus)))
    const must = this.dry >= 9
    let h: Hero
    if (pool.length && this.rng.next() < 0.75) {
      const list = must ? pool.filter((p) => stars(p.cap) >= 6) : pool
      h = list[this.rng.int(list.length)] ?? this.cadet(must, unavailable)
    } else h = this.cadet(must, unavailable)
    if (this.threeLaneExpedition) {
      h.army = fillRecruitProfile(h, this.recruitFocus, this.rng.int(12))
      this.recruitFocusTurn = this.turn
    }
    this.dry = stars(h.cap) >= 6 ? 0 : this.dry + 1
    this.board[i] = h
    this.opened[i] = true
    if (!this.threeLaneExpedition) this.signRecruit(i)
    return h
  }

  chooseRecruitFocus(focus: RecruitFocus) {
    if (this.inBattle || this.recruitFocusTurn === this.turn || !Object.hasOwn(RECRUIT_FOCUS, focus)) return false
    this.recruitFocus = focus
    return true
  }

  signRecruit(index: number) {
    const h = this.board[index]
    if (this.inBattle || !h || this.usedNames.has(h.name)) return false
    this.usedNames.add(h.name)
    this.roster.push(h)
    const home = this.cities.find(({ id, owner }) => id === 'xin' && owner === 'shu')
      ?? this.cities.find(({ owner }) => owner === 'shu')
    const troops = fieldOfficer(h)?.troops ?? 0
    if (home && troops) {
      this.addCityTroops(home, troops)
      this.recordTroopMovement(h.name + '所部', home.name, troops, 'arrival')
    }
    return true
  }

  private cadet(must: boolean, unavailable: ReadonlySet<string>) {
    const given = ['珩', '岳', '衡', '昭', '昂', '恪', '烈', '朗', '瑾', '晟'],
      family = ['韩', '杜', '许', '邵', '杨', '陈', '凌', '沈', '顾', '何']
    let n = this.rng.int(100)
    while (
      unavailable.has(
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
    const charge = chargeSilver(this.silver, quoteScenario('legacyTraining'))
    if (
      this.threeLaneExpedition || this.inBattle ||
      !h ||
      h.injured || h.captured ||
      h.campUntil && h.campUntil > this.turn ||
      h.attrs[attr] >= h.cap ||
      this.lineup.includes(id) ||
      this.trained.includes(id) ||
      this.trained.length >= 2 ||
      !charge.ok
    )
      return false
    this.silver = charge.balance
    this.trained.push(id)
    h.trained = this.turn
    grow(h, attr, 0.8 + this.rng.int(8) / 10)
    return true
  }
  combatAbilities(h: Hero) {
    return officerAbilities(fieldOfficer(h)?.identity ?? battleOfficerId(h.id), h.rating, h)
  }

  private initializeFieldGrowth(h: Hero) {
    const profile = fieldOfficer(h)
    if (!profile) return
    h.fieldGrowth ??= growthProfile(h, profile.identity ?? battleOfficerId(h.id))
    if (profile.role === 'tank' && profile.arm === 'shield') h.nativeIronWall ??= stars(h.rating) >= 5
  }

  combatPotential(h: Hero) {
    this.initializeFieldGrowth(h)
    return h.fieldGrowth?.limits ?? this.combatAbilities(h)
  }

  fieldBehavior(h: Hero) {
    const profile = fieldOfficer(h)
    if (profile) return profile.behavior ?? officerBehavior(profile.identity ?? battleOfficerId(h.id), profile.arm)
  }

  ironWallStatus(h: Hero) {
    const profile = fieldOfficer(h)
    if (profile?.role !== 'tank' || profile.arm !== 'shield') return
    this.initializeFieldGrowth(h)
    const protection = this.combatAbilities(h).protection
    if (h.nativeIronWall) return { kind: 'native' as const, protection, level: ironWallRank(protection) }
    if (this.fieldBehavior(h) !== 'hold') return
    const progress = h.ironWall ?? { coveredRounds: 0, impacts: 0 }
    return { kind: 'practice' as const, protection, progress, level: progress.learned ? ironWallRank(protection) : undefined }
  }

  private learnIronWall(h: Hero, squad: ThreeLaneBattle['squads'][number]) {
    const status = this.ironWallStatus(h)
    const requirements = IRON_WALL_REQUIREMENTS
    if (status?.kind !== 'practice' || status.progress.learned) return
    const protection = squad.abilities?.protection ?? 0
    const eligible = protection >= requirements.protection
    const rounds = eligible ? squad.numbers.protected : 0
    const impactTaken = eligible ? squad.numbers.impactTaken ?? 0 : 0
    const coveredRounds = Math.min(requirements.coveredRounds, status.progress.coveredRounds + rounds)
    const impacts = Math.min(requirements.impacts, status.progress.impacts + impactTaken)
    const learned: true | undefined = coveredRounds >= requirements.coveredRounds || impacts >= requirements.impacts ? true : undefined
    if (rounds || impactTaken) h.ironWall = { coveredRounds, impacts, learned }
    return { coveredRounds, impacts, learned, level: learned ? ironWallRank(protection) : undefined, addedRounds: coveredRounds - status.progress.coveredRounds,
      addedImpacts: impacts - status.progress.impacts, protection }
  }

  campAvailability(h: Hero, cost: number) {
    if (!this.threeLaneExpedition || this.inBattle || this.result && !this.result.stamped) return '待战后结算完毕'
    if (h.captured) return '被俘期间无法安排'
    if (h.campUntil && h.campUntil > this.turn) return '课程进行中 · 第 ' + h.campUntil + ' 旬归队'
    if (h.trained === this.turn) return '本旬已安排'
    if (this.campSeatsUsed >= CAMP_SEATS) return '训练营两席已满'
    if (!chargeSilver(this.silver, cost).ok) return '库银不足'
  }

  get campSeatsUsed() {
    return new Set([...this.trained, ...this.campAssignments.map(({ officerId }) => officerId)]).size
  }

  trainingOutlook(h: Hero, ability: Ability) {
    const current = this.combatAbilities(h)[ability], limit = this.combatPotential(h)[ability]
    const course = courseOutlook(h, current, limit, this.turn)
    const blocked = this.campAvailability(h, course.cost) ??
      (!fieldOfficer(h) ? '仅限带兵将领' : h.injured ? '养伤期间可先安排康复' : course.gain <= 0 ? '已到个人上限' : undefined)
    return { ...course, blocked }
  }

  private practiceBattle(h: Hero, ability: Ability, amount: number): FieldPractice {
    const applied = Math.round(Math.max(0, Math.min(amount, this.combatPotential(h)[ability] - this.combatAbilities(h)[ability])) * 10) / 10
    if (applied > 0) {
      h.battlePractice = { ...h.battlePractice, [ability]: Math.round(((h.battlePractice?.[ability] ?? 0) + applied) * 10) / 10 }
      h.rating = practiceRating(h, this.combatAbilities(h))
    }
    return { ability, amount: applied }
  }

  trainBattle(id: string, ability: Ability) {
    const h = this.campOfficer(id)
    if (!h || !ABILITIES.includes(ability)) return
    const course = this.trainingOutlook(h, ability)
    if (course.blocked) return
    return this.assignCamp(h, { kind: 'training', ability, gain: course.gain }, course.cost, course.dueTurn)
  }

  recoverOfficer(id: string) {
    const h = this.campOfficer(id)
    if (!h || !h.army || this.campAvailability(h, RECOVERY_COST) || !h.injured && h.stamina + REST_STAMINA >= 100) return
    return this.assignCamp(h, { kind: 'recovery' }, RECOVERY_COST, this.turn + 1)
  }

  private assignCamp(h: Hero, assignment: CampActivity, cost: number, dueTurn: number) {
    const charge = chargeSilver(this.silver, cost)
    if (!charge.ok) return false
    this.silver = charge.balance
    this.trained.push(h.id)
    h.trained = this.turn
    h.campUntil = dueTurn
    this.campAssignments.push({ ...assignment, officerId: h.id, turn: this.turn, dueTurn, cost })
    return true
  }

  private settleCamp(fought: string[]) {
    const recovered = new Set<string>()
    const pending: CampAssignment[] = []
    for (const assignment of this.campAssignments) {
      const h = this.campOfficer(assignment.officerId)
      if (!h || h.captured || fought.includes(h.id)) continue
      if (assignment.dueTurn > this.turn + 1) {
        pending.push(assignment)
        continue
      }
      h.campUntil = undefined
      h.trained = this.turn
      if (assignment.kind === 'recovery') {
        const outcome = recoveryOutlook(h, this.turn)
        h.stamina = outcome.stamina
        h.injured = outcome.injury
        recovered.add(h.id)
        this.log.unshift(h.name + '完成康复，体能 ' + h.stamina + '%，剩余伤期 ' + h.injured + ' 旬。')
      } else {
        const before = stars(h.rating)
        const practice = this.practiceBattle(h, assignment.ability, assignment.gain ?? 6 * learningRate(h.age))
        this.log.unshift(h.name + '完成特训，' + ABILITY_LABELS[practice.ability] + ' +' + practice.amount +
          (stars(h.rating) > before ? '，晋升' + stars(h.rating) + '星。' : '。'))
      }
    }
    this.campAssignments = pending
    return recovered
  }

  private normalizeCampAssignments() {
    const assignments = this.campAssignments ?? []
    const seen = new Set<string>()
    this.campAssignments = assignments.flatMap((assignment) => {
      const h = this.campOfficer(assignment.officerId)
      if (!h || seen.has(h.id) || !Number.isSafeInteger(assignment.turn) || assignment.turn < 1 || assignment.turn > this.turn) return []
      const dueTurn = assignment.dueTurn ?? assignment.turn + 1
      if (!Number.isSafeInteger(dueTurn) || dueTurn <= this.turn || dueTurn <= assignment.turn) return []
      if (assignment.kind !== 'recovery' && (assignment.kind !== 'training' || !ABILITIES.includes(assignment.ability))) return []
      const cost = assignment.cost ?? (assignment.kind === 'recovery' ? RECOVERY_COST : quoteScenario('legacyTraining'))
      seen.add(h.id)
      return [{ ...assignment, dueTurn, cost }]
    })
    const deadlines = new Map(this.campAssignments.map(({ officerId, dueTurn }) => [officerId, dueTurn]))
    for (const h of this.roster) h.campUntil = deadlines.get(h.id)
  }

  quoteExpeditionCost(committedTroops: number, override?: PriceRule) {
    return quoteScenario('expedition', committedTroops, override)
  }

  quoteRecruitmentCost(recruitedTroops: number, override?: PriceRule) {
    return quoteScenario('recruitment', recruitedTroops, override)
  }

  start(id: string) {
    const c = this.cities.find((c) => c.id === id)
    if (
      !c ||
      c.owner === 'shu' ||
      this.inBattle ||
      this.south === 0 ||
      this.active.some((h) => h.injured || h.captured || h.trained === this.turn || (h.campUntil ?? 0) > this.turn)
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

  isBesieged(city: City) {
    return this.threeLaneExpedition && !this.rehearsal && this.siege > 0 && city.id === 'xin' && city.owner === 'shu'
  }

  get restGrain() {
    return this.cities.some((city) => this.isBesieged(city)) ? BESIEGED_REST_GRAIN : REST_GRAIN
  }

  get canEnterTournament() {
    return this.threeLaneExpedition && !this.rehearsal && !this.tournament && !this.inBattle &&
      (!this.result || this.result.stamped) && this.cities.some(({ id, owner }) => id === 'xin' && owner === 'shu')
  }

  enterTournament() {
    if (!this.canEnterTournament) return false
    this.tournament = { enrolled: this.turn, results: [], silverAwarded: 0 }
    return true
  }

  get nextTournamentRound() {
    return this.remainingTournamentRounds[0]
  }

  get remainingTournamentRounds() {
    const cup = this.tournament
    return cup && !cup.finish ? tournamentSchedule(cup.enrolled).slice(cup.results.length) : []
  }

  private finishTournamentRound(outcome: Tournament['results'][number]) {
    const cup = this.tournament
    if (!cup || cup.finish) return
    cup.results.push(outcome)
    if (outcome === 'win' && cup.results.length < TOURNAMENT_ROUNDS.length) return
    cup.finish = outcome === 'missed' ? 'missed' : outcome === 'win' ? 'champion' :
      cup.results.length === 3 ? 'runner-up' : cup.results.length === 2 ? 'semifinalist' : 'first-round'
    cup.silverAwarded = { champion: 360, 'runner-up': 220, semifinalist: 100, 'first-round': 0, missed: 0 }[cup.finish]
    this.silver += cup.silverAwarded
    this.log.unshift('荆襄短届演武 · ' + TOURNAMENT_FINISH[cup.finish] + ' · 奖银 ' + cup.silverAwarded + '。')
  }

  private migrateTournamentCaptures() {
    const result = this.result
    if (result?.tournamentRound === undefined || !this.tournament) return
    const cupRound = TOURNAMENT_ROUNDS[result.tournamentRound]
    if (!cupRound) return
    const turnsSpentRecovering = Math.max(0, this.turn - (this.tournament.enrolled + cupRound.after + Number(result.stamped)))
    const captured = new Set(result.statistics?.units.filter((unit) => unit.side === 'shu' && unit.casualty === 'captured').map(({ id }) => id))
    for (const honor of result.honors ?? []) {
      if (!honor.condition?.captured || !captured.has(battleOfficerId(honor.officer.id))) continue
      honor.condition = { stamina: honor.condition.stamina, injured: SERIOUS_INJURY_TURNS }
      honor.returnedFromCapture = true
      if (!honor.officer.captured) continue
      delete honor.officer.captured
      honor.officer.injured = Math.max(0, SERIOUS_INJURY_TURNS - turnsSpentRecovering)
      if (!fieldOfficer(honor.officer)?.troops) honor.officer.pendingTournamentReplacements = true
    }
  }

  siegeAttackers() {
    const columns = defenders.filter((officer) => !officer.ambush && officer.reinforcementAt === undefined)
    const troops = distribute(this.siege, columns.map(({ maxTroops }) => maxTroops))
    const titles = ['北军盾卫', '北军主阵', '北军弓阵', '北军前骑', '北军前锋']
    return columns.flatMap((officer, index): Officer[] => troops[index] ? [{
      ...officer, id: 'xin-siege-' + officer.id, name: titles[index], maxTroops: troops[index],
      abilities: officerAbilities(officer.id, initialRating[officer.stars] ?? 60),
      behavior: officerBehavior(officer.id, officer.arm), openingOrder: 'push',
    }] : [])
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
    const garrison = managed ? this.garrisonOf(city) : undefined
    const wan = city.id === 'wan' && city.commander === '曹操'
    const cupRound = TOURNAMENT_ROUNDS.find(({ opponent }) => city.id === 'cup-' + opponent)
    const scenario = cupRound ? REHEARSAL_OPPONENTS.find(({ id }) => id === cupRound.opponent) : this.rehearsalOpponent
    const scenarioStars = cupRound || scenario?.id === city.id ? scenario?.stars : undefined
    const titles = ['盾将', '主将', '弓将', '轻骑将', '步军将', '枪阵将', '轻骑都尉']
    const officers = defenders.flatMap((officer, index) => {
      const slot = garrison?.units[officer.id]
      const maxTroops = garrison ? slot && garrisonUnitReady(slot, this.turn) ? slot.troops : 0 : amounts[index]
      if (maxTroops === 0) return []
      if (this.rehearsal && wan && officer.id === 'xu-chu') {
        return [{ ...officer, id: 'wei-engineer', name: '工兵屯长', stars: 4, potentialStars: 4, age: 32, maxTroops }]
      }
      if (this.rehearsal && wan && officer.id === 'xiahou-yuan') return [{ ...officer, stars: 5, maxTroops }]
      const name = index === 1 && !this.usedNames.has(city.commander) ? city.commander : city.name + titles[index]
      const grade = index === 1 ? 7 : officer.stars
      const stars = scenarioStars ? Math.max(scenarioStars.min, Math.min(scenarioStars.max, grade)) : grade
      return [wan && !this.usedNames.has(officer.name) ? { ...officer, maxTroops, defenderSlot: officer.id } :
        { ...officer, id: city.id + '-' + officer.id, name, maxTroops, stars, defenderSlot: officer.id }]
    })
    if (!managed) return officers
    const doctrine = defenderDoctrine(city.commander)
    return officers.map((officer) => {
      const index = defenders.findIndex((template) => template.id === (officer.defenderSlot ?? officer.id))
      const bows = city.commander === '周瑜' && (index === 2 || index === 4)
      const escort = city.commander === '周瑜' && index === 0
      const lane = doctrine && (escort || index === 2 && city.commander === '周瑜' || index === 3 && city.commander === '曹操')
        ? doctrine.lane : officer.lane
      const arm = bows ? 'archer' as const : officer.arm
      const defensive = city.commander === '文聘' && (arm === 'shield' || arm === 'spear' || index === 1)
      return { ...officer, arm, role: bows ? 'adc' : officer.role, lane,
        x: bows ? 17.55 : officer.x, offset: index === 2 && city.commander === '周瑜' ? 1.4 : officer.offset,
        abilities: this.defenderAbilities(city, officer),
        behavior: defensive || escort ? 'hold' : officerBehavior(defenderIdentity(city, officer), arm),
        openingOrder: defensive ? doctrine?.stance : city.commander === '曹操' && index === 3 ? 'attack' : undefined }
    })
  }

  garrisonOf(city: City) {
    const record = this.garrisons[city.id]
    return record?.owner === city.owner ? record : undefined
  }

  private migrateGarrison() {
    const city = this.target, result = this.result
    if (!city || city.owner === 'shu' || !result || result.tournamentRound !== undefined || result.won || this.garrisonOf(city) || !result.statistics) return
    const units: Record<string, GarrisonUnit> = {}
    const captured = new Set([...(result.pursuitCaptures ?? []).map(({ id }) => id),
      ...(result.decision?.turns.filter((turn) => turn.kind === 'captured').map(({ unitId }) => unitId) ?? [])])
    const injured = new Set(result.decision?.turns.filter((turn) => turn.kind === 'rout' && turn.text.includes('重伤')).map(({ unitId }) => unitId))
    const lastBattle = Math.max(1, this.turn - Number(result.stamped))
    let unrecorded = city.soldiers
    for (const row of result.statistics.units.filter(({ side }) => side === 'wei')) {
      const slot = defenders.find(({ id }) => row.id === id || row.id === city.id + '-' + id)?.id
      if (!slot) continue
      const isCaptured = row.casualty === 'captured' || captured.has(row.id)
      const troops = isCaptured ? 0 : Math.max(0, Math.min(row.survivors, unrecorded))
      unrecorded -= troops
      units[slot] = { troops, ceiling: row.full, captured: isCaptured ? true : undefined,
        injuredUntil: row.casualty === 'injured' || injured.has(row.id) ? lastBattle + 4 : undefined }
    }
    if (Object.keys(units).length) {
      this.garrisons[city.id] = { owner: city.owner, units, pool: unrecorded, lastBattle }
    }
  }

  private settleGarrison(city: City, battle: ThreeLaneBattle) {
    const record = this.garrisonOf(city) ?? { owner: city.owner, units: {}, pool: 0, lastBattle: this.turn }
    const units = record.units as Record<string, GarrisonUnit>
    for (const squad of battle.squads) {
      if (squad.side !== 'wei' || !squad.defenderSlot) continue
      const slot = squad.defenderSlot
      units[slot] = {
        troops: survivingTroops(squad), ceiling: units[slot]?.ceiling ?? squad.maxTroops,
        captured: squad.casualty === 'captured' ? true : undefined,
        injuredUntil: squad.casualty === 'injured' ? this.turn + 4 : undefined,
      }
    }
    record.lastBattle = this.turn
    this.garrisons[city.id] = record
    city.soldiers = garrisonTotal(record)
  }

  private recordTroopMovement(from: string, to: string, troops: number, kind: TroopMovement['kind']) {
    if (!troops) return
    this.troopMovements.unshift({ turn: this.turn, from, to, troops, kind })
    const text = kind === 'dispatch' ? '发往' : kind === 'arrival' ? '抵达' : '拨入'
    this.log.unshift('第' + this.turn + '旬 · ' + from + ' ' + text + ' ' + to + ' ' + troops + ' 兵。')
  }

  private addCityTroops(city: City, troops: number) {
    city.soldiers += troops
    const record = this.garrisonOf(city)
    if (record) record.pool += troops
  }

  private removeCityTroops(city: City, troops: number) {
    city.soldiers -= troops
    const record = this.garrisonOf(city)
    if (!record) return
    const unassigned = Math.min(record.pool, troops)
    record.pool -= unassigned
    const units = Object.values(record.units)
    const shares = distribute(troops - unassigned, units.map((unit) => unit.troops))
    units.forEach((unit, index) => { unit.troops -= shares[index] })
  }

  private settleReplacements() {
    for (const city of this.cities) {
      const record = city.owner !== 'shu' && this.garrisonOf(city)
      if (!record) continue
      const units = defenders.flatMap((template) => {
        const unit = record.units[template.id]
        return unit && garrisonUnitReady(unit, this.turn) && unit.troops < unit.ceiling ? [{ template, unit }] : []
      })
      const fit = units.map(({ unit }) => unit.ceiling - unit.troops)
      const need = fit.reduce((sum, troops) => sum + troops, 0)
      const assigned = Math.min(need, record.pool)
      const allotments = distribute(assigned, fit)
      units.forEach(({ template, unit }, i) => {
        unit.troops += allotments[i]
        const display = this.defenderPlan(city, true).find(({ defenderSlot }) => defenderSlot === template.id)?.name ?? template.name
        this.recordTroopMovement(city.name + '守军后营', city.name + '·' + display, allotments[i], 'assignment')
      })
      record.pool -= assigned
      if (need - assigned < 100 || this.marches.some((march) => march.to === city.id && march.relief)) continue
      const sendable = this.cities.flatMap((source) => {
        if (source.owner !== city.owner || source === city ||
            !roads.some((road) => road.includes(source.id) && road.includes(city.id))) return []
        const sourceGarrison = this.garrisonOf(source)
        const vacant = sourceGarrison && Object.values(sourceGarrison.units).reduce((sum, unit) =>
          sum + (unit.captured ? 0 : unit.ceiling - unit.troops), 0)
        const available = Math.min(source.soldiers - 800, sourceGarrison ? sourceGarrison.pool - (vacant ?? 0) : 240)
        return available >= 100 ? [{ source, available }] : []
      })
      const relief = sendable[0]
      if (!relief) continue
      const { source, available } = relief
      const troops = Math.min(240, need - assigned, available)
      this.removeCityTroops(source, troops)
      this.marches.push({ from: source.id, to: city.id, owner: city.owner, troops, arrival: this.turn + 1, relief: true })
      this.recordTroopMovement(source.name, city.name, troops, 'dispatch')
    }
  }

  private restFriendlyTroops() {
    const units = this.roster.flatMap((hero) => {
      const army = fieldOfficer(hero)
      return army && !hero.captured ? [{ hero, army }] : []
    })
    const home = this.cities.find((city) => city.id === 'xin' && city.owner === 'shu')
    if (!home) return
    const enrolled = units.reduce((sum, { army }) => sum + army.troops, 0)
    let pool = Math.max(0, home.soldiers - enrolled)
    let budget = REST_REPLACEMENTS
    const returning = units.filter(({ hero }) => hero.pendingTournamentReplacements && !hero.injured)
    const starters = new Set(this.formation.starters.flatMap((id) => id ? [campaignOfficerId(id)] : []))
    const donors = returning.length ? units.filter(({ hero }) => !hero.injured && !hero.pendingTournamentReplacements &&
      (hero.campUntil ?? 0) <= this.turn && hero.trained !== this.turn - 1 && !starters.has(hero.id)) : []
    const drafts = distribute(budget, returning.map(({ army }) => army.strengthLimit ?? 0))
    for (const [i, { hero, army }] of returning.entries()) {
      const need = Math.min(drafts[i], Math.max(0, (army.strengthLimit ?? army.troops) - army.troops))
      const fresh = Math.min(pool, need)
      pool -= fresh
      army.troops += fresh
      budget -= fresh
      this.recordTroopMovement(home.name + '未编城兵', hero.name, fresh, 'assignment')
      let remaining = need - fresh
      for (const donor of donors) {
        if (!remaining) break
        const retained = Math.ceil((donor.army.strengthLimit ?? donor.army.troops) / 2)
        const lent = Math.min(remaining, Math.max(0, donor.army.troops - retained))
        donor.army.troops -= lent
        army.troops += lent
        budget -= lent
        remaining -= lent
        this.recordTroopMovement(donor.hero.name + '所部', hero.name, lent, 'assignment')
      }
      if (army.troops) delete hero.pendingTournamentReplacements
    }
    const recruits = Math.min(budget, pool)
    const vacancies = units.map(({ hero, army }) => hero.injured ? 0 : Math.max(0, (army.strengthLimit ?? army.troops) - army.troops))
    const assigned = distribute(Math.min(recruits, vacancies.reduce((sum, need) => sum + need, 0)), vacancies)
    units.forEach(({ hero, army }, i) => {
      army.troops += assigned[i]
      this.recordTroopMovement(home.name + '未编城兵', hero.name, assigned[i], 'assignment')
    })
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
        identity: profile.identity, ironWall: managed && profile.arm === 'shield' ? this.ironWallStatus(commander)?.level ?? 0 : undefined,
        abilities: managed ? this.combatAbilities(commander) : undefined,
        behavior: managed ? this.fieldBehavior(commander) : undefined, maxTroops: allotment[index], stars: stars(commander.rating), age: commander.age, potentialStars: stars(commander.cap),
        lane: original?.lane ?? 'mid', offset: original?.offset ?? 0, x: original?.x ?? -5.2 }
    })
    const stamina = Object.fromEntries(ordered.map(([id, commander]) => [id, commander.stamina]))
    return { officers, stamina, committed, supply }
  }

  planThreeLane(formation: Formation, targetId = 'wan') {
    const round = this.nextTournamentRound
    const cup = round?.city.id === targetId ? round : undefined
    const target = cup?.city ?? this.cities.find((c) => c.id === targetId)
    if (!target || !this.threeLaneExpedition || this.inBattle || this.result && !this.result.stamped) return
    if (cup && (this.turn !== cup.turn || formation.rules !== 'manager')) return
    const defense = this.isBesieged(target)
    if (defense ? formation.rules !== 'manager' || this.field(target) < 60 : !this.canExpedition(target)) return
    const origin = defense ? target : this.source(target)!
    const ids = [...formation.starters, ...formation.reserves]
    if (formation.starters.length !== DEFAULT_FORMATION.starters.length ||
        formation.reserves.length > DEFAULT_FORMATION.reserves.length ||
        new Set(ids.map(campaignOfficerId)).size !== ids.length ||
        formation.lanes && (formation.lanes.length !== 5 || formation.lanes.some((lane) => !LANES.includes(lane)))) return

    const advisor = this.campOfficer(formation.advisor ?? 'liang')
    if (!advisor || advisor.army?.role !== 'strategist' || !fitForCamp(advisor, this.turn)) return
    const managed = formation.rules === 'manager'
    const { officers, stamina, committed, supply } = this.musterThreeLane(ids, origin, managed)
    if (officers.length !== ids.length || this.grain < supply || officers.some(({ maxTroops }) => maxTroops < 1)) return
    const silverCost = this.quoteExpeditionCost(committed, EXPEDITION_TARGET_PRICING[target.id])
    const canPaySilver = chargeSilver(this.silver, silverCost).ok
    const opponents = defense ? this.siegeAttackers() : this.defenderPlan(target, managed)
    const total = committed + (defense ? this.siege : target.soldiers)
    const setup: BattleSetup = {
      officers: [...officers, ...opponents], city: target.name,
      enemyName: defense ? '魏' : ({ wei: '魏', wu: '吴', local: '守' } as const)[target.owner as Exclude<Faction, 'shu'>],
      morale: this.expeditionMorale,
      ...((cup || this.rehearsalOpponent?.id === target.id) && { capEnemyFrontline: true }),
      ...(managed && { objective: {
        scale: total <= 8000 ? 'small' : total <= 18000 ? 'regular' : 'large',
        defender: defense ? 'shu' : 'wei', castleDefense: cup ? 0 : 0.08,
      } }),
      advisor: { id: battleOfficerId(advisor.id), name: advisor.name, strategy: Math.round(55 + advisor.attrs.谋略 * 0.28) },
    }
    return { setup, formation, stamina, committed, supply, silverCost, canPaySilver, target, origin,
      tournamentRound: cup ? this.tournament!.results.length : undefined }
  }

  startThreeLane(formation: Formation, targetId = 'wan') {
    const plan = this.planThreeLane(formation, targetId)
    if (!plan) return
    const { setup, stamina, target, origin, committed, supply, silverCost, tournamentRound } = plan
    const charge = chargeSilver(this.silver, silverCost)
    if (!charge.ok) return
    this.threeLaneBattle = new ThreeLaneBattle(EXPEDITION_SEED, formation, stamina, setup)
    this.expeditionPrep = { troops: committed, grain: supply, silver: silverCost,
      previous: { origin: this.origin, target: this.target, result: this.result } }
    this.origin = origin
    this.target = target
    this.battleTournamentRound = tournamentRound
    this.result = undefined
    origin.soldiers -= committed
    this.grain -= supply
    this.silver = charge.balance
    return this.threeLaneBattle
  }

  cancelUnstartedBattle() {
    const battle = this.threeLaneBattle, prep = this.expeditionPrep
    if (!battle || battle.tick > 0 || !this.origin || !prep) return false
    this.origin.soldiers += prep.troops
    this.grain += prep.grain
    this.silver += prep.silver
    this.expeditionPrep = undefined
    Object.assign(this, prep.previous)
    this.threeLaneBattle = undefined
    this.battleTournamentRound = undefined
    return true
  }

  settleThreeLane() {
    const battle = this.threeLaneBattle, city = this.target, origin = this.origin
    if (!battle?.winner || !city || !origin || this.result) return this.result
    this.expeditionPrep = undefined
    const won = battle.winner === 'shu'
    const tournamentRound = this.battleTournamentRound
    const tournament = tournamentRound !== undefined
    const defense = city === origin && battle.objective?.defender === 'shu'
    const score = (damage: number, adjustment: number) => Math.round(10 * Math.max(0, Math.min(10,
      5.4 + (won ? 0.8 : 0) + Math.min(2.8, damage / 430) + adjustment,
    ))) / 10
    const engaged: string[] = []
    const ratings = new Map(this.roster.map(({ id, rating }) => [id, rating]))
    const honors = battle.squads.filter((s) => s.side === 'shu').map((s): BattleHonor => {
      const officer = this.campOfficer(s.id)!
      if (!s.deployed) return { officer, score: null, damage: 0, survivors: s.maxTroops }
      engaged.push(officer.id)
      // A tactical breather readies a squad for another sortie. Only a campaign turn restores those reserves of stamina.
      const fieldStamina = Math.min(officer.stamina, s.stamina - s.campStaminaGained)
      officer.stamina = Math.max(0, Math.floor(fieldStamina + 1e-8))
      const returnedFromCapture = tournament && s.casualty === 'captured'
      if (s.casualty === 'injured' || returnedFromCapture) officer.injured = SERIOUS_INJURY_TURNS
      if (s.casualty === 'captured' && !tournament) officer.captured = true
      const survivors = survivingTroops(s)
      const profile = fieldOfficer(officer)!
      profile.troops = Math.max(0, profile.troops - (s.maxTroops - survivors))
      if (returnedFromCapture && !profile.troops) officer.pendingTournamentReplacements = true
      const ironWall = battle.managed ? this.learnIronWall(officer, s) : undefined
      const ability = battle.managed ? practiceFrom(s.numbers, s.arm) : undefined
      const practice = ability && this.practiceBattle(officer, ability, 0.8 * learningRate(officer.age))
      const grade = stars(officer.rating)
      return {
        officer, damage: s.damageDealt, survivors,
        score: score(s.damageDealt, 0.42 * (survivors / s.maxTroops) + 0.34 * s.flankHits - (s.casualty ? 1.3 : 0)
          + Math.min(0.9, s.numbers.protected / 12 + s.numbers.counters / 25 + (s.arm === 'shield' ? s.numbers.taken / 2000 : 0))),
        practice, ironWall, promotion: grade > stars(ratings.get(officer.id)!) ? grade : undefined,
        returnedFromCapture: returnedFromCapture ? true : undefined,
      }
    })
    const strategist = this.campOfficer(battle.advisor.id)!
    if (battle.strategyCasts > 0) {
      engaged.push(strategist.id)
      strategist.stamina = Math.max(0, strategist.stamina - battle.strategyCasts * 6)
    }
    const fogImpact = battle.strategyFogStops + battle.strategyChargeStops
    const advisorScore = battle.strategyCasts ? battle.objective
      ? battle.strategyDamage > 0 || fogImpact > 0 ? score(battle.strategyDamage, Math.min(1.2, fogImpact * 0.16)) : 0
      : score(battle.strategyDamage, battle.strategyCasts * 0.2) : null
    honors.push({ officer: strategist, score: advisorScore, damage: battle.strategyDamage, survivors: null })
    const scored = honors.filter((honor): honor is BattleHonor & { score: number } => honor.score !== null)
    const mvp = scored.reduce((best, item) => item.score > best.score ? item : best).officer
    const before = ratings.get(mvp.id)!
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
    if (tournament) {
      origin.soldiers += survivors
      this.log.unshift(city.commander + '一战' + (won ? '告捷' : '失利') + '，所部余兵 ' + survivors + ' 人归营。')
    } else if (defense) {
      origin.soldiers += survivors
      const enemyLeft = battle.squads.filter(({ side }) => side === 'wei').reduce((sum, unit) => sum + survivingTroops(unit), 0)
      if (won) {
        const refuge = this.cities.find(({ id, owner }) => id === (this.siegeSource ?? 'xu') && owner === 'wei') ?? this.northernBase()
        if (refuge) {
          this.addCityTroops(refuge, enemyLeft)
          this.recordTroopMovement('新野城外', refuge.name, enemyLeft, 'arrival')
        } else this.dispersed += enemyLeft
        this.log.unshift('新野守军击退北军，城围已解。')
      } else this.log.unshift('新野迎战失利，城外尚有北军 ' + enemyLeft + ' 人。')
      this.siege = won ? 0 : enemyLeft
    } else if (battle.objective && !this.rehearsal) this.settleGarrison(city, battle)
    else city.soldiers = battle.strength('wei')
    if (!won && !defense && !tournament) origin.soldiers += survivors
    this.morale = Math.max(55, Math.min(100, this.morale + (won ? 4 : -10)))
    const captured = won && !tournament ? new Set(battle.pursuit?.captured ?? []) : new Set<string>()
    if (won && battle.objective && !this.rehearsal && !tournament) for (const squad of battle.squads) {
      if (squad.side === 'wei' && squad.state === 'captured') captured.add(squad.id)
    }
    const captives = [...captured].map((id) => {
      const prisoner = battle.unit(id)!
      const officer = hero('capt-' + id, prisoner.name, prisoner.age ?? 29, initialRating[prisoner.stars] ?? 75,
        prisoner.potentialStars ? initialRating[prisoner.potentialStars] : 97)
      officer.army = { arm: prisoner.arm, role: prisoner.role, raider: prisoner.raider, identity: prisoner.identity ?? prisoner.id,
        troops: Math.floor(prisoner.troops), strengthLimit: prisoner.maxTroops }
      return officer
    })
    this.result = {
      won, city: city.name, mvp, before, after: mvp.rating, captive: captives[0],
      dealt: captives.length === 0, stamped: false, source: origin.id, survivors,
      honors, engaged, remainingCaptives: captives.slice(1), captiveDispositions: {},
      decision: battle.decision, statistics, pursuitCaptures: battle.pursuit?.captures, tournamentRound,
      ...(defense && { defense: true as const }),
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
        const troops = fieldOfficer(h)?.troops ?? 0
        if (this.origin && troops) {
          this.addCityTroops(this.origin, troops)
          if (!this.rehearsal) this.recordTroopMovement(h.name + '归附所部', this.origin.name, troops, 'arrival')
        }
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
    if (r.tournamentRound !== undefined) this.finishTournamentRound(r.won ? 'win' : 'loss')
    else if (r.won && !r.defense) {
      const refuge = this.cities.find((s) => s !== c && s.owner === c.owner)
      if (refuge) {
        this.addCityTroops(refuge, c.soldiers)
        if (this.threeLaneExpedition && !this.rehearsal) this.recordTroopMovement(c.name, refuge.name, c.soldiers, 'arrival')
      }
      else this.dispersed += c.soldiers
      const commanderCaptured = this.garrisonOf(c)?.units['cao-cao']?.captured
      if (!commanderCaptured && (r.captiveDispositions ? r.captiveDispositions[c.commander] : r.disposition) !== 'recruit') {
        if (refuge) {
          this.displaced.push({ name: refuge.commander, owner: refuge.owner })
          refuge.commander = c.commander
        } else this.displaced.push({ name: c.commander, owner: c.owner })
      }
      delete this.garrisons[c.id]
      c.owner = 'shu'
      c.soldiers = r.survivors
      c.commander = r.mvp.name
      this.log.unshift('克复' + c.name + '，新军入驻。')
    }
    r.stamped = true
    this.battle = undefined
    this.threeLaneBattle = undefined
    this.battleTournamentRound = undefined
    this.advanceTurn(r.engaged ?? this.lineup)
    return true
  }
  dispersed = 0
  advanceTurn(fought: string[] = []) {
    if (this.inBattle || this.result && !this.result.stamped || (!this.threeLaneExpedition && this.south === 0)) return false
    if (this.nextTournamentRound?.turn === this.turn) this.finishTournamentRound('missed')
    const recovered = this.settleCamp(fought)
    this.turn++
    this.roster.forEach((h) => {
      if (!h.captured && !fought.includes(h.id) && !recovered.has(h.id)) {
        h.stamina = Math.min(100, h.stamina + REST_STAMINA)
        h.injured = Math.max(0, h.injured - 1)
      }
    })
    this.trained = []
    if (this.threeLaneExpedition) this.grain += fought.length ? REST_GRAIN : this.restGrain
    if ((this.turn - 1) % 3 === 0) this.renew(false)
    for (const m of this.marches.filter((m) => m.arrival <= this.turn)) {
      if (m.southbound) {
        this.siege = m.troops
        this.siegeSource = m.from
        this.log.unshift('曹操率' + m.troops + '精锐进抵新野，城外扎营。')
        continue
      }
      const c = this.cities.find((v) => v.id === m.to)!
      const sourceName = this.cities.find(({ id }) => id === m.from)?.name ?? m.from
      if (c.owner === m.owner) {
        this.addCityTroops(c, m.troops)
        if (this.threeLaneExpedition && !this.rehearsal) this.recordTroopMovement(sourceName, c.name, m.troops, 'arrival')
      }
      else {
        if (m.relief) {
          const source = this.cities.find(({ id, owner }) => id === m.from && owner === m.owner) ??
            this.cities.find((city) => city.owner === m.owner)
          if (source) {
            this.addCityTroops(source, m.troops)
            this.recordTroopMovement('原援' + c.name + '部', source.name, m.troops, 'arrival')
          } else this.dispersed += m.troops
          continue
        }
        const def = c.soldiers
        if (m.troops > def) {
          delete this.garrisons[c.id]
          c.owner = m.owner
          c.commander = m.owner === 'wei' ? '曹仁' : '韩当'
          c.soldiers = m.troops - def
        } else this.removeCityTroops(c, m.troops)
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
    if (this.threeLaneExpedition && !this.rehearsal) {
      if (!fought.length) this.restFriendlyTroops()
      this.settleReplacements()
    }
    if (this.south === 0) return true
    const base = this.northernBase()
    if (this.south === 1 && base && base.soldiers > 0) {
      const troops = Math.min(3200, base.soldiers)
      this.removeCityTroops(base, troops)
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
        this.removeCityTroops(src, troops)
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

export function createStandaloneBattle() {
  const campaign = new Campaign(207, true, true, 'wan')
  const formation = completeCamp(campaign.formation)!
  return campaign.startThreeLane({ ...formation, rules: 'manager' })!
}
