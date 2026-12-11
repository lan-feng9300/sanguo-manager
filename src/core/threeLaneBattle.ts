import { decisiveTurns, timeDecision, type BattleDecision, type BattleTurn, type ForceBalance, type PursuitCapture } from './battleDecision'
import { abilityFactor, officerBehavior, type Abilities, type Behavior } from './officerAbilities'
import { fieldNumbers, type BattleStats, type Cover, type FieldFact, type FieldNumbers } from './battleStats'

export const LANES = ['top', 'mid', 'bot'] as const
export type Lane = (typeof LANES)[number]
export type Side = 'shu' | 'wei'
export type Arm = 'shield' | 'spear' | 'infantry' | 'archer' | 'lightCavalry' | 'spearCavalry'
export type Role = 'tank' | 'support' | 'fighter' | 'adc' | 'assassin'
export type Stance = 'guard' | 'push' | 'attack'
export type Spell = 'fire' | 'fog'
export type BattleSpeed = 1 | 1.5
export type Point = { x: number; z: number }
export type SquadState = 'frontline' | 'flanking' | 'raiding' | 'marching' | 'retreating' | 'routed' | 'reserve' | 'resting' | 'defeated' | 'captured'
export type EdgeLane = Exclude<Lane, 'mid'>
export type TacticalIntent = { kind: 'push' | 'guard' | 'raid' } | { kind: 'support'; lane: Lane }
export const INTENT_LABELS = { push: '正面强推', guard: '原地固守', support: '斜向协防', raid: '奇袭密道绕后' } as const
export const EXPEDITION_SEED = 316

export const BATTLE_STEP = 1 / 30
export const LANE_INFO = {
  top: { label: '左翼', terrain: '林地', z: -6.2 },
  mid: { label: '中军', terrain: '大道', z: 0 },
  bot: { label: '右翼', terrain: '平川', z: 6.2 },
} as const

export const THREE_LANE_RULES = {
  field: { minX: -23, maxX: 23, halfDepth: 9.8, campX: 21.3, gateX: 19.4 },
  frontlineLimit: 5,
  duration: { earliest: 50, limit: 72 },
  march: { min: 2.6, max: 3.2, retreatSpeed: 7.3 },
  pressure: { threshold: 0.1, maxSpeed: 0.46 },
  flank: { morale: 35, damage: 1.5, stagger: 1.65 },
  danger: { threshold: 20, lightBadgeThreshold: 25, seconds: 2.5 },
  ambush: { earliest: 25, latest: 35, warning: 2 },
  pursuit: { duration: 8, gateRadius: 1.25, captureRadius: 1.6, escapeSpeed: 3.65 },
  opening: { preview: 3.5, approachSeconds: 6, marchBoost: 1.23, firstVolleyRange: 21.2, guard: 20, support: 20, raid: 6, raidDefense: 0.75 },
  stamina: {
    engagedPerSecond: 1.95,
    assaultMarchPerSecond: 1.1,
    fieldRecoveryPerSecond: 0.9,
    campRecoveryPerSecond: 11,
    campMoralePerSecond: 13,
    fatigueThreshold: 30,
    fatigueAttackAndDefense: 0.7,
    fatigueMoraleLossPerSecond: 1.35,
    debugMultiplier: 4,
  },
  morale: { lossPerTroopFraction: 96, rallied: 9, reserveMinimum: 65 },
  skills: { shieldSeconds: 3, shieldDamageTaken: 0.34, roarSlowSeconds: 2, roarCooldown: 16, chargeMorale: 13,
    raidSeconds: 12, raidBoost: 1.35, pierceCooldown: 15, volleyCooldown: 15, commandCooldown: 17, commandRadius: 4.5, commandMorale: 2 },
  strategy: {
    initial: 82,
    regenPerSecond: 1.9,
    fire: { cost: 40, warning: 1.2, duration: 7, angle: -0.94, halfLength: 3.55, halfWidth: 0.83, damagePerSecond: 43, moralePerSecond: 4.5 },
    fog: { cost: 35, warning: 1, duration: 7, radius: 4.1, enemyArrowAccuracy: 0.35, enemyChargePower: 0.38 },
  },
} as const

export const STANCES = {
  guard: { label: '守', attack: 1, damageTaken: 0.75, speed: 0, stamina: 0.55 },
  push: { label: '推', attack: 1, damageTaken: 1, speed: 1, stamina: 1 },
  attack: { label: '攻', attack: 1.25, damageTaken: 1, speed: 1.15, stamina: 2 },
} as const

export function isCavalry(arm: Arm) {
  return arm === 'lightCavalry' || arm === 'spearCavalry'
}

export function terrainModifiers(lane: Lane, arm: Arm) {
  const cavalry = isCavalry(arm)
  const flanking = lane === 'bot' && arm === 'lightCavalry'
  return {
    defense: lane === 'top' && (arm === 'shield' || arm === 'infantry' || arm === 'spear') ? 1.15 : 1,
    speed: lane === 'top' && cavalry ? 0.8 : flanking ? 1.2 : 1,
    chargeDamage: lane === 'top' && cavalry ? 0.8 : flanking ? 1.25 : 1,
    chargeMorale: flanking ? 1.25 : 1,
  }
}

export function laneAt(z: number): Lane {
  if (z < LANE_INFO.top.z / 2) return 'top'
  if (z > LANE_INFO.bot.z / 2) return 'bot'
  return 'mid'
}

export function campGate(side: Side): Point {
  return { x: side === 'shu' ? -THREE_LANE_RULES.field.gateX : THREE_LANE_RULES.field.gateX, z: 0 }
}

const arms = {
  shield: { damage: 32, interval: 2.05, range: 2.5, speed: 1.26 },
  spear: { damage: 35, interval: 1.88, range: 2.8, speed: 1.48 },
  infantry: { damage: 39, interval: 1.86, range: 2.55, speed: 1.56 },
  archer: { damage: 38, interval: 2.28, range: 9.5, speed: 1.34 },
  lightCavalry: { damage: 46, interval: 1.84, range: 2.62, speed: 2.1 },
  spearCavalry: { damage: 44, interval: 1.91, range: 2.85, speed: 1.9 },
} satisfies Record<Arm, { damage: number; interval: number; range: number; speed: number }>
export { arms as ARM_STATS }

export function initialSquadMorale(side: Side, friendlyMorale = 100) {
  return side === 'shu' ? friendlyMorale : 100
}

export type Officer = {
  id: string
  name: string
  side: Side
  arm: Arm
  role: Role
  stars: number
  potentialStars?: number
  age?: number
  maxTroops: number
  lane: Lane
  x: number
  offset: number
  reserve?: number
  reinforcementAt?: number
  ambush?: true
  raider?: true
  identity?: string
  abilities?: Abilities
  behavior?: Behavior
}

export function officerTier(officer: Pick<Officer, 'stars' | 'potentialStars' | 'age'>) {
  if (officer.stars >= 7) return 'legend'
  if (officer.stars >= 5) return 'bronze'
  return officer.stars === 4 && (officer.age ?? Infinity) <= 19 && (officer.potentialStars ?? 0) >= 7 ? 'prospect' : 'line'
}

const deploymentX = { top: 14.6, mid: 13.9, bot: 13.2 } as const

export const ROSTER: readonly Officer[] = [
  { id: 'dian-wei', name: '典韦', side: 'shu', arm: 'shield', role: 'tank', stars: 6, maxTroops: 1080, lane: 'top', x: -deploymentX.top, offset: 0.65 },
  { id: 'zhang-fei', name: '张飞', side: 'shu', arm: 'spear', role: 'support', stars: 7, maxTroops: 1060, lane: 'mid', x: -deploymentX.mid, offset: -0.85 },
  { id: 'guan-yu', name: '关羽', side: 'shu', arm: 'infantry', role: 'fighter', stars: 7, maxTroops: 1040, lane: 'bot', x: -deploymentX.bot, offset: -0.85 },
  { id: 'huang-zhong', name: '黄忠', side: 'shu', arm: 'archer', role: 'adc', stars: 6, maxTroops: 880, lane: 'mid', x: -17.55, offset: 1.38 },
  { id: 'wei-yan', name: '魏延', side: 'shu', arm: 'infantry', role: 'fighter', stars: 5, maxTroops: 790, lane: 'bot', x: -16.7, offset: 1.25, raider: true },
  { id: 'zhao-yun', name: '赵云', side: 'shu', arm: 'lightCavalry', role: 'assassin', stars: 7, maxTroops: 1040, lane: 'bot', x: -THREE_LANE_RULES.field.campX, offset: 0, reserve: 0 },
  { id: 'ma-chao', name: '马超', side: 'shu', arm: 'lightCavalry', role: 'assassin', stars: 7, maxTroops: 1010, lane: 'top', x: -THREE_LANE_RULES.field.campX, offset: 0, reserve: 1 },
  { id: 'jiang-wei', name: '姜维', side: 'shu', arm: 'spearCavalry', role: 'assassin', stars: 6, maxTroops: 1020, lane: 'mid', x: -THREE_LANE_RULES.field.campX, offset: 0, reserve: 2 },
  { id: 'cao-ren', name: '曹仁', side: 'wei', arm: 'shield', role: 'tank', stars: 6, maxTroops: 1130, lane: 'top', x: deploymentX.top, offset: 0.16 },
  { id: 'cao-cao', name: '曹操', side: 'wei', arm: 'infantry', role: 'fighter', stars: 7, maxTroops: 1140, lane: 'mid', x: deploymentX.mid, offset: -0.35 },
  { id: 'xiahou-yuan', name: '夏侯渊', side: 'wei', arm: 'archer', role: 'adc', stars: 6, maxTroops: 940, lane: 'mid', x: 17.55, offset: 1.26 },
  { id: 'zhang-liao', name: '张辽', side: 'wei', arm: 'lightCavalry', role: 'assassin', stars: 7, maxTroops: 1040, lane: 'bot', x: deploymentX.bot, offset: -0.65 },
  { id: 'xu-chu', name: '许褚', side: 'wei', arm: 'infantry', role: 'fighter', stars: 5, maxTroops: 1070, lane: 'bot', x: 16.7, offset: 1.35 },
  { id: 'xu-huang', name: '徐晃', side: 'wei', arm: 'spear', role: 'support', stars: 6, maxTroops: 1040, lane: 'top', x: THREE_LANE_RULES.field.campX, offset: 1.47, reinforcementAt: 18 },
  { id: 'yu-jin', name: '于禁', side: 'wei', arm: 'lightCavalry', role: 'assassin', stars: 6, maxTroops: 1000, lane: 'mid', x: THREE_LANE_RULES.field.campX, offset: -1.5, ambush: true },
]

const starters = ROSTER.filter((s) => s.side === 'shu' && s.reserve === undefined)
const reserves = ROSTER.filter((s) => s.reserve !== undefined)
// Earliest opening cue in battle seconds. A charge still needs contact, a volley its third round.
const openingSkillAt: Readonly<Record<string, number>> = {
  'zhao-yun': 1, 'guan-yu': 1.7, 'huang-zhong': 2.5, 'zhang-liao': 3.4, 'zhang-fei': 4.7,
  'xiahou-yuan': 5.8, 'ma-chao': 6.6, 'cao-cao': 7.5, 'jiang-wei': 8.4, 'xu-huang': 9.2, 'yu-jin': 10.1,
}
export type Formation = {
  starters: readonly string[]
  reserves: readonly string[]
  lanes?: readonly Lane[]
  advisor?: string
  tacticalIntents?: Readonly<Record<string, TacticalIntent>>
  rules?: 'manager'
}
export const DEFAULT_FORMATION: Formation = { starters: starters.map((s) => s.id), reserves: reserves.map((s) => s.id) }

export function adjacentLanes(lane: Lane): Lane[] {
  return LANES.filter((candidate) => Math.abs(LANES.indexOf(lane) - LANES.indexOf(candidate)) === 1)
}

export const canRaid = (officer: Pick<Officer, 'arm' | 'raider'>) =>
  officer.arm === 'lightCavalry' || officer.arm === 'infantry' && !!officer.raider

export function parseTacticalIntent(value: unknown, lane: Lane, officer: Pick<Officer, 'arm' | 'raider'>): TacticalIntent {
  if (typeof value === 'object' && value !== null && 'kind' in value) {
    if (value.kind === 'guard') return { kind: 'guard' }
    if (value.kind === 'raid' && canRaid(officer)) return { kind: 'raid' }
    if (value.kind === 'support' && 'lane' in value && adjacentLanes(lane).some((adjacent) => adjacent === value.lane)) {
      return { kind: 'support', lane: value.lane as Lane }
    }
  }
  return { kind: 'push' }
}

export function formationIntents(formation: Formation, officers: readonly Officer[]) {
  const parsed: Record<string, TacticalIntent> = {}
  let hasRaid = false
  for (const [index, id] of formation.starters.entries()) {
    const officer = officers.find((s) => s.id === id)
    if (!officer) continue
    const intent = parseTacticalIntent(formation.tacticalIntents?.[id], formation.lanes?.[index] ?? starters[index]?.lane ?? officer.lane, officer)
    parsed[id] = intent.kind === 'raid' && hasRaid ? { kind: 'push' } : intent
    if (intent.kind === 'raid') hasRaid = true
  }
  return parsed
}

export type BattleAdvisor = { id: string; name: string; strategy: number }
export type BattleSetup = { officers: readonly Officer[]; city: string; enemyName: string; morale: number; advisor: BattleAdvisor; capEnemyFrontline?: boolean }
export type OpeningRoute = { unitId: string; kind: TacticalIntent['kind']; points: Point[] }
type March = { start: Point; target: Point; tick: number; ticks: number; secret?: EdgeLane }
type Flank = { targetId: string; wing: number; turned: boolean }
type Raid = { startTick: number; points: Point[]; entry: EdgeLane; targetId?: string }
type Pursuit = { side: Side; startTick: number; endTick: number; sealed: boolean; readonly captured: string[]; captures: PursuitCapture[]; attackers: Squad[]; riders: Squad[] }
type Ambush = { lane: Lane; startTick: number; endTick: number; officerId: string }

export type Squad = Officer & Point & {
  state: SquadState
  troops: number
  morale: number
  stamina: number
  campStaminaGained: number
  fighting: boolean
  moving: boolean
  heading: Point
  nextAttack: number
  nextSkill: number
  slowedUntil: number
  shieldUntil: number
  usedShield: boolean
  volleys: number
  chargeArmed: 'arrival' | 'breakthrough' | null
  raidUntil: number
  dangerUntil?: number
  casualty?: 'injured' | 'captured'
  deployed: boolean
  damageDealt: number
  flankHits: number
  holdingFor?: string
  startStamina: number
  numbers: FieldNumbers
  laneNumbers: Partial<Record<Lane, FieldNumbers>>
  march?: March
  flank?: Flank
  raid?: Raid
  tacticalIntent?: TacticalIntent
  supported?: true
}

export type ReserveSeat = { unitId: string | null; sentId: string | null }
export type SpellZone = { id: number; spell: Spell; point: Point; tick: number; activeTick: number; endTick: number }
export type BattleReport = { id: number; time: number; text: string }
type UnitCue = 'march' | 'rally' | 'withdraw' | 'rout' | 'shield' | 'roar' | 'turn' | 'danger'
type Impact = { side: Side; unitId: string; targetId: string; at: Point; heading: Point }
export type SignatureKind = 'roar' | 'pierce' | 'volley' | 'shield' | 'glaive' | 'command'
export type SignatureEvent = {
  kind: 'signature'; skill: SignatureKind; unitId: string; side: Side; at: Point; heading: Point
  targets: { id: string; at: Point }[]; damage?: number
}
export function signatureName(skill: SignatureKind, id: string) {
  if (skill === 'pierce') return id === 'zhao-yun' ? '七进七出' : '铁骑破阵'
  if (skill === 'command' && id !== 'cao-cao') return '整军振旅'
  return { roar: '当阳断喝', volley: '百步穿杨', shield: '铁壁死守', glaive: '青龙偃月', command: '魏武军令' }[skill]
}
export type BattleEvent =
  | SignatureEvent
  | { kind: UnitCue; side: Side; unitId: string; at: Point }
  | { kind: 'volley'; side: Side; unitId: string; from: Point; to: Point; flight: number; gold: boolean; arrowCount: number }
  | (Impact & { kind: 'clash'; ranged: boolean })
  | (Impact & { kind: 'charge' | 'flank' })
  | { kind: 'pursuit' | 'seal' | 'victory'; side: Side; at: Point }
  | { kind: 'capture'; side: Side; at: Point; unitId: string; method: 'fire' | 'cavalry' }
  | { kind: 'enemy-warning' | 'enemy-strike'; lane: Lane; at: Point }
  | { kind: 'raid-start'; unitId: string; side: Side; at: Point; lane: EdgeLane; reserve: boolean }
  | (Impact & { kind: 'raid-impact' | 'support'; lane: Lane })
  | { kind: 'cast' | 'activate'; zone: SpellZone }

type Arrow = {
  source: Squad
  target: Squad
  origin: Point
  impactAt: number
  hitRoll: number
  fogged: boolean
  damage: number
  round?: ShotRound
}
type ShotRound = { lane: Lane; cover?: Squad; disrupted: boolean; credited: boolean }
type ReliefPlan = { ok: true; incoming: Squad; outgoing?: Squad } | { ok: false; reason: 'unavailable' | 'capacity' | 'target' | 'secret' }

const RULES = THREE_LANE_RULES
const field = RULES.field
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const boundX = (x: number) => clamp(x, field.minX, field.maxX)
const point = ({ x, z }: Point): Point => ({ x, z })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
// Formations have width. The front ranks can lock shields even with different center lines.
const contact = (a: Point, b: Point) => Math.hypot(a.x - b.x, (a.z - b.z) * 0.56)
const ticks = (seconds: number) => Math.round(seconds / BATTLE_STEP)
const direction = (side: Side) => side === 'shu' ? 1 : -1
const opponent = (side: Side): Side => side === 'shu' ? 'wei' : 'shu'
export const holdsLine = (s: Squad) => s.state === 'frontline' || s.state === 'flanking'
const targetable = (s: Squad) => holdsLine(s) || s.state === 'raiding'
export const onField = (s: Squad) => targetable(s) || s.state === 'marching'
export const survivingTroops = (s: Squad) => s.state === 'captured' ? 0 : Math.floor(s.troops)
const power = (s: Squad) => s.troops * (0.55 + s.morale * 0.0045) * (0.75 + s.stamina * 0.0025)

const edgeFor = (lane: Lane): EdgeLane => lane === 'bot' ? 'bot' : 'top'
export function raidEntrance(lane: EdgeLane): Point {
  return { x: -field.gateX + 4.5, z: lane === 'top' ? -9.15 : 9.15 }
}

function face(s: Squad, dx: number, dz: number) {
  const length = Math.hypot(dx, dz)
  if (length > 0.001) s.heading = { x: dx / length, z: dz / length }
}

function moveToward(s: Squad, at: Point, stride: number) {
  const dx = at.x - s.x, dz = at.z - s.z
  const remaining = Math.hypot(dx, dz)
  const movement = Math.min(stride, remaining)
  s.moving = movement > 0.002
  if (s.moving) {
    face(s, dx, dz)
    s.x += s.heading.x * movement
    s.z += s.heading.z * movement
  }
  return remaining <= stride + 0.002
}

export function withinZone(zone: Pick<SpellZone, 'spell' | 'point'>, at: Point) {
  if (zone.spell === 'fog') return distance(at, zone.point) <= RULES.strategy.fog.radius
  const dx = at.x - zone.point.x, dz = at.z - zone.point.z
  const { angle, halfLength, halfWidth } = RULES.strategy.fire
  const along = dx * Math.cos(angle) + dz * Math.sin(angle)
  const across = -dx * Math.sin(angle) + dz * Math.cos(angle)
  return Math.abs(along) <= halfLength && Math.abs(across) <= halfWidth
}

export function combatModifiers(squad: Pick<Squad, 'arm' | 'lane' | 'stamina'> & Partial<Pick<Squad, 'state'>>, order: Stance) {
  const stance = STANCES[order]
  const terrain = terrainModifiers(squad.lane, squad.arm)
  const fatigue = squad.stamina < RULES.stamina.fatigueThreshold ? RULES.stamina.fatigueAttackAndDefense : 1
  return {
    attack: stance.attack * fatigue,
    damageTaken: stance.damageTaken / (terrain.defense * fatigue * (squad.state === 'raiding' ? RULES.opening.raidDefense : 1)),
    speed: stance.speed * terrain.speed,
    stamina: stance.stamina,
  }
}

export class ThreeLaneBattle {
  readonly squads: Squad[]
  readonly orders: Record<Lane, Stance> = { top: 'guard', mid: 'push', bot: 'attack' }
  readonly seats: ReserveSeat[]
  readonly reports: BattleReport[] = []
  readonly zones: SpellZone[] = []
  readonly events: BattleEvent[] = []
  strategy: number = RULES.strategy.initial
  fatigueTest = false
  winner: Side | null = null
  endReason: 'pursuit' | 'time' | null = null
  decision?: BattleDecision
  pursuit: Pursuit | null = null
  ambush: Ambush | null = null
  readonly formation: Formation
  readonly advisor: BattleAdvisor
  readonly city: string
  readonly enemyName: string
  readonly initialStrength: Record<Side, number>
  readonly openingRoutes: OpeningRoute[]
  strategyDamage = 0
  strategyCasts = 0
  readonly facts: FieldFact[] = []
  private readonly covers = new Map<string, Cover>()
  private readonly seenFacts = new Set<string>()
  private readonly officerSeeds = new Map<string, number>()
  tick = 0
  private battleTicks = 0
  private seed: number
  private serial = 0
  private arrows: Arrow[] = []
  private readonly fielded = new Set<Side>()
  private readonly ambushAt: number
  private readonly capEnemyFrontline: boolean
  private readonly manualOrders = new Set<Lane>()
  private readonly turningPoints: BattleTurn[] = []

  constructor(seed = EXPEDITION_SEED, formation = DEFAULT_FORMATION, stamina: Readonly<Record<string, number>> = {}, setup?: BattleSetup) {
    this.seed = seed >>> 0
    this.capEnemyFrontline = setup?.capEnemyFrontline ?? false
    const officers = setup?.officers ?? ROSTER
    const intentions = formation.tacticalIntents ? formationIntents(formation, officers) : undefined
    this.formation = { ...formation, starters: [...formation.starters], reserves: [...formation.reserves],
      lanes: formation.lanes && [...formation.lanes], tacticalIntents: intentions }
    this.advisor = setup?.advisor ?? { id: 'liang', name: '诸葛亮', strategy: RULES.strategy.initial }
    this.strategy = this.advisor.strategy
    this.city = setup?.city ?? '宛城'
    this.enemyName = setup?.enemyName ?? '魏'
    const mustered = new Set([...formation.starters, ...formation.reserves])
    this.squads = officers.filter((officer) => officer.side !== 'shu' || mustered.has(officer.id)).map((officer) => {
      const seat = officer.side === 'shu' ? formation.starters.indexOf(officer.id) : -1
      const line = starters[seat]
      const reserve = officer.side === 'shu' ? formation.reserves.indexOf(officer.id) : -1
      const waiting = reserve >= 0 || officer.reinforcementAt !== undefined || !!officer.ambush
      const plannedLane = formation.lanes?.[seat]
      const lane = plannedLane ?? line?.lane ?? officer.lane
      const rank = plannedLane ? formation.lanes!.slice(0, seat).filter((entry) => entry === lane).length : 0
      const offset = plannedLane ? [-0.75, 1.15, -2, 2.1, 0.15][rank] : line?.offset ?? officer.offset
      const depth = Math.max(officer.arm === 'archer' ? 3.3 : 0, rank * 1.7)
      const managedDepth = officer.arm === 'archer' ? Math.max(4.4, depth) : Math.min(2.8, depth)
      const arrangedX = plannedLane ? -Math.min(field.gateX - 0.8, deploymentX[lane] + (formation.rules === 'manager' ? managedDepth : depth)) : line?.x ?? officer.x
      const condition = stamina[officer.id] ?? 100
      return {
        ...officer,
        lane, offset, reserve: reserve >= 0 ? reserve : undefined,
        x: waiting ? direction(officer.side) * -field.campX : arrangedX,
        z: waiting ? 0 : LANE_INFO[lane].z + offset,
        state: waiting ? (officer.side === 'shu' && condition < 100 ? 'resting' : 'reserve') : 'frontline',
        troops: officer.maxTroops,
        morale: initialSquadMorale(officer.side, setup?.morale),
        stamina: condition,
        startStamina: condition,
        campStaminaGained: 0,
        fighting: false,
        moving: false,
        heading: { x: direction(officer.side), z: 0 },
        nextAttack: this.random(officer.id) * 0.55,
        nextSkill: (openingSkillAt[officer.identity ?? officer.id] ?? 0) + this.random(officer.id) * 0.35,
        slowedUntil: 0,
        shieldUntil: 0,
        usedShield: false,
        volleys: 0,
        chargeArmed: null,
        raidUntil: 0,
        deployed: !waiting,
        damageDealt: 0,
        flankHits: 0,
        behavior: formation.rules === 'manager' ? officer.behavior ?? officerBehavior(officer.identity ?? officer.id, officer.arm) : undefined,
        numbers: fieldNumbers(),
        laneNumbers: {},
        tacticalIntent: seat >= 0 ? intentions?.[officer.id] : undefined,
      }
    })
    this.seats = formation.reserves.map((unitId) => ({ unitId, sentId: null }))
    this.ambushAt = RULES.ambush.earliest + this.random() * (RULES.ambush.latest - RULES.ambush.earliest - 0.05)
    this.initialStrength = { shu: this.strength('shu'), wei: this.strength('wei') }
    if (intentions) {
      for (const lane of LANES) this.orders[lane] = this.squads.some((s) => s.side === 'shu' && s.lane === lane && s.tacticalIntent?.kind === 'guard') ? 'guard' : 'push'
    }
    this.openingRoutes = this.squads.filter((s) => !!s.tacticalIntent).map((s) => this.openingRoute(s))
    this.report('两军列阵，三路交锋')
  }

  get elapsed() { return this.battleTicks / 60 }
  get managed() { return this.formation.rules === 'manager' }
  get enemyFrontlineLimit() { return this.capEnemyFrontline ? RULES.frontlineLimit : undefined }
  get takingOrders() { return !this.winner && !this.pursuit }
  sideName(side: Side) { return side === 'shu' ? '蜀' : this.enemyName }
  canCast(spell: Spell) {
    return !this.winner && (!this.pursuit || (this.pursuit.side === 'shu' && spell === 'fire')) &&
      this.strategy >= RULES.strategy[spell].cost
  }

  private random(id?: string) {
    if (this.managed && id) {
      let state = this.officerSeeds.get(id)
      if (state === undefined) {
        state = this.seed
        for (const char of id) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
      }
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      this.officerSeeds.set(id, state)
      return state / 0x100000000
    }
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 0x100000000
  }

  private count(s: Squad, field: keyof FieldNumbers, amount = 1, lane = s.lane) {
    s.numbers[field] += amount
    const numbers = s.laneNumbers[lane] ??= fieldNumbers()
    numbers[field] += amount
  }

  private fact(kind: FieldFact['kind'], actor: Squad, text: string, target?: Squad, lane = actor.lane) {
    const key = [kind, actor.id, target?.id, lane].join('/')
    if (this.seenFacts.has(key)) return
    this.seenFacts.add(key)
    this.facts.push({ time: this.elapsed, lane, actor: actor.id, target: target?.id, kind, text })
    this.report(text)
  }

  review(): BattleStats {
    return {
      units: this.squads.map((s) => ({
        id: s.id, name: s.name, arm: s.arm, side: s.side, deployed: s.deployed, full: s.maxTroops,
        survivors: survivingTroops(s), startStamina: s.startStamina,
        endStamina: s.deployed ? Math.max(0, Math.floor(Math.min(s.startStamina, s.stamina - s.campStaminaGained) + 1e-8)) : s.startStamina,
        numbers: { ...s.numbers }, lanes: Object.fromEntries(Object.entries(s.laneNumbers).map(([lane, n]) => [lane, { ...n }])),
      })),
      strategy: this.strategyDamage, covers: [...this.covers.values()].map((entry) => ({ ...entry })), facts: [...this.facts],
    }
  }

  private report(text: string) {
    this.reports.push({ id: ++this.serial, time: this.elapsed, text })
    if (this.reports.length > 24) this.reports.shift()
  }

  private event(kind: UnitCue, s: Squad) {
    this.events.push({ kind, side: s.side, unitId: s.id, at: point(s) })
  }

  private signature(skill: SignatureKind, s: Squad, targets: Squad[] = [], damage?: number) {
    this.events.push({ kind: 'signature', skill, unitId: s.id, side: s.side, at: point(s), heading: point(s.heading),
      targets: targets.map((v) => ({ id: v.id, at: point(v) })), damage })
  }

  unit(id: string | null | undefined) {
    return this.squads.find((s) => s.id === id)
  }

  setOrder(lane: Lane, order: Stance) {
    if (!this.takingOrders || (this.orders[lane] === order && (!this.formation.tacticalIntents || this.manualOrders.has(lane)))) return
    this.manualOrders.add(lane)
    this.orders[lane] = order
    const command = { guard: '就地固守', push: '稳步推进', attack: '擂鼓强攻' }
    this.report(LANE_INFO[lane].label + '奉令，' + command[order])
    if (this.managed && order === 'guard') {
      for (const s of this.squads) {
        if (s.side !== 'shu' || s.lane !== lane || !s.flank) continue
        s.flank = undefined
        s.state = 'frontline'
        s.offset = s.z - LANE_INFO[s.lane].z
        this.fact('halt', s, s.name + '奉固守令停止追击，就地列阵', undefined, lane)
      }
    }
  }

  strength(side: Side) {
    return this.forceBalance(side).troops
  }

  forceBalance(side: Side): ForceBalance {
    let troops = 0, fieldCount = 0, fieldScore = 0, rearScore = 0, capturedTroops = 0
    for (const s of this.squads) {
      if (s.side !== side) continue
      if (s.state === 'captured') {
        capturedTroops += Math.floor(s.troops)
        continue
      }
      troops += survivingTroops(s)
      if (onField(s)) {
        fieldCount++
        fieldScore += s.troops * (0.65 + s.morale * 0.0035)
      } else rearScore += s.troops * 0.24
    }
    return { troops, fieldCount, fieldScore, rearScore, capturedTroops, score: fieldScore + rearScore }
  }

  laneSituation(lane: Lane) {
    let shu = 0, wei = 0
    let occupied = false
    let transfer: Lane | undefined
    for (const s of this.squads) {
      if (s.lane !== lane || !onField(s)) continue
      occupied = true
      if (s.flank) {
        const target = this.unit(s.flank.targetId)
        if (target && onField(target) && target.lane !== lane) transfer = target.lane
      }
      const strength = power(s) * (s.state === 'marching' || s.flank ? 0.35 : 1)
      if (s.side === 'shu') shu += strength
      else wei += strength
    }
    return { advantage: shu + wei > 0 ? shu / (shu + wei) : 0.5, occupied, transfer: shu && wei ? undefined : transfer }
  }

  laneAdvantage(lane: Lane) {
    return this.laneSituation(lane).advantage
  }

  reserveInSeat(index: number) {
    const seat = this.seats[index]
    if (!seat) return
    // Only a successful departure releases the mustered officer's original berth.
    return this.unit(seat.sentId === null ? this.formation.reserves[index] : seat.unitId)
  }

  private readyReserves() {
    return this.seats.map((_, i) => this.reserveInSeat(i)).filter((s): s is Squad => s?.state === 'reserve' && s.stamina >= 100)
  }

  get reliefWindow() {
    if (!this.takingOrders || this.elapsed >= RULES.duration.earliest ||
        this.squads.some((s) => s.side === 'shu' && onField(s)) || !this.squads.some((s) => s.side === 'wei' && onField(s))) return
    const ready = this.readyReserves()
    if (ready.length) return { names: ready.map((s) => s.name), seconds: Math.ceil(RULES.duration.earliest - this.elapsed) }
  }

  reliefPlan(seatIndex: number, lane: Lane, replaceId?: string, secret?: EdgeLane): ReliefPlan {
    const incoming = this.reserveInSeat(seatIndex)
    if (!this.takingOrders || !incoming || incoming.state !== 'reserve' || incoming.stamina < 100) {
      return { ok: false, reason: 'unavailable' }
    }
    if (secret && (!canRaid(incoming) || secret !== lane)) return { ok: false, reason: 'secret' }
    const frontline = this.squads.filter((s) => s.side === 'shu' && targetable(s))
    let outgoing = frontline.find((s) => s.id === replaceId && s.lane === lane)
    if (replaceId !== undefined && !outgoing) return { ok: false, reason: 'target' }
    const occupied = this.squads.filter((s) => s.side === 'shu' && onField(s)).length
    if (!outgoing && occupied >= RULES.frontlineLimit) {
      const weakest = (a: Squad, b: Squad) => a.troops / a.maxTroops - b.troops / b.maxTroops || a.stamina - b.stamina
      outgoing = frontline.filter((s) => s.lane === lane).sort(weakest)[0] ?? frontline.sort(weakest)[0]
      if (!outgoing) return { ok: false, reason: 'capacity' }
    }
    return { ok: true, incoming, outgoing }
  }

  deployReserve(seatIndex: number, lane: Lane, replaceId?: string, secret?: EdgeLane) {
    const plan = this.reliefPlan(seatIndex, lane, replaceId, secret)
    if (!plan.ok) return plan
    const { incoming, outgoing } = plan
    this.seats[seatIndex] = { unitId: outgoing?.id ?? null, sentId: incoming.id }
    if (outgoing) this.recall(outgoing)
    this.beginMarch(incoming, lane, outgoing?.offset, secret)
    this.fillSeats()
    return plan
  }

  withdraw(id: string) {
    const s = this.unit(id)
    if (!this.takingOrders || !s || s.side !== 'shu' || !targetable(s)) return false
    this.recall(s)
    this.fillSeats()
    return true
  }

  private recall(s: Squad) {
    s.state = 'retreating'
    s.flank = undefined
    s.raid = undefined
    s.dangerUntil = undefined
    s.fighting = false
    s.moving = true
    this.event('withdraw', s)
    this.turningPoints.push({ kind: 'withdraw', time: this.elapsed, side: s.side, unitId: s.id, lane: s.lane,
      text: s.name + '从' + LANE_INFO[s.lane].label + '鸣金撤回，保住 ' + survivingTroops(s) + ' 人。' })
    this.report(s.name + LANE_INFO[s.lane].label + '鸣金，撤回大营')
  }

  private fillSeats() {
    for (const seat of this.seats) {
      if (seat.sentId === null || seat.unitId) continue
      const waiting = this.squads.find((s) =>
        s.side === 'shu' && s.deployed && (s.state === 'resting' || s.state === 'reserve' || s.state === 'retreating' || s.state === 'routed') &&
        !this.seats.some((other) => other.unitId === s.id),
      )
      if (waiting) seat.unitId = waiting.id
    }
  }

  private beginMarch(s: Squad, lane: Lane, offset?: number, secret?: EdgeLane) {
    s.lane = lane
    const allies = this.squads.filter((v) => v.side === s.side && v.lane === lane && v !== s && onField(v))
    s.offset = offset ?? [0.25, -1.42, 1.45, -2.22, 2.18].find((o) => allies.every((v) => Math.abs(o - v.offset) >= 1.05)) ?? 0.25
    s.state = 'marching'
    s.tacticalIntent = undefined
    s.deployed = true
    s.moving = true
    const start = campGate(s.side)
    const target = secret ? raidEntrance(secret) : this.reinforcementTarget(s)
    const terrain = terrainModifiers(lane, s.arm)
    const effort = clamp((distance(start, target) - 10) / 16 + (1 - terrain.speed) * 0.7, 0, 1)
    const travel = RULES.march.min + (RULES.march.max - RULES.march.min) * effort
    s.march = { start, target, tick: this.tick, ticks: ticks(travel), secret }
    Object.assign(s, start)
    face(s, direction(s.side), 0)
    this.event('march', s)
    this.report((s.side === 'wei' ? this.enemyName + '军' : '') + s.name + '出营，' + (secret ? '奔赴' + LANE_INFO[lane].label + '密道' : '驰援' + LANE_INFO[lane].label))
  }

  private reinforcementTarget(s: Squad): Point {
    const side = direction(s.side)
    const foe = this.squads
      .filter((v) => v.side !== s.side && v.lane === s.lane && holdsLine(v))
      .sort((a, b) => side * (a.x - b.x))[0]
    const ally = this.squads
      .filter((v) => v !== s && v.side === s.side && v.lane === s.lane && holdsLine(v))
      .sort((a, b) => side * (b.x - a.x))[0]
    const foeGap = s.arm === 'archer' ? 6.7 : 2.22
    let x = foe ? foe.x - side * foeGap : ally?.x ?? -side * 2
    if (ally && s.arm !== 'archer' && Math.abs(ally.offset - s.offset) < 1.3) {
      x = side * Math.min(side * x, side * ally.x - 1.85)
    }
    return { x: clamp(x, -field.gateX + 1.1, field.gateX - 1.1), z: LANE_INFO[s.lane].z + s.offset }
  }

  private march(s: Squad) {
    const m = s.march!
    if (this.tick === m.tick) return
    if (!m.secret) {
      const target = this.reinforcementTarget(s)
      m.target.x += clamp(target.x - m.target.x, -0.16, 0.16)
    }
    const t = Math.min(1, (this.tick - m.tick) / m.ticks)
    const x = m.start.x + (m.target.x - m.start.x) * t
    // Leave through the open gate before fanning out to the destination lane.
    const turn = clamp((t - 0.12) / 0.88, 0, 1)
    const z = m.target.z * turn * turn * (3 - 2 * turn)
    face(s, x - s.x, z - s.z)
    s.x = x
    s.z = z
    if (t < 1) return
    s.march = undefined
    s.state = 'frontline'
    s.nextAttack = this.elapsed + 0.22
    s.chargeArmed = s.role === 'assassin' && s.stars >= 5 ? 'arrival' : null
    if (this.takingOrders) this.turningPoints.push({ kind: 'rally', time: this.elapsed, side: s.side, unitId: s.id, lane: s.lane,
      text: s.name + '率 ' + survivingTroops(s) + ' 人驰抵' + LANE_INFO[s.lane].label + '。' })
    if (s.role === 'assassin') s.raidUntil = this.elapsed + RULES.skills.raidSeconds
    if (m.secret && this.takingOrders) {
      this.event('rally', s)
      this.beginRaid(s, m.secret, true)
      return
    }
    for (const ally of this.squads) {
      if (ally.side === s.side && ally.lane === s.lane && holdsLine(ally)) {
        ally.morale = Math.min(100, ally.morale + RULES.morale.rallied)
      }
    }
    this.event('rally', s)
    this.report(s.name + '抵达' + LANE_INFO[s.lane].label + '，生力军振奋士气')
  }

  private returnToCamp(s: Squad, dt: number) {
    const gate = campGate(s.side)
    const stride = RULES.march.retreatSpeed * (s.state === 'routed' ? 0.83 : 1) * dt
    if (!moveToward(s, gate, stride)) return
    s.x = direction(s.side) * -field.campX
    s.z = 0
    s.state = 'resting'
    s.moving = false
    if (s.side === 'shu') {
      this.fillSeats()
      this.report(s.name + '归营，余兵' + Math.ceil(s.troops) + '，就地休整')
    }
  }

  order(s: Squad): Stance {
    if (s.side === 'shu') {
      if (this.formation.tacticalIntents && !this.manualOrders.has(s.lane)) {
        return s.tacticalIntent?.kind === 'guard' && this.elapsed < RULES.opening.guard ? 'guard' : 'push'
      }
      return this.orders[s.lane]
    }
    return s.lane === 'bot' && this.elapsed >= 37 ? 'attack' : 'push'
  }

  private raidTarget(s: Squad, edge: EdgeLane) {
    const exit = { x: field.gateX - 3.9, z: LANE_INFO[edge].z }
    const priority = (foe: Squad) => distance(foe, exit) - (foe.arm === 'archer' ? 8.5 : 0)
    return this.squads.filter((v) => v.side !== s.side && targetable(v))
      .sort((a, b) => priority(a) - priority(b))[0]
  }

  private rearPosition(target: Squad | undefined, edge: EdgeLane): Point {
    return target ? { x: clamp(target.x + 1.55, field.minX, field.maxX), z: target.z + (edge === 'top' ? -0.55 : 0.55) }
      : { x: field.gateX - 3.6, z: LANE_INFO[edge].z }
  }

  private raidRoute(s: Squad, edge: EdgeLane, target?: Squad): Point[] {
    const { z } = raidEntrance(edge)
    const end = this.rearPosition(target, edge)
    return [point(s), { x: s.x + 1.8, z }, { x: clamp(end.x + 1.5, 6, field.gateX - 1), z }, end]
  }

  private openingRoute(s: Squad): OpeningRoute {
    const intent = s.tacticalIntent!
    let points: Point[]
    if (intent.kind === 'raid') {
      const edge = edgeFor(s.lane)
      points = this.raidRoute(s, edge, this.raidTarget(s, edge))
    } else if (intent.kind === 'support') {
      points = [point(s), { x: s.x + 3.1, z: s.z }, { x: s.x + 7.2, z: LANE_INFO[intent.lane].z }]
    } else {
      points = [point(s), { x: s.x + (intent.kind === 'guard' ? 1.3 : 6), z: s.z }]
    }
    return { unitId: s.id, kind: intent.kind, points }
  }

  private beginRaid(s: Squad, entry: EdgeLane, reserve: boolean) {
    const target = this.raidTarget(s, entry)
    s.raid = { startTick: this.tick, entry, points: this.raidRoute(s, entry, target), targetId: target?.id }
    s.state = 'raiding'
    s.fighting = false
    this.events.push({ kind: 'raid-start', unitId: s.id, side: s.side, at: point(s), lane: entry, reserve })
    this.report(s.name + '沿' + LANE_INFO[entry].label + '密道潜行')
  }

  private advanceRaid(s: Squad, dt: number) {
    const raid = s.raid!
    const progress = clamp((this.tick - raid.startTick) / ticks(RULES.opening.raid), 0, 1)
    const phase = progress < 0.22 ? 0 : progress < 0.72 ? 1 : 2
    const bounds = [0, 0.22, 0.72, 1]
    const proportion = (progress - bounds[phase]) / (bounds[phase + 1] - bounds[phase])
    const chosen = this.unit(raid.targetId)
    const target = chosen && targetable(chosen) ? chosen : this.raidTarget(s, raid.entry)
    raid.targetId = target?.id
    if (phase === 2) {
      // Re-intercept a moving rear rank from the rider's actual position, even if its original target routed.
      const end = target ? this.rearPosition(target, raid.entry) : raid.points[3]
      const remaining = Math.max(1, raid.startTick + ticks(RULES.opening.raid) - this.tick + 1)
      moveToward(s, end, Math.min(22 * BATTLE_STEP, distance(s, end) / remaining))
    } else {
      const from = raid.points[phase], to = raid.points[phase + 1]
      const x = from.x + (to.x - from.x) * proportion, z = from.z + (to.z - from.z) * proportion
      face(s, x - s.x, z - s.z)
      Object.assign(s, { x, z, moving: true })
    }
    s.lane = laneAt(s.z)
    s.stamina = Math.max(0, s.stamina - RULES.stamina.assaultMarchPerSecond * dt / abilityFactor(s.abilities?.endurance))
    if (progress < 1) return
    s.raid = undefined
    s.state = 'frontline'
    s.offset = s.z - LANE_INFO[s.lane].z
    if (!target) return
    if (distance(s, target) > 2.1) {
      s.state = 'flanking'
      s.flank = { targetId: target.id, wing: raid.entry === 'top' ? -1 : 1, turned: false }
      return
    }
    s.lane = target.lane
    s.offset = s.z - LANE_INFO[s.lane].z
    face(s, target.x - s.x, target.z - s.z)
    s.fighting = true
    this.events.push({ kind: 'raid-impact', ...this.impact(s, target), lane: target.lane })
    this.report(s.name + '自' + (raid.entry === 'top' ? '林间' : '平川') + '密道奇袭敌后，直击' + target.name)
    this.landFlank(s, target, raid.entry)
  }

  private intendedSupport(s: Squad) {
    if (s.tacticalIntent?.kind === 'support' && this.elapsed < RULES.opening.support && !this.manualOrders.has(s.lane)) return s.tacticalIntent.lane
    return undefined
  }

  private supportCue(s: Squad, target: Squad) {
    if (s.supported) return
    s.supported = true
    this.events.push({ kind: 'support', ...this.impact(s, target), lane: target.lane })
    this.report(s.name + (s.arm === 'archer' ? '斜射支援' : '提前斜插协防') + LANE_INFO[target.lane].label + '，锁定' + target.name)
  }

  private range(s: Squad) {
    return s.arm === 'archer' && !s.volleys && this.elapsed <= RULES.opening.approachSeconds
      ? RULES.opening.firstVolleyRange : arms[s.arm].range
  }

  private targetFor(s: Squad) {
    const support = this.intendedSupport(s)
    if (s.arm === 'archer' && support) {
      const threat = (foe: Squad) => power(foe) * arms[foe.arm].damage / arms[foe.arm].interval * (foe.stars >= 7 ? 1.35 : 1)
      const reachable = (foe: Squad) => Number(contact(s, foe) <= this.range(s))
      const primary = this.squads.filter((foe) => foe.side !== s.side && foe.lane === support && targetable(foe))
        .sort((a, b) => reachable(b) - reachable(a) || threat(b) - threat(a))[0]
      if (primary) return primary
    }
    let target: Squad | undefined, best = Infinity
    for (const v of this.squads) {
      if (v.side === s.side || !targetable(v)) continue
      const dx = contact(s, v)
      if (v.lane !== s.lane && (s.arm !== 'archer' || distance(s, v) > arms.archer.range * 0.88)) continue
      const score = dx + (v.lane === s.lane ? 0 : 4.5)
      if (score < best) {
        target = v
        best = score
      }
    }
    return target
  }

  private marchFront(s: Squad, target: Squad | undefined, speed: number, dt: number) {
    const forward = direction(s.side)
    const sign = target && (target.x - s.x) * forward < -0.15 ? -forward : forward
    const stopGap = s.arm === 'archer' ? 6.85 : 2.15
    const idealX = target ? target.x - sign * stopGap : sign * (field.gateX - 1.15)
    const trailing = this.squads
      .filter((v) => v !== s && v.side === s.side && v.lane === s.lane && holdsLine(v) &&
        Math.abs(v.offset - s.offset) < 1.18 && (v.x - s.x) * sign >= 0)
      .sort((a, b) => (a.x - b.x) * sign)[0]
    const freeX = trailing ? sign * Math.min(idealX * sign, trailing.x * sign - 1.85) : idealX
    const advance = Math.max(0, (freeX - s.x) * sign)
    const stride = Math.min(advance, dt * speed)
    const lateral = target?.lane === s.lane && s.arm !== 'archer' && Math.abs(target.x - s.x) < 3.5
      ? Math.sign(target.z - s.z) * Math.min(Math.max(0, Math.abs(target.z - s.z) - 1.25), dt * speed * 0.62)
      : 0
    s.x = boundX(s.x + sign * stride)
    s.z += lateral
    s.offset += lateral
    s.moving = stride > 0.002 || Math.abs(lateral) > 0.002
    if (s.moving) face(s, sign * stride, lateral)
  }

  private raidBoost(s: Squad) {
    return this.elapsed < s.raidUntil ? RULES.skills.raidBoost : 1
  }

  private screen(archer: Squad, threat: Squad, engaged: boolean) {
    const sign = Math.sign(threat.x - archer.x) || direction(archer.side)
    return this.squads.find((ally) =>
      ally.side === archer.side && ally.arm !== 'archer' && ally.state === 'frontline' && ally.lane === archer.lane &&
      ally.troops > 0 && ally.morale > 0 && ally.dangerUntil === undefined &&
      (!engaged || ally.fighting) && (ally.x - archer.x) * sign > 0.35 &&
      (threat.x - ally.x) * sign >= -0.65 && distance(archer, ally) <= 8.8 &&
      Math.abs(ally.z - archer.z) <= 3.25)
  }

  private bowDuty(guard: Squad, foes: Squad[]) {
    for (const archer of this.squads) {
      if (archer.side !== guard.side || archer.lane !== guard.lane || archer.arm !== 'archer' || archer.state !== 'frontline' ||
          archer.dangerUntil !== undefined || !archer.troops || !archer.morale || distance(archer, guard) > 9.5) continue
      const duty = foes.find((foe) => targetable(foe) &&
        (this.intendedSupport(archer) === foe.lane || distance(archer, foe) <= arms.archer.range + 2.75))
      if (duty) return { archer, duty }
    }
  }

  private updateFrontline(s: Squad, dt: number) {
    if (s.troops === 0 || s.morale === 0) {
      s.fighting = s.moving = false
      return
    }
    if (s.flank && this.advanceFlank(s, dt)) return
    const target = this.targetFor(s)
    const order = this.order(s), stats = arms[s.arm]
    const mod = combatModifiers(s, order)
    const slow = this.elapsed < s.slowedUntil ? 0.44 : 1
    const opening = this.elapsed <= RULES.opening.approachSeconds
    const pace = opening ? RULES.opening.marchBoost : 1
    if (target || !s.holdingFor) {
      this.marchFront(s, target, stats.speed * mod.speed * slow * this.raidBoost(s) * pace * abilityFactor(s.abilities?.mobility), dt)
    }
    s.fighting = !!target && contact(s, target) <= this.range(s)
    if (s.fighting && target) face(s, target.x - s.x, target.z - s.z)
    const exertion = s.fighting ? RULES.stamina.engagedPerSecond : order === 'attack' ? RULES.stamina.assaultMarchPerSecond : 0
    const debugFactor = s.side === 'shu' && this.fatigueTest ? RULES.stamina.debugMultiplier : 1
    s.stamina = clamp(s.stamina + dt * (exertion ? -exertion * mod.stamina * debugFactor / abilityFactor(s.abilities?.endurance) : RULES.stamina.fieldRecoveryPerSecond), 0, 100)
    if (s.stamina < RULES.stamina.fatigueThreshold && s.fighting) {
      if (this.managed) {
        this.count(s, 'fatigue', dt)
        this.fact('fatigue', s, LANE_INFO[s.lane].label + s.name + '体能跌破30，攻防下降、士气流失')
      }
      s.morale = Math.max(0, s.morale - RULES.stamina.fatigueMoraleLossPerSecond * dt / abilityFactor(s.abilities?.composure))
      this.checkFormation(s)
      if (!holdsLine(s)) return
    }

    if (s.role === 'support' && s.stars >= 5 && target) this.tryRoar(s)
    if (target && targetable(target) && s.chargeArmed && contact(s, target) < (s.chargeArmed === 'breakthrough' ? 4 : 3.5)) this.charge(s, target)
    if (!target || !s.fighting || !targetable(target) || this.elapsed < s.nextAttack) return
    s.nextAttack = this.elapsed + stats.interval * (0.9 + this.random(s.id) * 0.2) / (slow < 1 ? 0.76 : 1)
    const damage = stats.damage * combatModifiers(s, order).attack * (0.73 + 0.27 * s.troops / s.maxTroops) *
      (0.8 + s.morale * 0.002) * (0.89 + this.random(s.id) * 0.22)
    if (s.arm === 'archer') {
      if (target.lane === this.intendedSupport(s)) this.supportCue(s, target)
      this.volley(s, target, contact(s, target) > stats.range ? damage * 0.75 : damage)
    }
    else {
      this.hit(s, target, damage)
      this.events.push({ kind: 'clash', ...this.impact(s, target), ranged: false })
      if (s.role === 'fighter' && s.stars >= 5 && this.elapsed >= s.nextSkill) {
        s.nextSkill = this.elapsed + RULES.skills.commandCooldown
        const skill = (s.identity ?? s.id) === 'guan-yu' ? 'glaive' : 'command'
        const allies = this.squads.filter((v) => v.side === s.side && v !== s && holdsLine(v) && distance(s, v) <= RULES.skills.commandRadius)
        for (const ally of allies) ally.morale = Math.min(100, ally.morale + RULES.skills.commandMorale)
        this.signature(skill, s, allies)
        this.report(s.name + '使出' + signatureName(skill, s.id))
      }
    }
  }

  private impact(s: Squad, target: Squad): Impact {
    return {
      side: s.side, unitId: s.id, targetId: target.id, heading: s.heading,
      at: { x: (s.x + target.x) / 2, z: (s.z + target.z) / 2 },
    }
  }

  private turnOpenLanes() {
    const active = this.squads.filter(onField)
    for (const s of active) {
      s.holdingFor = undefined
      if (s.state !== 'frontline' || s.flank || active.some((foe) => foe.side !== s.side && foe.lane === s.lane)) continue
      const laneIndex = LANES.indexOf(s.lane)
      const laneGap = (foe: Squad) => Math.abs(LANES.indexOf(foe.lane) - laneIndex)
      const support = this.intendedSupport(s)
      const foes = active.filter((foe) => foe.side !== s.side)
      const target = foes
        .sort((a, b) => Number(b.lane === support) - Number(a.lane === support) || laneGap(a) - laneGap(b) || distance(s, a) - distance(s, b))[0]
      if (!target) continue
      if (this.managed) {
        if (this.order(s) === 'guard') {
          this.fact('halt', s, s.name + '奉固守令留在' + LANE_INFO[s.lane].label + '，压住追击')
          continue
        }
        if (s.arm === 'archer' && targetable(target) && distance(s, target) <= arms.archer.range * 0.88) continue
        const duty = s.arm !== 'archer' && s.behavior === 'hold' && !support && this.order(s) !== 'attack' && this.bowDuty(s, foes)
        if (duty) {
          s.holdingFor = duty.archer.id
          s.moving = false
          this.fact('hold', s, s.name + '持阵掩护' + duty.archer.name + '，留在' + LANE_INFO[s.lane].label, duty.archer)
          continue
        }
      }
      if (s.arm === 'archer' && target.lane === support && contact(s, target) <= arms.archer.range) continue
      s.state = 'flanking'
      s.flank = { targetId: target.id, wing: Math.sign(s.z - target.z) || direction(s.side), turned: false }
      s.fighting = false
      s.moving = true
      this.event('turn', s)
      if (s.arm !== 'archer' && target.lane === support) this.supportCue(s, target)
      this.report(s.name + '穿过' + LANE_INFO[s.lane].label + '，转向策应' + LANE_INFO[target.lane].label)
    }
  }

  private advanceFlank(s: Squad, dt: number) {
    const flank = s.flank!
    const target = this.unit(flank.targetId)
    if (!target || !onField(target)) {
      s.state = 'frontline'
      s.flank = undefined
      s.lane = laneAt(s.z)
      s.offset = s.z - LANE_INFO[s.lane].z
      return false
    }

    const sign = direction(s.side)
    const order = this.order(s)
    const slowed = this.elapsed < s.slowedUntil ? 0.56 : 1
    const stride = arms[s.arm].speed * terrainModifiers(s.lane, s.arm).speed *
      (order === 'attack' ? 1.95 : order === 'guard' ? 1.45 : 1.7) * slowed * this.raidBoost(s) * dt * abilityFactor(s.abilities?.mobility)
    const archer = s.arm === 'archer'
    const approach = archer
      ? { x: boundX(target.x - sign * 6.2), z: LANE_INFO[target.lane].z + clamp(s.offset, -1.8, 1.8) }
      : { x: clamp(target.x + sign * 2.1, -field.gateX + 0.4, field.gateX - 0.4), z: clamp(target.z + flank.wing * 2.35, -field.halfDepth, field.halfDepth) }
    s.fighting = false
    s.stamina = Math.max(0, s.stamina - RULES.stamina.assaultMarchPerSecond * STANCES[order].stamina * dt / abilityFactor(s.abilities?.endurance))
    if (archer || !flank.turned) {
      if (!moveToward(s, approach, stride)) return true
      flank.turned = true
      if (!archer) return true
    } else if (distance(s, target) > 2.05) {
      moveToward(s, target, stride)
      return true
    }
    if (target.state === 'marching') return true

    const from = s.lane
    s.state = 'frontline'
    s.flank = undefined
    s.lane = target.lane
    s.offset = s.z - LANE_INFO[s.lane].z
    s.moving = false
    s.fighting = true
    face(s, target.x - s.x, target.z - s.z)
    if (archer) return true

    this.landFlank(s, target, from)
    return true
  }

  private landFlank(s: Squad, target: Squad, from: Lane) {
    s.chargeArmed = null
    const obscured = isCavalry(s.arm) && this.enemyFog(s.side, s, target) ? RULES.strategy.fog.enemyChargePower : 1
    const boost = isCavalry(s.arm) ? this.raidBoost(s) : 1
    s.flankHits++
    this.events.push({ kind: 'flank', ...this.impact(s, target) })
    this.report(s.name + '侧背合围，' + target.name + '军心动摇')
    this.knockback(s, target, (isCavalry(s.arm) ? 0.83 : 0.47) * obscured, RULES.flank.stagger * obscured)
    const before = target.troops
    const moraleBefore = Math.round(target.morale)
    const moraleStart = target.morale
    const turn: BattleTurn = { kind: 'flank', time: this.elapsed, side: s.side, unitId: s.id, targetId: target.id, lane: target.lane,
      text: s.name + (from !== target.lane ? '从' + LANE_INFO[from].label + '转援，' : '') + '侧击' + LANE_INFO[target.lane].label + target.name }
    // The impact may immediately rout the target. Record the hit before that exit.
    this.turningPoints.push(turn)
    this.hit(s, target, arms[s.arm].damage * RULES.flank.damage * combatModifiers(s, this.order(s)).attack * obscured * boost,
      RULES.flank.morale * obscured)
    turn.text += moraleBefore > Math.round(target.morale) ? '，士气 ' + moraleBefore + '→' + Math.round(target.morale) + '。'
      : '，折兵 ' + (Math.floor(before) - Math.floor(target.troops)) + ' 人。'
    if (this.managed) {
      this.count(s, 'flank')
      this.count(s, 'flankMorale', moraleStart - target.morale)
      this.fact('flank', s, turn.text, target, target.lane)
    }
    this.tryPierce(s, target, before)
    s.nextAttack = this.elapsed + arms[s.arm].interval * 0.62
  }

  private pushContact(dt: number) {
    const { threshold, maxSpeed } = RULES.pressure
    for (const lane of LANES) {
      const engaged = this.squads.filter((s) => s.lane === lane && s.state === 'frontline' && s.fighting && s.arm !== 'archer' && !s.flank)
      const strength = (side: Side) => engaged.filter((s) => s.side === side)
        .reduce((sum, s) => sum + power(s) * abilityFactor(s.abilities?.siege) * (this.order(s) === 'attack' ? 1.22 : 1), 0)
      const shu = strength('shu'), wei = strength('wei')
      if (!shu || !wei) continue
      const advantage = (shu - wei) / (shu + wei)
      const side = advantage > 0 ? 'shu' : 'wei'
      if (Math.abs(advantage) <= threshold || engaged.every((s) => s.side !== side || this.order(s) === 'guard')) continue
      const guarded = engaged.some((s) => s.side !== side && this.order(s) === 'guard')
      const stride = direction(side) * Math.min(maxSpeed, (Math.abs(advantage) - threshold) * 1.05) * (guarded ? 0.54 : 1) * dt
      for (const s of engaged) s.x = boundX(s.x + stride)
    }
  }

  private tryRoar(s: Squad) {
    if (this.elapsed < s.nextSkill) return
    const sign = direction(s.side)
    const foes = this.squads.filter((v) => {
      const forward = (v.x - s.x) * sign
      return v.side !== s.side && holdsLine(v) && forward >= -0.55 &&
        Math.abs(v.z - s.z) <= 1.3 + Math.max(0, forward) * 0.55 && distance(s, v) < 4.1
    })
    const rider = foes.some((v) => isCavalry(v.arm))
    if (!foes.length || (!rider && !s.fighting)) return
    s.nextSkill = this.elapsed + RULES.skills.roarCooldown
    this.event('roar', s)
    this.signature('roar', s, foes)
    this.report(s.name + LANE_INFO[s.lane].label + '断喝，敌军受挫')
    const damage = 18 * combatModifiers(s, this.order(s)).attack
    for (const foe of foes) {
      foe.x = boundX(foe.x + sign * 0.91)
      foe.slowedUntil = Math.max(foe.slowedUntil, this.elapsed + RULES.skills.roarSlowSeconds)
      this.hit(s, foe, damage, 5)
    }
  }

  private knockback(s: Squad, target: Squad, amount: number, stagger: number) {
    const resistance = this.order(target) === 'guard' || this.elapsed < target.shieldUntil ? 0.5 : 1
    target.x = boundX(target.x + s.heading.x * amount * resistance)
    const center = LANE_INFO[target.lane].z
    target.z = clamp(target.z + s.heading.z * amount * resistance, center - 2.96, center + 2.96)
    target.offset = target.z - center
    target.slowedUntil = Math.max(target.slowedUntil, this.elapsed + stagger)
  }

  private charge(s: Squad, target: Squad) {
    s.chargeArmed = null
    face(s, target.x - s.x, target.z - s.z)
    this.events.push({ kind: 'charge', ...this.impact(s, target) })
    this.report(s.name + LANE_INFO[s.lane].label + '轻骑突击，冲击敌阵')
    const terrain = terrainModifiers(s.lane, s.arm)
    const obscured = this.enemyFog(s.side, s, target) ? RULES.strategy.fog.enemyChargePower : 1
    const attack = combatModifiers(s, this.order(s)).attack
    this.knockback(s, target, 0.92 * obscured, 0.85 * obscured)
    const before = target.troops
    this.hit(s, target, 128 * terrain.chargeDamage * attack * obscured * this.raidBoost(s), RULES.skills.chargeMorale * terrain.chargeMorale * obscured, 'charge')
    this.tryPierce(s, target, before)
  }

  private tryPierce(s: Squad, target: Squad, troopsBeforeHit: number) {
    if (s.role !== 'assassin' || s.stars < 5 || this.elapsed < s.nextSkill) return
    s.nextSkill = this.elapsed + RULES.skills.pierceCooldown
    this.signature('pierce', s, [target], Math.round(troopsBeforeHit - target.troops))
    if (s.stars < 7) this.report(s.name + '铁骑破阵，冲散' + target.name + '前列')
  }

  private inFog(at: Point) {
    return this.zones.some((z) => z.spell === 'fog' && this.tick >= z.activeTick && this.tick < z.endTick && withinZone(z, at))
  }

  enemyFog(side: Side, from: Point, to: Point) {
    return side === 'wei' && (this.inFog(from) || this.inFog(to))
  }

  arrowAccuracy(side: Side, from: Point, to: Point) {
    return 0.92 * (this.enemyFog(side, from, to) ? RULES.strategy.fog.enemyArrowAccuracy : 1)
  }

  private volley(s: Squad, target: Squad, damage: number) {
    s.volleys++
    let round: ShotRound | undefined
    if (this.managed) {
      const nearest = this.squads.find((foe) => foe.side !== s.side && foe.arm !== 'archer' && targetable(foe) && contact(s, foe) < 3.5)
      const cover = this.screen(s, nearest ?? target, true)
      const disrupted = !!nearest && !cover
      round = { lane: s.lane, cover, disrupted, credited: false }
      this.count(s, 'rounds')
      if (disrupted) {
        this.count(s, 'disrupted')
        damage *= 0.58
        s.nextAttack += 0.85
        this.fact('suppressed', s, LANE_INFO[s.lane].label + s.name + '失去掩护，遭' + nearest.name + '贴阵打乱齐射', nearest)
      }
    }
    const piercing = s.role === 'adc' && s.stars >= 5 && s.volleys % 3 === 0 && this.elapsed >= s.nextSkill
    const sign = direction(s.side)
    const targets = [target]
    const gold = piercing && s.stars >= 7
    if (piercing) {
      s.nextSkill = this.elapsed + RULES.skills.volleyCooldown
      this.report(s.name + LANE_INFO[s.lane].label + '百步穿杨，箭贯后阵')
      const behind = this.squads.filter((v) => v.side !== s.side && v !== target && holdsLine(v) &&
        (v.x - target.x) * sign >= -0.3 && (v.x - target.x) * sign <= 4.6 && Math.abs(v.z - target.z) <= 2.7)
      targets.push(...behind.sort((a, b) => distance(target, a) - distance(target, b)).slice(0, 2))
      this.signature('volley', s, targets)
    }
    const origin = point(s)
    for (const [i, v] of targets.entries()) {
      const flight = clamp(distance(s, v) / 13.5, 0.38, 1.35)
      const arrows = gold ? 16 : s.volleys === 1 ? 8 : 4
      const arrowCount = Math.floor(arrows / targets.length) + Number(i < arrows % targets.length)
      this.events.push({ kind: 'volley', side: s.side, unitId: s.id, from: origin, to: point(v), flight, gold, arrowCount })
      this.arrows.push({
        source: s, target: v, origin, impactAt: this.elapsed + flight,
        hitRoll: this.random(s.id), fogged: this.enemyFog(s.side, origin, v), round,
        damage: damage * (piercing ? (i ? 0.96 : 1.55) : 1),
      })
    }
  }

  private landArrows() {
    this.arrows = this.arrows.filter((arrow) => {
      if (this.elapsed < arrow.impactAt) return true
      const { source, target, origin } = arrow
      const accuracy = arrow.fogged ? 0.92 * RULES.strategy.fog.enemyArrowAccuracy : this.arrowAccuracy(source.side, origin, target)
      if (targetable(target) && arrow.hitRoll < accuracy * (arrow.round?.disrupted ? 0.78 : 1)) {
        const damage = this.hit(source, target, arrow.damage, 0, 'ranged', arrow.round?.lane)
        if (arrow.round && damage > 0) this.creditVolley(source, arrow.round, damage)
        this.events.push({ kind: 'clash', ...this.impact(source, target), at: point(target), ranged: true })
      }
      return false
    })
  }

  private creditVolley(archer: Squad, round: ShotRound, damage: number) {
    const { cover, lane } = round
    if (cover) {
      const key = [cover.id, archer.id, lane].join('/')
      const entry = this.covers.get(key) ?? { guard: cover.id, archer: archer.id, lane, rounds: 0, damage: 0, firstAt: this.elapsed }
      entry.damage += damage
      entry.rounds += Number(!round.credited)
      this.covers.set(key, entry)
      this.fact('cover', cover, LANE_INFO[lane].label + cover.name + '顶在前阵，' + archer.name + '完成有效齐射', archer, lane)
    }
    this.count(archer, 'ranged', damage, lane)
    if (round.credited) return
    if (!cover && !round.disrupted) this.fact('exposed', archer, LANE_INFO[lane].label + archer.name + '未受贴阵干扰，齐射命中', undefined, lane)
    this.count(archer, 'effective', 1, lane)
    if (cover) {
      this.count(archer, 'covered', 1, lane)
      this.count(cover, 'protected', 1, lane)
    }
    round.credited = true
  }

  private hit(source: Squad, target: Squad, base: number, morale = 0, method: 'melee' | 'ranged' | 'charge' = 'melee', lane = source.lane) {
    const shield = this.elapsed < target.shieldUntil ? RULES.skills.shieldDamageTaken : 1
    if (this.managed) {
      if (method === 'ranged' && target.arm === 'shield') {
        base *= 0.78
        this.count(target, 'counters')
        this.fact('counter', target, LANE_INFO[target.lane].label + target.name + '重盾挡住部分' + source.name + '箭雨', source)
      } else if (method !== 'ranged' && source.arm === 'spear' && isCavalry(target.arm)) {
        base *= 1.22
        this.count(source, 'counters')
        this.fact('counter', source, LANE_INFO[source.lane].label + source.name + '长枪克骑，重创' + target.name + '前列', target)
      } else if (method === 'charge' && target.arm === 'spear') {
        base *= 0.64
        morale *= 0.64
        this.count(target, 'counters')
        this.fact('counter', target, LANE_INFO[target.lane].label + target.name + '长枪拒马，削弱' + source.name + '冲阵', source)
      }
    }
    const strength = abilityFactor(source.abilities?.siege) / abilityFactor(target.abilities?.protection, 0.009)
    return this.damage(target, base * strength * shield * combatModifiers(target, this.order(target)).damageTaken, morale, source, lane)
  }

  private damage(s: Squad, amount: number, morale: number, source?: Squad, lane?: Lane) {
    if (!onField(s)) return 0
    const casualties = Math.min(s.troops, amount)
    s.troops -= casualties
    s.morale = Math.max(0, s.morale - (morale + casualties / s.maxTroops * RULES.morale.lossPerTroopFraction) / abilityFactor(s.abilities?.composure))
    if (source) source.damageDealt += casualties
    else this.strategyDamage += casualties
    if (this.managed) {
      this.count(s, 'taken', casualties)
      if (source) this.count(source, 'damage', casualties, lane)
    }
    this.checkFormation(s, source)
    if (onField(s) && s.troops > 0 && s.morale > 0 && s.role === 'tank' && s.stars >= 5 && !s.usedShield && s.troops < s.maxTroops * 0.5) {
      s.usedShield = true
      s.shieldUntil = this.elapsed + RULES.skills.shieldSeconds
      this.event('shield', s)
      this.signature('shield', s)
      this.report(s.name + LANE_INFO[s.lane].label + '铁壁死守，整盾御敌')
    }
    return casualties
  }

  private checkFormation(s: Squad, source?: Squad) {
    if (s.side === 'wei') {
      if (s.troops === 0 || s.morale === 0) this.breakFormation(s, source)
      return
    }
    const threshold = s.stars <= 4 ? RULES.danger.lightBadgeThreshold : RULES.danger.threshold
    if (s.troops / s.maxTroops * 100 >= threshold && s.morale >= threshold) {
      s.dangerUntil = undefined
      return
    }
    if (s.dangerUntil === undefined) {
      s.dangerUntil = this.tick + ticks(RULES.danger.seconds)
      this.event('danger', s)
      this.report(s.name + LANE_INFO[s.lane].label + '危殆，立即鸣金接应')
    } else if (this.tick >= s.dangerUntil) this.breakFormation(s, source)
  }

  private breakFormation(s: Squad, source?: Squad) {
    if (s.side === 'shu') {
      const risk = this.random(s.id)
      s.casualty = risk < 0.53 ? 'injured' : risk < 0.86 ? 'captured' : undefined
    }
    s.state = s.casualty === 'captured' ? 'captured' : s.troops > 0 ? 'routed' : 'defeated'
    s.march = undefined
    s.flank = undefined
    s.raid = undefined
    s.dangerUntil = undefined
    s.moving = s.state === 'routed'
    s.fighting = false
    this.event('rout', s)
    const captured = s.state === 'captured'
    this.turningPoints.push({ kind: captured ? 'captured' : 'rout', time: this.elapsed, side: s.side, unitId: s.id, lane: s.lane,
      text: s.name + '在' + LANE_INFO[s.lane].label + (captured ? '被俘，所部 ' + Math.floor(s.troops) + ' 人失去战力。'
        : s.troops > 0 ? '溃退' + (s.casualty === 'injured' ? '，主将重伤。' : '。') : '兵尽阵溃。') })
    this.report(s.name + LANE_INFO[s.lane].label + '溃散' +
      (s.casualty === 'captured' ? '，主将被俘' : s.casualty === 'injured' ? '，主将重伤' : s.troops > 0 ? '，败退回营' : '，兵力耗尽'))
    if (source && holdsLine(source) && source.role === 'assassin' && source.stars >= 5 && (!this.managed || this.order(source) !== 'guard')) {
      source.chargeArmed = 'breakthrough'
    }
    this.fillSeats()
  }

  cast(spell: Spell, at: Point) {
    if (!this.canCast(spell) || !Number.isFinite(at.x) || !Number.isFinite(at.z) ||
        at.x < field.minX || at.x > field.maxX || Math.abs(at.z) > field.halfDepth) return false
    const settings = RULES.strategy[spell]
    const activeTick = this.tick + ticks(settings.warning)
    const zone: SpellZone = {
      id: ++this.serial, spell, point: point(at), tick: this.tick, activeTick,
      endTick: activeTick + ticks(settings.duration),
    }
    this.strategy -= settings.cost
    this.strategyCasts++
    this.zones.push(zone)
    this.events.push({ kind: 'cast', zone })
    this.report(this.advisor.name + '设下' + (spell === 'fire' ? '火墙' : '迷雾') + '，阵法将成')
    return true
  }

  private updateZones() {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zone = this.zones[i]
      if (this.tick >= zone.endTick) {
        this.zones.splice(i, 1)
        continue
      }
      if (this.tick < zone.activeTick) continue
      if (this.tick === zone.activeTick) this.events.push({ kind: 'activate', zone })
      if (zone.spell !== 'fire' || this.pursuit) continue
      const fire = RULES.strategy.fire
      for (const s of this.squads) {
        if (s.side === 'wei' && onField(s) && withinZone(zone, s)) {
          this.damage(s, fire.damagePerSecond * BATTLE_STEP, fire.moralePerSecond * BATTLE_STEP)
        }
      }
    }
  }

  private enemyFrontlineSeatOpen() {
    const limit = this.enemyFrontlineLimit
    return limit === undefined || this.squads.filter((unit) => unit.side === 'wei' && onField(unit)).length < limit
  }

  private updateAmbush() {
    const rider = this.squads.find((s) => s.ambush && s.state === 'reserve')
    if (!rider || this.elapsed < this.ambushAt) return
    const at = campGate('wei')
    if (!this.ambush) {
      if (!this.enemyFrontlineSeatOpen()) return
      const lane = LANES.reduce((weakest, candidate) =>
        this.laneAdvantage(candidate) < this.laneAdvantage(weakest) ? candidate : weakest,
      )
      this.ambush = { lane, startTick: this.tick, endTick: this.tick + ticks(RULES.ambush.warning), officerId: rider.id }
      this.events.push({ kind: 'enemy-warning', lane, at })
      this.report('敌营急报 · ' + rider.name + '奇兵将袭' + LANE_INFO[lane].label)
    } else if (this.tick === this.ambush.endTick) {
      const { lane } = this.ambush
      if (!this.enemyFrontlineSeatOpen()) {
        this.ambush = null
        return
      }
      this.events.push({ kind: 'enemy-strike', lane, at })
      this.beginMarch(rider, lane)
    }
  }

  step(speed: BattleSpeed = 1) {
    if (this.winner) return
    this.tick++
    this.battleTicks += speed === 1.5 ? 3 : 2
    const dt = BATTLE_STEP * speed
    if (this.tick === 1) {
      for (const s of this.squads) {
        if (s.state === 'frontline' && s.tacticalIntent?.kind === 'raid') this.beginRaid(s, edgeFor(s.lane), false)
      }
    }
    if (this.formation.tacticalIntents && this.elapsed >= RULES.opening.guard && this.elapsed - dt < RULES.opening.guard) {
      for (const lane of LANES) if (!this.manualOrders.has(lane)) this.orders[lane] = 'push'
    }
    for (const s of this.squads) if (onField(s)) this.fielded.add(s.side)
    this.strategy = Math.min(100, this.strategy + RULES.strategy.regenPerSecond * dt)
    this.updateZones()
    if (this.pursuit) {
      this.advancePursuit(this.pursuit, dt)
      return
    }
    this.updateAmbush()
    this.landArrows()
    for (const s of this.squads) {
      if (onField(s)) this.checkFormation(s)
      switch (s.state) {
        case 'frontline':
        case 'flanking':
          this.updateFrontline(s, dt)
          break
        case 'marching':
          this.march(s)
          break
        case 'raiding':
          this.advanceRaid(s, dt)
          break
        case 'resting': {
          const recovered = Math.min(100 - s.stamina, RULES.stamina.campRecoveryPerSecond * dt)
          s.stamina += recovered
          s.campStaminaGained += recovered
          s.morale = Math.min(100, s.morale + RULES.stamina.campMoralePerSecond * dt)
          if (s.side === 'shu' && !s.casualty && s.stamina === 100 && s.morale >= RULES.morale.reserveMinimum) s.state = 'reserve'
          break
        }
        case 'reserve':
          s.morale = Math.min(100, s.morale + RULES.stamina.campMoralePerSecond * dt)
          if (s.reinforcementAt !== undefined && this.elapsed >= s.reinforcementAt && (s.side !== 'wei' || this.enemyFrontlineSeatOpen())) {
            this.beginMarch(s, s.lane, s.offset)
          }
          break
      }
    }
    this.pushContact(dt)
    this.resolve()
    if (this.takingOrders) {
      for (const s of this.squads) {
        if (s.state === 'retreating' || s.state === 'routed') this.returnToCamp(s, dt)
      }
      this.turnOpenLanes()
    }
  }

  private resolve() {
    const shu = this.squads.some((s) => s.side === 'shu' && onField(s))
    const wei = this.squads.some((s) => s.side === 'wei' && onField(s))
    if (shu !== wei) {
      const side = shu ? 'shu' : 'wei'
      const defender = opponent(side)
      const reinforcements = this.squads.some((s) => s.side === defender && s.state === 'reserve' && (s.reinforcementAt !== undefined || s.ambush))
      const early = this.elapsed < RULES.duration.earliest
      const canRelieve = defender === 'shu' && !!this.reliefWindow
      if (!reinforcements && !canRelieve && (this.fielded.has(defender) || !early)) {
        this.beginPursuit(side)
        return
      }
    }
    if (this.elapsed < RULES.duration.limit) return
    const forces = { shu: this.forceBalance('shu'), wei: this.forceBalance('wei') }
    const ruling = timeDecision(forces, this.enemyName)
    this.decision = { ...ruling, forces, reason: 'time', enemyName: this.enemyName, time: this.elapsed,
      readyReserves: this.readyReserves().map((s) => s.name), turns: decisiveTurns(this.turningPoints, ruling.winner, false) }
    this.finish(this.decision, ruling.summary)
  }

  private beginPursuit(side: Side) {
    const loser = opponent(side)
    const gate = campGate(loser)
    const forces = { shu: this.forceBalance('shu'), wei: this.forceBalance('wei') }
    const readyReserves = this.readyReserves().map((s) => s.name)
    const turns = decisiveTurns(this.turningPoints, side, true)
    const lastExit = turns.at(-1)
    const line = lastExit ? '最后一队从' + LANE_INFO[lastExit.lane].label + '离阵' : '前线已空'
    const missed = loser === 'shu' && readyReserves.length > 0
    const waited = missed && lastExit && lastExit.time < RULES.duration.earliest && this.elapsed >= RULES.duration.earliest
    const reserves = waited ? '，后营未及补防' : missed ? '，' + readyReserves.join('、') + '仍在后营' : ''
    const summary = this.sideName(loser) + '军' + line + reserves + '，' + this.sideName(side) + '军以在阵的 ' + forces[side].fieldCount + ' 队赢得会战。'
    const turningPoints: BattleTurn[] = waited ? [lastExit, { kind: 'relief-expired', time: this.elapsed, side: loser, lane: lastExit.lane,
      text: '接应期结束，' + readyReserves.join('、') + '仍在后营待命。' }] : turns
    this.decision = { reason: 'pursuit', winner: side, time: this.elapsed, enemyName: this.enemyName, forces, readyReserves, turns: turningPoints, summary }
    const attackers = this.squads.filter((s) => s.side === side && onField(s)).sort((a, b) => distance(a, gate) - distance(b, gate))
    this.pursuit = {
      side, startTick: this.tick, endTick: this.tick + ticks(RULES.pursuit.duration), sealed: false, captures: [], attackers,
      get captured() { return this.captures.map((c) => c.id) },
      riders: attackers.filter((s) => s.arm === 'lightCavalry' && s.stamina === 100),
    }
    this.arrows = []
    for (const s of attackers) {
      if (s.state === 'flanking' || s.state === 'raiding') s.state = 'frontline'
      s.flank = undefined
      s.raid = undefined
      s.fighting = false
      s.chargeArmed = null
    }
    this.events.push({ kind: 'pursuit', side, at: gate })
    this.report(this.sideName(loser) + '军前线已空，' + this.sideName(side) + '军开始追击')
  }

  private advancePursuit(pursuit: Pursuit, dt: number) {
    const { side, attackers, riders } = pursuit
    const gate = campGate(opponent(side))
    const fugitives = this.squads.filter((s) => s.side !== side && s.state === 'routed')
    for (const [index, s] of attackers.entries()) {
      if (s.state === 'marching') {
        this.march(s)
        continue
      }
      const row = Math.ceil(index / 2)
      const at = { x: gate.x - direction(side) * (0.54 + row * 1.6), z: index ? (index % 2 ? -1.42 : 1.42) : 0 }
      const target = riders.includes(s) ? fugitives.reduce<Squad | undefined>((nearest, fugitive) =>
        !nearest || distance(s, fugitive) < distance(s, nearest) ? fugitive : nearest, undefined) : undefined
      moveToward(s, target ?? at, (isCavalry(s.arm) ? 7.35 : 5.8) * dt)
      if (!pursuit.sealed && distance(s, gate) <= RULES.pursuit.gateRadius) {
        pursuit.sealed = true
        this.events.push({ kind: 'seal', side, at: gate })
        this.report(s.name + '追至' + this.sideName(opponent(side)) + '军营门')
      }
    }
    for (const s of this.squads) {
      if (s.state !== 'routed' && s.state !== 'retreating') continue
      if (s.side === side || s.state === 'retreating') {
        this.returnToCamp(s, dt)
        continue
      }
      const fire = side === 'shu' && this.zones.some((zone) => zone.spell === 'fire' && this.tick >= zone.activeTick &&
        withinZone(zone, gate) && withinZone(zone, s))
      const cavalry = riders.some((rider) => holdsLine(rider) && distance(s, rider) <= RULES.pursuit.captureRadius)
      if (fire || cavalry) {
        s.state = 'captured'
        s.moving = false
        s.casualty = 'captured'
        pursuit.captures.push({ id: s.id, name: s.name, method: fire ? 'fire' : 'cavalry' })
        this.events.push({ kind: 'capture', unitId: s.id, side, at: point(s), method: fire ? 'fire' : 'cavalry' })
        this.report((fire ? '火墙封门' : '轻骑截击') + '，阵前生擒' + s.name)
      } else if (moveToward(s, gate, RULES.pursuit.escapeSpeed * dt)) {
        s.state = 'resting'
        s.moving = false
        s.x = -direction(s.side) * field.campX
        this.report(s.name + '已遁入营门')
      }
    }
    if (this.tick >= pursuit.endTick) {
      this.finish(this.decision!, this.sideName(side) + '军追击告终，生擒 ' + pursuit.captures.length + ' 将')
    }
  }

  private finish({ winner: side, reason }: BattleDecision, report: string) {
    this.winner = side
    this.endReason = reason
    for (const s of this.squads) s.fighting = s.moving = false
    this.events.push({ kind: 'victory', side, at: reason === 'pursuit' ? campGate(opponent(side)) : { x: 0, z: 0 } })
    this.report(report)
  }
}
