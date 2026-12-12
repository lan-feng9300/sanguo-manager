import { FLAG, GATE, ORDERS as OBJECTIVE_ORDERS, POINT, SCALES, SIDES, compareCrossings, fixed, progressDecision, pushRate, type Crossing, type V3Power } from './battleEngineV3Rules'
import { decisiveTurns, scoreLabels, timeDecision, type BattleDecision, type BattleTurn, type CommandRecord, type ForceBalance, type GateStatus, type PursuitCapture } from './battleDecision'
import { abilityFactor, officerBehavior, type Abilities, type Behavior } from './officerAbilities'
import { fieldNumbers, IRON_WALL_LEVELS, type BattleStats, type Cover, type FieldFact, type FieldNumbers, type IronWallLevel } from './battleStats'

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
const REACH_GATE = 1.7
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
  skills: { shieldSeconds: 3, shieldDamageTaken: IRON_WALL_LEVELS[0].damageTaken, roarSlowSeconds: 2, roarCooldown: 16, chargeMorale: 13,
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
  limits?: Abilities
  specialty?: string
  behavior?: Behavior
  openingOrder?: Stance
  rearDeployment?: { post: 0 | 1; allyId: string }
  defenderSlot?: string
  ironWall?: IronWallLevel | 0
}

function knownIronWall(officer: Officer) {
  if (officer.role === 'tank') return officer.ironWall ?? (officer.stars >= 5 ? 1 : 0)
  return 0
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
export type ConditionalOrders = {
  replace?: { target: string; reserve: string }
  press?: Lane
  defend?: Lane
}

export type Formation = {
  deployment?: { originId: string; troops: number; allocation?: Record<string, number> }
  conditions?: ConditionalOrders
  starters: readonly string[]
  reserves: readonly string[]
  rearTargets?: readonly [Lane, Lane]
  lanes?: readonly Lane[]
  advisor?: string
  tacticalIntents?: Readonly<Record<string, TacticalIntent>>
  relief?: { seat: number; lane: Lane }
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
    parsed[id] = !formation.rules && intent.kind === 'raid' && hasRaid ? { kind: 'push' } : intent
    if (intent.kind === 'raid') hasRaid = true
  }
  return parsed
}

export type BattleAdvisor = { id: string; name: string; strategy: number }
export type BattleSetup = {
  officers: readonly Officer[]; city: string; friendlyName?: string; enemyName: string; morale: number; advisor: BattleAdvisor
  capEnemyFrontline?: boolean
  objective?: { scale: keyof typeof SCALES; defender: Side; castleDefense?: number }
}
export type OpeningRoute = { unitId: string; kind: TacticalIntent['kind']; points: Point[] }
type March = { command?: CommandRecord; start: Point; target: Point; tick: number; ticks: number; secret?: EdgeLane; from?: Lane }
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
  hasRouted?: boolean
  deployed: boolean
  damageDealt: number
  flankHits: number
  rearTask?: { post: 0 | 1; allyId?: string; phase: 'waiting' | 'moving' | 'joined' | 'aiming' | 'escorting'; eta: number; effectRecorded?: boolean; vacatedLane?: Lane }
  holdingFor?: string
  startStamina: number
  numbers: FieldNumbers
  laneNumbers: Partial<Record<Lane, FieldNumbers>>
  march?: March
  flank?: Flank
  raid?: Raid
  tacticalIntent?: TacticalIntent
  supported?: true
  assignedLane?: Lane
}

export type ReserveSeat = { unitId: string | null; sentId: string | null }
export type RearThreat = { rear: Squad; foe: Squad; urgent: boolean }
export type CavalryFlank = { rider: Squad; target: Squad; approach: Point }
export type SpellZone = { id: number; spell: Spell; point: Point; tick: number; activeTick: number; endTick: number }
export type BattleReport = { id: number; time: number; text: string }
type UnitCue = 'march' | 'rally' | 'withdraw' | 'rout' | 'shield' | 'roar' | 'turn' | 'danger'
type Impact = { side: Side; unitId: string; targetId: string; at: Point; heading: Point }
export type SignatureKind = 'roar' | 'pierce' | 'volley' | 'shield' | 'glaive' | 'command'
export type SignatureEvent = {
  kind: 'signature'; skill: SignatureKind; unitId: string; side: Side; at: Point; heading: Point
  targets: { id: string; at: Point; moraleGain?: number }[]; damage?: number
}
export function signatureName(skill: SignatureKind, id: string) {
  if (skill === 'pierce') return id === 'zhao-yun' ? '七进七出' : '铁骑破阵'
  if (skill === 'command' && id !== 'cao-cao') return '整军振旅'
  return { roar: '当阳断喝', volley: '百步穿杨', shield: '铁壁死守', glaive: '青龙偃月', command: '魏武军令' }[skill]
}
export type RearEvent = { kind: 'rear-task'; action: 'assign' | 'arrive' | 'effect' | 'release'; time: number;
  unitId: string; side: Side; allyId: string; lane: Lane; at: Point; targetId?: string; damage?: number; reason?: 'departed' | 'battle-end' | 'automatic' }
export type BattleEvent =
  | RearEvent
  | SignatureEvent
  | { kind: UnitCue; side: Side; unitId: string; at: Point; sourceId?: string }
  | { kind: 'volley'; side: Side; unitId: string; targetId: string; allyId?: string; round: number; from: Point; to: Point; flight: number; gold: boolean; arrowCount: number }
  | (Impact & { kind: 'clash'; ranged: boolean; piercingTick?: number; damage?: number })
  | (Impact & { kind: 'charge' })
  | (Impact & { kind: 'flank'; time: number; from: Lane; to: Lane; moraleBefore: number; moraleAfter: number; targetAt: Point })
  | { kind: 'relieve'; unitId: string; outgoingId?: string; lane: Lane }
  | { kind: 'pursuit' | 'seal' | 'victory'; side: Side; at: Point }
  | { kind: 'capture'; side: Side; at: Point; unitId: string; method: 'fire' | 'cavalry' }
  | { kind: 'enemy-warning' | 'enemy-strike'; lane: Lane; at: Point }
  | { kind: 'raid-start'; unitId: string; side: Side; at: Point; lane: EdgeLane; reserve: boolean }
  | (Impact & { kind: 'raid-impact' | 'support'; lane: Lane })
  | { kind: 'cast' | 'activate'; zone: SpellZone }
  | { kind: 'objective'; phase: 'gate' | 'abandoned' | 'flag'; side: Side; lane: Lane; time: number; progress: number; holders: string[] }
  | { kind: 'transfer'; side: Side; unitId: string; from: Lane; to: Lane; time: number; arrivesAt: number }
  | { kind: 'open-lane'; side: Side; unitId: string; from: Lane; to?: Lane; time: number;
    action: 'advance' | 'hold' | 'flank' | 'relief'; reason: 'gate' | 'order' | 'cover' | 'pressure' | 'relief' | 'clear';
    gateSeconds: number; travelSeconds?: number }

type Arrow = {
  source: Squad
  target: Squad
  origin: Point
  impactAt: number
  piercingTick?: number
  hitRoll: number
  fogged: boolean
  damage: number
  round?: ShotRound
}
type ShotRound = { task?: Squad['rearTask']; coverLane: Lane; lane: Lane; cover?: Squad; disrupted: boolean; credited: boolean }
type ReliefPlan = { ok: true; incoming: Squad; outgoing?: Squad } | { ok: false; reason: 'unavailable' | 'capacity' | 'target' | 'secret' }

const RULES = THREE_LANE_RULES
const field = RULES.field
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const boundX = (x: number) => clamp(x, field.minX, field.maxX)
const point = ({ x, z }: Point): Point => ({ x, z })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const rearContact = 3.5
// Formations have width. The front ranks can lock shields even with different center lines.
const contact = (a: Point, b: Point) => Math.hypot(a.x - b.x, (a.z - b.z) * 0.56)
const ticks = (seconds: number) => Math.round(seconds / BATTLE_STEP)
const direction = (side: Side) => side === 'shu' ? 1 : -1
const opponent = (side: Side): Side => side === 'shu' ? 'wei' : 'shu'
export const holdsLine = (s: Squad) => s.state === 'frontline' || s.state === 'flanking'
const targetable = (s: Squad) => holdsLine(s) || s.state === 'raiding'
export const onField = (s: Squad) => targetable(s) || s.state === 'marching'
export const survivingTroops = (s: Squad) => s.state === 'captured' ? 0 : Math.floor(s.troops)
export const power = (s: Pick<Squad, 'troops' | 'morale' | 'stamina'>) =>
  s.troops * (0.55 + s.morale * 0.0045) * (0.75 + s.stamina * 0.0025)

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
  readonly objective?: NonNullable<BattleSetup['objective']>
  private readonly progress = { top: 0, mid: 0, bot: 0 }
  readonly progressDelta = { top: 0, mid: 0, bot: 0 }
  private reliefUsed = false
  private lostAt?: number
  private readonly previouslyHeld = new Set<Lane>()
  pursuit: Pursuit | null = null
  ambush: Ambush | null = null
  readonly formation: Formation
  readonly advisor: BattleAdvisor
  readonly city: string
  readonly friendlyName: string
  readonly enemyName: string
  readonly initialStrength: Record<Side, number>
  readonly openingRoutes: OpeningRoute[]
  strategyDamage = 0
  strategyCasts = 0
  strategyFogStops = 0
  strategyChargeStops = 0
  readonly facts: FieldFact[] = []
  readonly commands: CommandRecord[] = []
  private readonly spellOrders = new Map<number, CommandRecord>()
  private readonly covers = new Map<string, Cover>()
  private readonly seenFacts = new Set<string>()
  private readonly officerSeeds = new Map<string, number>()
  tick = 0
  private battleTicks = 0
  private seed: number
  private readonly battleSeed: number
  private serial = 0
  private arrows: Arrow[] = []
  private readonly fielded = new Set<Side>()
  private readonly ambushAt: number
  private readonly capEnemyFrontline: boolean
  private readonly fireHitsReported = new Set<string>()
  private readonly issuedOrders = new Set<Lane>()
  private readonly manualOrders = new Set<Lane>()
  private readonly movedManually = new Set<string>()
  private readonly triggered = new Set<keyof ConditionalOrders>()
  private readonly enemyRouts = new Set<Lane>()
  private readonly turningPoints: BattleTurn[] = []
  private readonly rearEvents: RearEvent[] = []
  private readonly laneChoices = new Map<string, string>()

  constructor(seed = EXPEDITION_SEED, formation = DEFAULT_FORMATION, stamina: Readonly<Record<string, number>> = {}, setup?: BattleSetup) {
    this.seed = this.battleSeed = seed >>> 0
    this.objective = setup?.objective
    this.capEnemyFrontline = setup?.capEnemyFrontline ?? false
    const officers = setup?.officers ?? ROSTER
    const intentions = formation.tacticalIntents ? formationIntents(formation, officers) : undefined
    this.formation = { ...formation, starters: [...formation.starters], reserves: [...formation.reserves],
      lanes: formation.lanes && [...formation.lanes], tacticalIntents: intentions }
    this.advisor = setup?.advisor ?? { id: 'liang', name: '诸葛亮', strategy: RULES.strategy.initial }
    this.strategy = this.advisor.strategy
    this.city = setup?.city ?? '宛城'
    this.friendlyName = setup?.friendlyName ?? '蜀'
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
    if (this.objective) for (const side of SIDES) {
      const excess = this.squads.filter((unit) => unit.side === side && onField(unit)).slice(RULES.frontlineLimit)
      for (const unit of excess) Object.assign(unit, {
        state: 'reserve', deployed: false, reinforcementAt: 0, x: campGate(side).x, z: 0,
      })
    }
    // Place both posts before resolving any order. A rear unit cannot be another rear unit's front.
    const rearAssignments = new Map<Squad, string>()
    for (const unit of this.squads) {
      const seat = formation.starters.indexOf(unit.id)
      let deployment = unit.rearDeployment
      if (unit.side === 'shu' && formation.rearTargets && (seat === 3 || seat === 4)) {
        const post = seat === 3 ? 0 : 1
        deployment = { post, allyId: formation.starters[LANES.indexOf(formation.rearTargets[post])] }
      }
      if (!deployment || unit.state !== 'frontline') continue
      const z = (LANE_INFO[deployment.post === 0 ? 'top' : 'bot'].z + LANE_INFO.mid.z) / 2
      Object.assign(unit, { x: -direction(unit.side) * (field.gateX - 0.45), z, lane: laneAt(z),
        offset: z - LANE_INFO[laneAt(z)].z, tacticalIntent: undefined })
      unit.rearTask = { post: deployment.post, phase: 'waiting', eta: 0 }
      rearAssignments.set(unit, deployment.allyId)
    }
    for (const [unit, allyId] of rearAssignments) this.assignRear(unit.id, allyId)
    this.seats = formation.reserves.map((unitId) => ({ unitId, sentId: null }))
    this.ambushAt = RULES.ambush.earliest + this.random() * (RULES.ambush.latest - RULES.ambush.earliest - 0.05)
    this.initialStrength = { shu: this.strength('shu'), wei: this.strength('wei') }
    if (this.objective) {
      for (const lane of LANES) this.orders[lane] = 'push'
    } else if (intentions) {
      for (const lane of LANES) this.orders[lane] = this.squads.some((s) => s.side === 'shu' && s.lane === lane && s.tacticalIntent?.kind === 'guard') ? 'guard' : 'push'
    }
    this.openingRoutes = this.squads.filter((s) => !!s.tacticalIntent).map((s) => this.openingRoute(s))
    this.report('两军列阵，三路交锋')
  }

  get elapsed() { return this.battleTicks / 60 }
  get managed() { return this.formation.rules === 'manager' }
  get enemyFrontlineLimit() { return this.capEnemyFrontline || this.objective ? RULES.frontlineLimit : undefined }
  get takingOrders() { return !this.winner && !this.pursuit }
  sideName(side: Side) { return side === 'shu' ? this.friendlyName : this.enemyName }
  canCast(spell: Spell) {
    return !this.winner && (!this.pursuit || (this.pursuit.side === 'shu' && spell === 'fire')) &&
      this.strategy >= RULES.strategy[spell].cost
  }

  spellDuration(spell: Spell) {
    return this.objective ? spell === 'fire' ? 4 : 5 : RULES.strategy[spell].duration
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
    s.numbers[field] = (s.numbers[field] ?? 0) + amount
    const numbers = s.laneNumbers[lane] ??= fieldNumbers()
    numbers[field] = (numbers[field] ?? 0) + amount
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
        survivors: survivingTroops(s), casualty: s.casualty, startStamina: s.startStamina,
        endStamina: s.deployed ? Math.max(0, Math.floor(Math.min(s.startStamina, s.stamina - s.campStaminaGained) + 1e-8)) : s.startStamina,
        numbers: { ...s.numbers }, lanes: Object.fromEntries(Object.entries(s.laneNumbers).map(([lane, n]) => [lane, { ...n }])),
        ironWallLevel: knownIronWall(s) || undefined,
      })),
      ...(this.rearEvents.length && { rearOrders: this.rearEvents.map((event) => ({ ...event })) }),
      strategy: this.strategyDamage, covers: [...this.covers.values()].map((entry) => ({ ...entry })), facts: [...this.facts],
      ...(this.objective && { fog: { missedShots: this.strategyFogStops, weakenedCharges: this.strategyChargeStops } }),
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

  private recordCommand(lane: Lane, text: string, source: CommandRecord['source'] = '手令', execution?: string) {
    if (!this.objective || !this.takingOrders) return
    const command: CommandRecord = { lane, text, time: this.elapsed, source }
    if (execution) command.executed = { time: this.elapsed, text: execution }
    this.commands.push(command)
    if (source !== '手令') this.report(source + ' · ' + LANE_INFO[lane].label + text)
    return command
  }

  setOrder(lane: Lane, order: Stance, trigger?: string) {
    if (!this.takingOrders || trigger && this.manualOrders.has(lane)) return
    if (this.orders[lane] === order && (this.manualOrders.has(lane) || !this.objective && !this.formation.tacticalIntents)) return
    this.issuedOrders.add(lane)
    if (!trigger) this.manualOrders.add(lane)
    this.orders[lane] = order
    if (this.objective && order !== 'guard') {
      for (const s of this.squads) if (s.side === 'shu' && s.lane === lane) s.assignedLane = undefined
    }
    const command = { guard: '就地固守', push: '稳步推进', attack: '擂鼓强攻' }
    const ranks = this.lineHolders(lane, 'shu')
    this.recordCommand(lane, (trigger ?? '') + command[order], trigger ? '条件军令' : '手令',
      ranks.length ? ranks.map(unit => unit.name).join('、') + '领令' : '已设令，当时无驻阵部队')
    this.report(LANE_INFO[lane].label + '奉令，' + command[order])
    if (this.managed && order === 'guard') {
      for (const s of this.squads) {
        if (s.side !== 'shu' || s.lane !== lane || !s.flank) continue
        s.flank = undefined
        s.state = 'frontline'
        if (this.objective) s.lane = laneAt(s.z)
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
      if (s.rearTask && s.rearTask.phase !== 'joined') continue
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

  rearThreats(): RearThreat[] {
    if (!this.managed || !this.takingOrders) return []
    const threats: RearThreat[] = []
    for (const rear of this.squads) {
      if (rear.side !== 'shu' || rear.arm !== 'archer' || rear.state !== 'frontline') continue
      let nearest: Squad | undefined
      let gap = rearContact
      for (const foe of this.squads) {
        if (foe.side === rear.side || foe.lane !== rear.lane || foe.arm === 'archer' || foe.state !== 'frontline' ||
            foe.troops <= 0 || foe.morale <= 0 || (!foe.fighting && !foe.moving)) continue
        const reach = contact(foe, rear)
        if (reach >= gap || this.screen(rear, foe, false)) continue
        nearest = foe
        gap = reach
      }
      if (nearest) threats.push({ rear, foe: nearest, urgent: rear.dangerUntil !== undefined })
    }
    return threats
  }

  cavalryFlanks(): CavalryFlank[] {
    return this.fieldFlanks().filter(({ rider }) => isCavalry(rider.arm))
  }

  fieldFlanks(): CavalryFlank[] {
    if (!this.managed || !this.takingOrders) return []
    const routes: CavalryFlank[] = []
    for (const rider of this.squads) {
      if (!rider.flank || rider.raid || rider.morale <= 0 || rider.troops <= 0) continue
      const target = this.unit(rider.flank.targetId)
      if (target && onField(target) && target.lane !== rider.lane) {
        routes.push({ rider, target, approach: rider.flank.turned ? point(target) : this.flankApproach(rider, target, rider.flank.wing) })
      }
    }
    return routes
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
    if (this.objective) {
      if (!this.takingOrders || this.lostAt === undefined || this.squads.some((s) => s.side === 'shu' && onField(s))) return
      const ready = this.readyReserves()
      if (ready.length) return { names: ready.map((s) => s.name), seconds: Math.max(0, Math.ceil(RULES.duration.limit - this.elapsed)) }
      return
    }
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

  deployReserve(seatIndex: number, lane: Lane, replaceId?: string, secret?: EdgeLane,
    source: CommandRecord['source'] = '手令') {
    const plan = this.reliefPlan(seatIndex, lane, replaceId, secret)
    if (!plan.ok) return plan
    const { incoming, outgoing } = plan
    if (source === '手令') {
      this.movedManually.add(incoming.id)
      if (outgoing) this.movedManually.add(outgoing.id)
    }
    const threatened = this.managed && !secret && this.rearThreats().some(({ rear }) => rear.lane === lane)
    this.seats[seatIndex] = { unitId: outgoing?.id ?? null, sentId: incoming.id }
    if (outgoing) {
      this.recall(outgoing)
    }
    this.beginMarch(incoming, lane, outgoing?.offset, secret)
    const change = outgoing ? '换下' + (outgoing.lane === lane ? '' : LANE_INFO[outgoing.lane].label) + outgoing.name : '增援'
    incoming.march!.command = this.recordCommand(lane, (source === '条件军令' ? '兵力不足30%，' : '') +
      incoming.name + change + (secret ? '，走密道' : ''), source)
    if (threatened) this.events.push({ kind: 'relieve', unitId: incoming.id, outgoingId: outgoing?.lane === lane ? outgoing.id : undefined, lane })
    this.fillSeats()
    return plan
  }

  withdraw(id: string) {
    const s = this.unit(id)
    if (!this.takingOrders || !s || s.side !== 'shu' || !(this.objective ? onField(s) : targetable(s))) return false
    this.movedManually.add(s.id)
    this.recordCommand(s.lane, s.name + '鸣金', '手令', '撤离战线，余兵' + survivingTroops(s))
    this.recall(s)
    this.fillSeats()
    return true
  }

  private recall(s: Squad) {
    s.state = 'retreating'
    this.releaseRear(s)
    s.flank = undefined
    s.raid = undefined
    s.march = undefined
    s.dangerUntil = undefined
    s.fighting = false
    s.moving = true
    this.event('withdraw', s)
    this.turningPoints.push({ kind: 'withdraw', time: this.elapsed, side: s.side, unitId: s.id, lane: s.lane,
      text: s.name + '从' + LANE_INFO[s.lane].label + '鸣金撤回，保住 ' + survivingTroops(s) + ' 人。' })
    this.report(s.name + LANE_INFO[s.lane].label + '鸣金，撤回大营')
  }

  transfer(id: string, lane: Lane) {
    const s = this.unit(id)
    if (!this.objective || !this.takingOrders || !s || s.side !== 'shu' || s.state !== 'frontline' ||
        s.rearTask || !adjacentLanes(s.lane).includes(lane)) return false
    this.movedManually.add(s.id)
    const from = s.lane
    this.beginMarch(s, lane, undefined, undefined, point(s))
    s.march!.command = this.recordCommand(lane, s.name + '从' + LANE_INFO[from].label + '调入')
    return true
  }

  private fillSeats() {
    for (const seat of this.seats) {
      if (seat.sentId === null || seat.unitId) continue
      const waiting = this.squads.find((s) =>
        s.side === 'shu' && s.deployed && (!this.objective || !s.hasRouted) &&
        (s.state === 'resting' || s.state === 'reserve' || s.state === 'retreating' || s.state === 'routed') &&
        !this.seats.some((other) => other.unitId === s.id),
      )
      if (waiting) seat.unitId = waiting.id
    }
  }

  private beginMarch(s: Squad, lane: Lane, offset?: number, secret?: EdgeLane, origin?: Point) {
    const from = s.lane
    s.lane = lane
    const allies = this.squads.filter((v) => v.side === s.side && v.lane === lane && v !== s && onField(v))
    s.offset = offset ?? [0.25, -1.42, 1.45, -2.22, 2.18].find((o) => allies.every((v) => Math.abs(o - v.offset) >= 1.05)) ?? 0.25
    s.state = 'marching'
    s.tacticalIntent = undefined
    s.deployed = true
    s.moving = true
    s.fighting = false
    const start = origin ?? campGate(s.side)
    const target = secret ? raidEntrance(secret) : this.reinforcementTarget(s)
    const terrain = terrainModifiers(lane, s.arm)
    const effort = clamp((distance(start, target) - 10) / 16 + (1 - terrain.speed) * 0.7, 0, 1)
    const travel = this.objective
      ? this.objectiveMarchTime(s, lane)
      : RULES.march.min + (RULES.march.max - RULES.march.min) * effort
    s.march = { start, target, tick: this.tick, ticks: ticks(travel), secret, from: origin ? from : undefined }
    Object.assign(s, start)
    face(s, direction(s.side), 0)
    this.event('march', s)
    if (origin) this.events.push({ kind: 'transfer', side: s.side, unitId: s.id, from, to: lane,
      time: this.elapsed, arrivesAt: (this.tick + s.march.ticks) * BATTLE_STEP })
    this.report((s.side === 'wei' ? this.enemyName + '军' : '') + s.name + (origin ? '离开' + LANE_INFO[from].label : '出营') +
      '，' + (secret ? '奔赴' + LANE_INFO[lane].label + '密道' : '驰援' + LANE_INFO[lane].label))
    return s.march.ticks * BATTLE_STEP
  }

  private objectiveMarchTime(unit: Squad, lane: Lane) {
    return (3.6 - (clamp(unit.abilities?.mobility ?? 70, 15, 100) - 15) / 85 * 1.2) / terrainModifiers(lane, unit.arm).speed
  }

  arrivalEstimate(unit: Squad, lane: Lane) {
    return ticks(this.objectiveMarchTime(unit, lane)) * BATTLE_STEP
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
    const z = m.start.z + (m.target.z - m.start.z) * turn * turn * (3 - 2 * turn)
    face(s, x - s.x, z - s.z)
    s.x = x
    s.z = z
    if (t < 1) return
    if (m.command) m.command.executed = { time: this.elapsed, text: s.name + (m.secret ? '进入密道' : '到阵') }
    s.march = undefined
    s.state = 'frontline'
    s.assignedLane = m.from ? s.lane : undefined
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
    if (m.from) {
      const foe = this.targetFor(s)
      if (foe?.lane === s.lane) this.supportCue(s, foe)
    }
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
      if (this.formation.tacticalIntents && !this.issuedOrders.has(s.lane)) {
        return s.tacticalIntent?.kind === 'guard' && this.elapsed < RULES.opening.guard ? 'guard' : 'push'
      }
      return this.orders[s.lane]
    }
    if (this.objective) return s.openingOrder ?? 'push'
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
    if (s.tacticalIntent?.kind === 'support' && this.elapsed < RULES.opening.support && !this.issuedOrders.has(s.lane)) return s.tacticalIntent.lane
    return undefined
  }

  private supportCue(s: Squad, target: Squad) {
    if (s.supported) return
    s.supported = true
    this.events.push({ kind: 'support', ...this.impact(s, target), lane: target.lane })
    if (this.managed) this.fact('support', s, s.name + '协防' + LANE_INFO[target.lane].label + '，牵制' + target.name, target, target.lane)
    this.report(s.name + (s.arm === 'archer' ? '斜射支援' : '提前斜插协防') + LANE_INFO[target.lane].label + '，锁定' + target.name)
  }

  attackRange(s: Squad) {
    return s.arm === 'archer' && !s.volleys && this.elapsed <= RULES.opening.approachSeconds
      ? RULES.opening.firstVolleyRange : arms[s.arm].range
  }

  private rearEvent(s: Squad, allyId: string, action: RearEvent['action'], reason?: RearEvent['reason']) {
    const ally = this.unit(allyId)
    const event: RearEvent = { kind: 'rear-task', unitId: s.id, allyId, side: s.side, action, reason,
      at: point(s), lane: laneAt(ally?.z ?? s.z), time: this.elapsed }
    this.rearEvents.push(event)
    this.events.push(event)
    if (action === 'release' && reason !== 'battle-end')
      this.report(s.name + (s.state === 'frontline' ? '结束对' + ally?.name + '的支援，可点将改派' : '离阵，结束后援任务'))
  }

  assignRear(id: string, allyId: string) {
    return this.dispatchRear(id, allyId, false)
  }

  private dispatchRear(id: string, allyId: string, automatic: boolean) {
    const s = this.unit(id), ally = this.unit(allyId)
    if (!this.takingOrders || !s?.rearTask || s.state !== 'frontline' || !ally || ally.rearTask ||
        ally.side !== s.side || !onField(ally) || ally.morale <= 0 || ally.troops <= 0) return false
    if (s.rearTask.allyId === allyId) return true
    s.rearTask = { post: s.rearTask.post, allyId, phase: 'moving', eta: 0 }
    s.fighting = false
    s.chargeArmed = null
    this.rearEvent(s, allyId, 'assign', automatic ? 'automatic' : undefined)
    if (automatic) this.report(s.name + '自动转援' + ally.name)
    else if (this.tick) {
      this.movedManually.add(s.id)
      this.recordCommand(laneAt(ally.z), s.name + '改援' + ally.name, '手令', '改派生效')
    }
    this.moveRear(s, ally, this.rearFoe(s, ally), 0)
    return true
  }

  private releaseRear(departing?: Squad) {
    for (const s of this.squads) {
      const task = s.rearTask
      if (!task?.allyId || departing && s !== departing && task.allyId !== departing.id) continue
      this.rearEvent(s, task.allyId, 'release', departing ? 'departed' : 'battle-end')
      s.rearTask = { post: task.post, phase: 'waiting', eta: departing ? 2 : 0, vacatedLane: departing?.lane }
      s.fighting = s.moving = false
    }
    if (departing) departing.rearTask = undefined
  }

  private resumeRear(s: Squad, dt: number) {
    const task = s.rearTask!
    if (this.order(s) === 'guard') return
    task.eta = Math.max(0, task.eta - dt)
    if (task.eta > 1e-6) return
    task.eta = 0
    // Prefer the incoming relief on the vacated lane, then nearby fronts in combat.
    const priority = (unit: Squad) => Number(unit.lane === task.vacatedLane) * 2 + Number(unit.fighting)
    const next = this.squads.filter(unit => unit.side === s.side && !unit.rearTask &&
      onField(unit) && unit.morale > 0 && unit.troops > 0)
      .sort((a, b) => priority(b) - priority(a) || distance(s, a) - distance(s, b))[0]
    if (next) {
      // Do not abandon a close engagement just because a distant front needs help.
      const foe = this.targetFor(s)
      if (foe && distance(s, foe) <= Math.min(rearContact, this.attackRange(s))) return
      this.dispatchRear(s.id, next.id, true)
    } else {
      // No front remains. Rejoin normal lane movement at the current position.
      s.rearTask = undefined
      this.report(s.name + '无前将可援，转入' + LANE_INFO[s.lane].label + '前阵')
    }
  }

  private rearSpeed(s: Squad) {
    return arms[s.arm].speed * 1.65 * terrainModifiers(laneAt(s.z), s.arm).speed *
      abilityFactor(s.abilities?.mobility) * (this.elapsed < s.slowedUntil ? 0.44 : 1)
  }

  private rearRendezvous(s: Squad, ally: Squad): Point {
    const lane = laneAt(ally.z)
    return { x: boundX(ally.x - direction(s.side) * (s.arm === 'archer' ? 4 : 0.35)),
      z: LANE_INFO[lane].z + (s.rearTask!.post === 0 ? -1.45 : 1.45) }
  }

  private rearFoe(s: Squad, ally: Squad) {
    const lane = laneAt(ally.z)
    return this.squads.filter((v) => v.side !== s.side && targetable(v) && laneAt(v.z) === lane)
      .sort((a, b) => distance(ally, a) - distance(ally, b))[0]
  }

  private moveRear(s: Squad, ally: Squad | undefined, foe: Squad | undefined, dt: number, frontSpeed = 0) {
    const task = s.rearTask!
    s.moving = false
    if (!ally) return
    const bow = s.arm === 'archer'
    const range = this.attackRange(s)
    const destination = this.rearRendezvous(s, ally)
    const speed = this.rearSpeed(s)
    if (bow && foe && distance(s, foe) <= range) {
      task.phase = 'aiming'
      task.eta = 0
    } else if (!bow && task.phase === 'joined' && s.lane === laneAt(ally.z) && distance(s, ally) < 5) {
      this.marchFront(s, foe, frontSpeed, dt)
    } else {
      task.phase = 'moving'
      if (bow && foe) {
        const gap = distance(s, foe)
        const ratio = Math.max(0, gap - range + 0.04) / Math.max(0.01, gap)
        destination.x = s.x + (foe.x - s.x) * ratio
        destination.z = s.z + (foe.z - s.z) * ratio
      }
      task.eta = distance(s, destination) / speed
      const reached = moveToward(s, destination, speed * dt)
      if (reached && !bow) {
        task.phase = 'joined'
        task.eta = 0
        this.rearEvent(s, ally.id, 'arrive')
      } else if (reached && bow && !foe) {
        task.phase = 'escorting'
        task.eta = 0
      } else if (bow && foe && distance(s, foe) <= range) {
        task.phase = 'aiming'
        task.eta = 0
      }
    }
    s.lane = laneAt(s.z)
    s.offset = s.z - LANE_INFO[s.lane].z
  }

  private targetFor(s: Squad) {
    if (s.rearTask) {
      const ally = this.unit(s.rearTask.allyId)
      if (ally) return this.rearFoe(s, ally)
    }
    const support = this.intendedSupport(s)
    if (s.arm === 'archer' && support) {
      const threat = (foe: Squad) => power(foe) * arms[foe.arm].damage / arms[foe.arm].interval * (foe.stars >= 7 ? 1.35 : 1)
      const reachable = (foe: Squad) => Number(contact(s, foe) <= this.attackRange(s))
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
    // Close combat can put several allies at exactly the same stop point.
    // Break ties independently of update order, keeping real columns intact.
    let limit = idealX * sign
    for (const ally of this.squads) {
      if (ally === s || ally.side !== s.side || ally.lane !== s.lane || !holdsLine(ally) ||
          Math.abs(ally.offset - s.offset) >= 1.18) continue
      const gap = (ally.x - s.x) * sign
      if (gap < 0) continue
      if (gap === 0) {
        const pace = (unit: Squad) => unit.holdingFor ? 0 : arms[unit.arm].speed * STANCES[this.order(unit)].speed
        const priority = pace(s) - pace(ally)
        if (priority > 0 || priority === 0 && s.id < ally.id) continue
      }
      limit = Math.min(limit, ally.x * sign - 1.85)
    }
    const freeX = limit * sign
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
      (!ally.rearTask || ally.rearTask.phase === 'joined' || ally.rearTask.phase === 'waiting') &&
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
    if (s.rearTask?.phase === 'waiting') this.resumeRear(s, dt)
    const target = this.targetFor(s)
    const order = this.order(s), stats = arms[s.arm]
    const mod = combatModifiers(s, order)
    const slow = this.elapsed < s.slowedUntil ? 0.44 : 1
    const opening = this.elapsed <= RULES.opening.approachSeconds
    const pace = opening ? RULES.opening.marchBoost : 1
    const frontSpeed = stats.speed * mod.speed * slow * this.raidBoost(s) * pace * abilityFactor(s.abilities?.mobility)
    if (s.rearTask) this.moveRear(s, this.unit(s.rearTask.allyId), target, dt, frontSpeed)
    else if (target || !s.holdingFor) this.marchFront(s, target, frontSpeed, dt)
    const marching = s.rearTask?.phase === 'moving'
    s.fighting = !!target && !marching && (s.rearTask && s.arm === 'archer' ? distance(s, target) : contact(s, target)) <= this.attackRange(s)
    if (s.fighting && target) face(s, target.x - s.x, target.z - s.z)
    const exertion = s.fighting ? RULES.stamina.engagedPerSecond : (order === 'attack' || marching && s.moving) ? RULES.stamina.assaultMarchPerSecond : 0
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

    if (!marching && s.role === 'support' && s.stars >= 5 && target) this.tryRoar(s)
    if (!marching && target && targetable(target) && s.chargeArmed && contact(s, target) < (s.chargeArmed === 'breakthrough' ? 4 : 3.5)) this.charge(s, target)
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
        const targets = allies.map(ally => {
          const before = ally.morale
          ally.morale = Math.min(100, before + RULES.skills.commandMorale)
          return { id: ally.id, at: point(ally), moraleGain: ally.morale - before }
        })
        this.events.push({ kind: 'signature', skill, unitId: s.id, side: s.side, at: point(s), heading: point(s.heading), targets })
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
    if (this.objective) {
      this.decideOpenLanes()
      return
    }
    const active = this.squads.filter(onField)
    for (const s of active) {
      s.holdingFor = undefined
      if (s.state !== 'frontline' || s.flank || s.assignedLane === s.lane ||
          active.some((foe) => foe.side !== s.side && foe.lane === s.lane)) continue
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

  private decideOpenLanes() {
    const frontline = this.squads.filter((unit) => unit.state === 'frontline' && unit.troops > 0 && unit.morale > 0)
    for (const s of frontline) {
      if (s.rearTask) continue
      s.holdingFor = undefined
      const enemy = opponent(s.side)
      if (this.squads.some((foe) => foe.side === enemy && foe.lane === s.lane && onField(foe))) {
        this.laneChoices.delete(s.id)
        continue
      }

      const from = s.lane
      const sign = direction(s.side)
      const order = this.order(s)
      const speed = arms[s.arm].speed * terrainModifiers(from, s.arm).speed * abilityFactor(s.abilities?.mobility)
      const gateDistance = Math.max(0, field.gateX - REACH_GATE - sign * s.x)
      const gateSeconds = Math.max(gateDistance / (speed * Math.max(1, STANCES[order].speed)),
        (FLAG - sign * this.progress[from]) / (POINT * 4.2))
      const record = (action: 'advance' | 'hold' | 'flank' | 'relief', reason: 'gate' | 'order' | 'cover' | 'pressure' | 'relief' | 'clear',
        to?: Lane, travelSeconds?: number) => {
        const key = [from, to, action, reason].join('/')
        if (this.laneChoices.get(s.id) === key) return
        this.laneChoices.set(s.id, key)
        this.events.push({ kind: 'open-lane', side: s.side, unitId: s.id, from, to, time: this.elapsed, action, reason, gateSeconds, travelSeconds })
      }
      const explicit = s.side === 'shu' && this.issuedOrders.has(from)
      if (order === 'guard' || s.assignedLane === from) {
        record(order === 'guard' ? 'hold' : 'advance', 'order')
        if (order === 'guard') this.fact('halt', s, s.name + '固守' + LANE_INFO[from].label + '，压住追击')
        continue
      }
      if (explicit) {
        record('advance', 'order')
        continue
      }

      const allFoes = frontline.filter((foe) => foe.side === enemy && foe.state === 'frontline')
      const support = this.intendedSupport(s)
      const duty = s.arm !== 'archer' && s.behavior === 'hold' && !support && this.bowDuty(s, allFoes)
      const another = frontline.some((ally) => ally !== s && ally.side === s.side && ally.lane === from && ally.state === 'frontline' && !ally.rearTask && this.order(ally) !== 'guard')
      const candidates = adjacentLanes(from).flatMap((lane) => {
        const foes = allFoes.filter((foe) => foe.lane === lane)
        const target = foes.sort((a, b) => sign * (a.x - b.x) || distance(s, a) - distance(s, b))[0]
        if (!target) return []
        const wing = Math.sign(s.z - target.z) || sign
        const travelSeconds = (distance(s, this.flankApproach(s, target, wing)) + 2) / (speed * 1.7)
        const threat = -sign * this.progress[lane] / POINT
        const closing = field.gateX + sign * target.x < 8
        const urgent = threat >= 60 && closing
        const allied = this.squads.reduce((sum, ally) => {
          if (ally.side !== s.side || ally === s) return sum
          const rearFront = this.unit(ally.rearTask?.allyId)
          if (ally.rearTask?.phase === 'moving' && ally.rearTask.eta > travelSeconds) return sum
          const destination = rearFront ? laneAt(rearFront.z) : this.unit(ally.flank?.targetId)?.lane ?? ally.lane
          if (destination !== lane) return sum
          if (onField(ally)) {
            if (ally.march && (ally.march.tick + ally.march.ticks - this.tick) * BATTLE_STEP > travelSeconds) return sum
            return sum + power(ally) * (ally.state === 'marching' || ally.flank ? 0.85 : 1)
          }
          const due = ally.reinforcementAt ?? (ally.ambush && this.ambush?.lane === lane && this.ambush.endTick * BATTLE_STEP)
          return sum + (ally.state === 'reserve' && typeof due === 'number' && due <= this.elapsed + travelSeconds &&
            (ally.side !== 'wei' || this.enemyFrontlineSeatOpen()) ? power(ally) * 0.7 : 0)
        }, 0)
        const pressure = foes.reduce((sum, foe) => sum + power(foe), 0) - allied
        const useful = pressure > power(s) * (s.behavior === 'press' ? 0.24 : 0.58)
        if (lane !== support && !(urgent ? pressure > -power(s) * 0.2 : another && useful)) return []
        return [{ target, lane, wing, travelSeconds, urgent, score: pressure / Math.max(1, travelSeconds) + (urgent ? 800 : 0) + (lane === support ? 400 : 0) }]
      }).sort((a, b) => b.score - a.score)
      const choice = candidates[0]
      if (choice && s.arm !== 'archer' && choice.urgent && gateSeconds > 3.4) {
        const travel = this.beginMarch(s, choice.lane, undefined, undefined, point(s))
        record('relief', 'relief', choice.lane, travel)
      } else if (duty) {
        s.holdingFor = duty.archer.id
        s.moving = false
        record('hold', 'cover')
        this.fact('hold', s, s.name + '持阵掩护' + duty.archer.name + '，留在' + LANE_INFO[from].label, duty.archer)
      } else if (choice && (choice.lane === support || gateSeconds > Math.max(5, choice.travelSeconds + 2)) &&
          (s.arm !== 'archer' || distance(s, choice.target) > arms.archer.range * 0.88)) {
        s.state = 'flanking'
        s.flank = { targetId: choice.target.id, wing: choice.wing, turned: false }
        s.fighting = false
        s.moving = true
        record('flank', 'pressure', choice.lane, choice.travelSeconds)
        this.event('turn', s)
        this.report(s.name + '离开' + LANE_INFO[from].label + '，转援' + LANE_INFO[choice.lane].label)
      } else {
        record('advance', gateSeconds <= 5 ? 'gate' : 'clear')
      }
    }
  }

  private flankApproach(s: Squad, target: Squad, wing: number): Point {
    const sign = direction(s.side)
    return s.arm === 'archer'
      ? { x: boundX(target.x - sign * 6.2), z: LANE_INFO[target.lane].z + clamp(s.offset, -1.8, 1.8) }
      : { x: clamp(target.x + sign * 2.1, -field.gateX + 0.4, field.gateX - 0.4), z: clamp(target.z + wing * 2.35, -field.halfDepth, field.halfDepth) }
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

    const order = this.order(s)
    const slowed = this.elapsed < s.slowedUntil ? 0.56 : 1
    const stride = arms[s.arm].speed * terrainModifiers(s.lane, s.arm).speed *
      (order === 'attack' ? 1.95 : order === 'guard' ? 1.45 : 1.7) * slowed * this.raidBoost(s) * dt * abilityFactor(s.abilities?.mobility)
    const archer = s.arm === 'archer'
    const approach = this.flankApproach(s, target, flank.wing)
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
    if (obscured < 1) this.creditFog(s, target, 'charge')
    const boost = isCavalry(s.arm) ? this.raidBoost(s) : 1
    s.flankHits++
    const impact = this.impact(s, target)
    this.report(s.name + '侧背合围，' + target.name + '军心动摇')
    this.knockback(s, target, (isCavalry(s.arm) ? 0.83 : 0.47) * obscured, RULES.flank.stagger * obscured)
    const before = target.troops
    const moraleBefore = Math.round(target.morale)
    const moraleStart = target.morale
    const turn: BattleTurn = { kind: 'flank', time: this.elapsed, side: s.side, unitId: s.id, targetId: target.id, lane: target.lane,
      text: s.name + (from !== target.lane ? '从' + LANE_INFO[from].label + '转援，' : '') + '侧击' + LANE_INFO[target.lane].label + target.name }
    // The impact may immediately rout the target. Record the hit before that exit.
    this.turningPoints.push(turn)
    const impactIndex = this.events.length
    this.hit(s, target, arms[s.arm].damage * RULES.flank.damage * combatModifiers(s, this.order(s)).attack * obscured * boost,
      RULES.flank.morale * obscured, 'flank')
    this.events.splice(impactIndex, 0, {
      kind: 'flank', ...impact, time: this.elapsed, from, to: turn.lane, moraleBefore, moraleAfter: target.morale, targetAt: point(target),
    })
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
    if (obscured < 1) this.creditFog(s, target, 'charge')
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
    const lane = s.rearTask?.allyId ? laneAt(target.z) : s.lane
    let round: ShotRound | undefined
    if (this.managed) {
      const nearest = this.squads.find((foe) => foe.side !== s.side && foe.arm !== 'archer' && targetable(foe) && contact(s, foe) < rearContact)
      const cover = this.screen(s, nearest ?? target, true)
      const disrupted = !!nearest && !cover
      round = { lane, coverLane: s.lane, cover, disrupted, credited: false, task: s.rearTask }
      this.count(s, 'rounds', 1, lane)
      if (disrupted) {
        this.count(s, 'disrupted', 1, lane)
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
      this.report(s.name + LANE_INFO[lane].label + (s.rearTask ? '百步穿杨，集矢' + target.name : '百步穿杨，箭贯后阵'))
      const behind = this.squads.filter((v) => v.side !== s.side && v !== target && holdsLine(v) &&
        (v.x - target.x) * sign >= -0.3 && (v.x - target.x) * sign <= 4.6 && Math.abs(v.z - target.z) <= 2.7)
      if (!s.rearTask) targets.push(...behind.sort((a, b) => distance(target, a) - distance(target, b)).slice(0, 2))
      this.signature('volley', s, targets)
    }
    const origin = point(s)
    for (const [i, v] of targets.entries()) {
      const flight = clamp(distance(s, v) / 13.5, 0.38, 1.35)
      const arrows = gold ? 16 : s.volleys === 1 ? 8 : 4
      const arrowCount = Math.floor(arrows / targets.length) + Number(i < arrows % targets.length)
      this.events.push({ kind: 'volley', side: s.side, unitId: s.id, round: s.volleys, targetId: v.id, allyId: s.rearTask?.allyId, from: origin, to: point(v), flight, gold, arrowCount })
      this.arrows.push({
        source: s, target: v, origin, impactAt: this.elapsed + flight, piercingTick: piercing ? this.tick : undefined,
        hitRoll: this.random(s.id), fogged: this.enemyFog(s.side, origin, v), round,
        damage: damage * (piercing ? (i ? 0.96 : 1.55) : 1),
      })
    }
  }

  private measureCover(dt: number) {
    for (const archer of this.squads) {
      if (archer.arm !== 'archer' || archer.state !== 'frontline' || !archer.fighting) continue
      const target = this.targetFor(archer)
      if (!target || !targetable(target)) continue
      const nearest = this.squads.find((foe) => foe.side !== archer.side && foe.arm !== 'archer' && targetable(foe) && contact(archer, foe) < rearContact)
      const guard = this.screen(archer, nearest ?? target, true)
      if (!guard) continue
      const key = [guard.id, archer.id, archer.lane].join('/')
      const cover = this.covers.get(key) ?? { guard: guard.id, archer: archer.id, lane: archer.lane, rounds: 0, damage: 0, firstAt: this.elapsed }
      cover.seconds = (cover.seconds ?? 0) + dt
      this.covers.set(key, cover)
    }
  }

  private landArrows() {
    this.arrows = this.arrows.filter((arrow) => {
      if (this.elapsed < arrow.impactAt) return true
      const { source, target, origin } = arrow
      const accuracy = arrow.fogged ? 0.92 * RULES.strategy.fog.enemyArrowAccuracy : this.arrowAccuracy(source.side, origin, target)
      const disruption = arrow.round?.disrupted ? 0.78 : 1
      if (!targetable(target)) return false
      if (arrow.hitRoll < accuracy * disruption) {
        const damage = this.hit(source, target, arrow.damage, 0, 'ranged', arrow.round?.lane)
        if (arrow.round && damage > 0) {
          this.creditVolley(source, arrow.round, damage)
          this.recordRearEffect(source, target, damage, arrow.round.task, arrow.round.lane)
        }
        this.events.push({ kind: 'clash', ...this.impact(source, target), at: point(target), ranged: true, piercingTick: arrow.piercingTick, damage })
      } else if (accuracy < 0.92 && arrow.hitRoll < 0.92 * disruption) this.creditFog(source, target, 'arrow')
      return false
    })
  }

  private recordRearEffect(source: Squad, target: Squad, damage: number, task: Squad['rearTask'], lane: Lane) {
    if (!task?.allyId || task.effectRecorded || damage <= 0) return
    task.effectRecorded = true
    const event: RearEvent = { kind: 'rear-task', action: 'effect', time: this.elapsed, unitId: source.id,
      side: source.side, lane, at: point(target), targetId: target.id, allyId: task.allyId, damage }
    this.events.push(event)
    this.rearEvents.push(event)
  }

  private creditFog(source: Squad, target: Squad, kind: 'arrow' | 'charge') {
    if (kind === 'arrow') this.strategyFogStops++
    else this.strategyChargeStops++
    if (this.managed) this.fact('fog', source, '迷雾' + (kind === 'arrow' ? '令' + source.name + '的射击失准'
      : '削弱' + source.name + '的冲阵') + '，' + target.name + '受益', target, target.lane)
  }

  private creditVolley(archer: Squad, round: ShotRound, damage: number) {
    const { cover, coverLane, lane } = round
    if (cover) {
      const key = [cover.id, archer.id, coverLane].join('/')
      const entry = this.covers.get(key) ?? { guard: cover.id, archer: archer.id, lane: coverLane, rounds: 0, damage: 0, firstAt: this.elapsed }
      entry.damage += damage
      entry.rounds += Number(!round.credited)
      this.covers.set(key, entry)
      this.fact('cover', cover, LANE_INFO[coverLane].label + cover.name + '顶在前阵，' + archer.name + '完成有效齐射', archer, coverLane)
    }
    this.count(archer, 'ranged', damage, lane)
    if (round.credited) return
    if (!cover && !round.disrupted) this.fact('exposed', archer, LANE_INFO[lane].label + archer.name + '未受贴阵干扰，齐射命中', undefined, lane)
    this.count(archer, 'effective', 1, lane)
    if (cover) {
      this.count(archer, 'covered', 1, lane)
      this.count(cover, 'protected', 1, coverLane)
    }
    round.credited = true
  }

  private hit(source: Squad, target: Squad, base: number, morale = 0, method: 'melee' | 'ranged' | 'charge' | 'flank' = 'melee', lane = source.lane) {
    const wallLevel = knownIronWall(target)
    const shield = wallLevel && this.elapsed < target.shieldUntil ? IRON_WALL_LEVELS[wallLevel - 1].damageTaken : 1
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
    const castle = this.objective && target.side === this.objective.defender &&
      direction(target.side) * this.progress[target.lane] <= -GATE ? 1 + (this.objective.castleDefense ?? 0) : 1
    const unshielded = base * strength * combatModifiers(target, this.order(target)).damageTaken / castle
    if (this.managed && onField(target) && unshielded > 0) {
      if (target.arm === 'shield' && (method === 'charge' || method === 'flank' && isCavalry(source.arm))) this.count(target, 'impactTaken')
      if (shield < 1) this.count(target, 'shieldSaved', Math.min(target.troops, unshielded) - Math.min(target.troops, unshielded * shield))
    }
    const damage = this.damage(target, unshielded * shield, morale, source, lane)
    if (method !== 'ranged') this.recordRearEffect(source, target, damage, source.rearTask, lane)
    return damage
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
    if (onField(s) && s.troops > 0 && s.morale > 0 && knownIronWall(s) && !s.usedShield && s.troops < s.maxTroops * 0.5) {
      s.usedShield = true
      s.shieldUntil = this.elapsed + RULES.skills.shieldSeconds
      this.event('shield', s)
      this.signature('shield', s)
      this.report(s.name + LANE_INFO[s.lane].label + '铁壁死守，整盾御敌')
    }
    return casualties
  }

  private checkFormation(s: Squad, source?: Squad) {
    if (s.side === 'wei' && !this.objective) {
      if (s.troops === 0 || s.morale === 0) this.breakFormation(s, source)
      return
    }
    const threshold = !this.objective && s.stars <= 4 ? RULES.danger.lightBadgeThreshold : RULES.danger.threshold
    if (this.objective && s.troops <= 0) {
      this.breakFormation(s, source)
      return
    }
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
    if (s.side === 'shu' || this.objective) {
      let injurySeed = this.battleSeed ^ 0x2ad93d27
      for (const char of s.id) injurySeed = Math.imul(injurySeed ^ char.charCodeAt(0), 16777619)
      const risk = this.objective ? ((Math.imul(injurySeed, 1664525) + 1013904223) >>> 0) / 0x100000000 : this.random(s.id)
      s.casualty = risk < 0.53 ? 'injured' : risk < 0.86 ? 'captured' : undefined
    }
    if (s.side === 'wei') this.enemyRouts.add(s.lane)
    s.hasRouted = true
    s.state = s.casualty === 'captured' ? 'captured' : s.troops > 0 ? 'routed' : 'defeated'
    this.releaseRear(s)
    s.march = undefined
    s.flank = undefined
    s.raid = undefined
    s.dangerUntil = undefined
    s.moving = s.state === 'routed'
    s.fighting = false
    if (source && source.side !== s.side) this.count(source, 'routs', 1, s.lane)
    this.events.push({ kind: 'rout', side: s.side, unitId: s.id, at: point(s), sourceId: source?.id })
    const captured = s.state === 'captured'
    this.turningPoints.push({ kind: captured ? 'captured' : 'rout', time: this.elapsed, side: s.side, unitId: s.id, lane: s.lane,
      text: s.name + '在' + LANE_INFO[s.lane].label + (captured ? '被俘，所部 ' + Math.floor(s.troops) + ' 人失去战力。'
        : s.troops > 0 ? '溃退' + (s.casualty === 'injured' ? '，主将重伤。' : '。') : '兵尽阵溃。') })
    this.report(s.name + LANE_INFO[s.lane].label + '溃散' +
      (s.casualty === 'captured' ? '，主将被俘' : s.casualty === 'injured' ? '，主将重伤' : s.troops > 0 ? '，败退回营' : '，兵力耗尽'))
    if (source && !source.rearTask && holdsLine(source) && source.role === 'assassin' && source.stars >= 5 && (!this.managed || this.order(source) !== 'guard')) {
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
      endTick: activeTick + ticks(this.spellDuration(spell)),
    }
    this.strategy -= settings.cost
    this.strategyCasts++
    this.zones.push(zone)
    const command = this.recordCommand(laneAt(at.z), this.advisor.name + (spell === 'fire' ? '布火墙' : '布迷雾'))
    if (command) this.spellOrders.set(zone.id, command)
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
      if (this.tick === zone.activeTick) {
        const command = this.spellOrders.get(zone.id)
        if (command && this.takingOrders) command.executed = { time: this.elapsed, text: zone.spell === 'fire' ? '起火' : '起雾' }
        this.events.push({ kind: 'activate', zone })
      }
      if (zone.spell !== 'fire' || this.pursuit) continue
      const fire = RULES.strategy.fire
      for (const s of this.squads) {
        if (s.side === 'wei' && onField(s) && withinZone(zone, s)) {
          const casualties = this.damage(s, fire.damagePerSecond * BATTLE_STEP, fire.moralePerSecond * BATTLE_STEP)
          if (this.objective && holdsLine(s)) s.slowedUntil = Math.max(s.slowedUntil, this.elapsed + 2 * BATTLE_STEP)
          if (casualties > 0 && this.objective) {
            const key = zone.id + '/' + s.id
            if (!this.fireHitsReported.has(key)) {
              this.fireHitsReported.add(key)
              this.report('火墙命中' + s.name + '，所部持续掉兵')
              if (this.managed) this.fact('fire', s, '火墙在' + LANE_INFO[s.lane].label + '命中' + s.name)
            }
          }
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

  private lineHolders(lane: Lane, side: Side) {
    return this.squads.filter((s) => s.side === side && s.lane === lane && s.state === 'frontline' &&
      (!s.rearTask || s.rearTask.phase === 'joined') && s.troops > 0 && laneAt(s.z) === lane)
  }

  objectiveLines(requireEnemyHalf = false) {
    return LANES.map((lane) => {
      const progress = this.progress[lane]
      const side = progress > 0 ? 'shu' : 'wei'
      const holders = progress ? this.lineHolders(lane, side).filter((unit) => !requireEnemyHalf || direction(side) * unit.x > 0) : []
      return { lane, progress: holders.length ? progress / POINT : 0, holders: holders.map((s) => s.id) }
    })
  }

  gateStatus(includeApproach = false) {
    if (!this.objective) return []
    return LANES.flatMap((lane): GateStatus[] => {
      const progress = this.progress[lane]
      if (!progress || !includeApproach && Math.abs(progress) < GATE) return []
      const side = progress > 0 ? 'shu' : 'wei'
      const sign = direction(side)
      const ranks = this.lineHolders(lane, side)
      const lead = ranks.reduce<Squad | undefined>((front, unit) =>
        !front || sign * unit.x > sign * front.x ? unit : front, undefined)
      if (!lead) return []
      const blocker = this.targetFor(lead)
      return [{ lane, side, distance: this.gateDistance(lead, side), lead: lead.name, leadId: lead.id,
        blocker: blocker && laneAt(blocker.z) === lane && sign * (blocker.x - lead.x) > 0 && lead.fighting ? blocker.name : undefined,
        advancing: ranks.some((unit) => this.order(unit) !== 'guard') }]
    })
  }

  private gateDistance(at: Point, side: Side) {
    return Math.max(0, field.gateX - REACH_GATE - direction(side) * at.x)
  }

  private updateConditions() {
    const plan = this.formation.conditions
    if (!plan) return
    const { replace, press, defend } = plan
    if (replace && !this.triggered.has('replace') && !this.movedManually.has(replace.target) &&
        !this.movedManually.has(replace.reserve)) {
      const target = this.unit(replace.target)
      const seat = this.formation.reserves.indexOf(replace.reserve)
      if (target?.state === 'frontline' && this.formation.starters.includes(target.id) &&
          !this.manualOrders.has(target.lane) && target.troops > 0 && target.troops < target.maxTroops * 0.3 &&
          this.reserveInSeat(seat)?.id === replace.reserve &&
          this.deployReserve(seat, target.lane, target.id, undefined, '条件军令').ok) this.triggered.add('replace')
    }
    // Evaluate actual troops holding the line. Marchers cannot tilt the comparison.
    if (defend && !this.triggered.has('defend') && !this.manualOrders.has(defend)) {
      const troops = (side: Side) => this.lineHolders(defend, side).reduce((sum, unit) => sum + unit.troops, 0)
      const ours = troops('shu'), theirs = troops('wei')
      if (ours > 0 && ours < theirs * 0.75) {
        this.triggered.add('defend')
        this.setOrder(defend, 'guard', '驻兵不足敌军75%，')
      }
    }
    if (press && this.enemyRouts.has(press) && !this.triggered.has('press') && !this.manualOrders.has(press) &&
        this.lineHolders(press, 'shu').length) {
      this.triggered.add('press')
      this.setOrder(press, 'attack', '敌队溃败，')
    }
    this.enemyRouts.clear()
  }

  private updateRelief() {
    if (!this.objective) return
    const empty = !this.squads.some((s) => s.side === 'shu' && onField(s))
    if (empty) this.lostAt ??= this.elapsed
    else this.lostAt = undefined
    const plan = this.formation.relief
    if (plan && !this.reliefUsed && this.previouslyHeld.has(plan.lane) && this.seats[plan.seat]?.sentId === null &&
      !this.squads.some((s) => s.side === 'shu' && s.lane === plan.lane && onField(s)) &&
      this.lineHolders(plan.lane, 'wei').length > 0 &&
      this.squads.filter((s) => s.side === 'shu' && onField(s)).length < RULES.frontlineLimit) {
      this.reliefUsed = this.deployReserve(plan.seat, plan.lane, undefined, undefined, '失守接应').ok
    }
    for (const lane of LANES) if (this.lineHolders(lane, 'shu').length) this.previouslyHeld.add(lane)
  }

  private resolveObjective(dt: number) {
    const { scale, defender, castleDefense = 0 } = this.objective!
    const crossings: (Crossing & { lane: Lane })[] = []
    for (const lane of LANES) {
      const ranks = { shu: this.lineHolders(lane, 'shu'), wei: this.lineHolders(lane, 'wei') }
      let start = this.progress[lane]
      const previous = start > 0 ? 'shu' : 'wei'
      if (start && !ranks[previous].length) {
        this.events.push({ kind: 'objective', phase: 'abandoned', lane, side: previous, progress: start / POINT,
          holders: [], time: this.elapsed })
        start = 0
      }
      const orders: Record<Side, Stance> = { shu: 'push', wei: 'push' }
      const measure = (side: Side): V3Power => {
        const holders = ranks[side]
        const result: V3Power = { o: 0, d: 0, u: 0 }
        const sign = direction(side)
        if (holders.length && holders.every((unit) => this.order(unit) === 'guard')) orders[side] = 'guard'
        for (const unit of holders) {
          const order = OBJECTIVE_ORDERS[this.order(unit)]
          const land = terrainModifiers(lane, unit.arm)
          const mass = power(unit)
          const attack = (unit.abilities?.siege ?? 60) / 60
          const protection = (unit.abilities?.protection ?? 60) / 60
          const arm = unit.arm === 'archer' ? 0.35 : isCavalry(unit.arm) ? 1.1 : unit.arm === 'shield' ? 0.95 : 1
          const gate = side === defender && sign * start <= -GATE
          result.d += mass * protection * order.d * land.defense * (gate ? 1 + castleDefense : 1)
          result.u += mass * (attack + protection) / 2 * order.u * arm * Math.min(1, land.speed)
        }
        return result
      }
      const shu = measure('shu'), wei = measure('wei')
      const advance = fixed(pushRate(shu, wei, orders, SCALES[scale], 12) * dt)
      const side = advance >= 0 ? 'shu' : 'wei'
      const sign = direction(side)
      // A lead can build as the line approaches, but the banner falls only when an advancing unit reaches the gate.
      const bound = ranks[side].some((unit) => this.gateDistance(unit, side) === 0) ? FLAG : FLAG - POINT
      const end = this.progress[lane] = clamp(start + advance, sign === 1 ? -FLAG : -bound, sign === 1 ? bound : FLAG)
      this.progressDelta[lane] = (end - start) / POINT
      if (sign * start < GATE && sign * end >= GATE) {
        const time = this.elapsed - dt + dt * (GATE - sign * start) / Math.abs(advance)
        this.events.push({ kind: 'objective', phase: 'gate', lane, side, progress: GATE / POINT,
          holders: ranks[side].map((s) => s.id), time })
        this.turningPoints.push({ kind: 'gate', side, lane, time,
          text: this.sideName(side) + '军在' + LANE_INFO[lane].label + '推进至70，' + ranks[side].map((s) => s.name).join('、') + '仍在阵。' })
      }
      if (sign * end === FLAG && advance) crossings.push({ side, lane, distance: FLAG - sign * start, advance: Math.abs(advance) })
    }
    const [first, ...others] = crossings.sort((a, b) => compareCrossings(a, b, defender))
    if (first) {
      const { side, lane } = first
      const time = this.elapsed - dt + dt * first.distance / first.advance
      const lanes = this.objectiveLines()
      const defenderTie = others.some((other) => other.side !== side && compareCrossings(first, { ...other, side }, defender) === 0)
      const gates = this.gateStatus(true)
      const flagger = gates.find((gate) => gate.lane === lane)
      const summary = time.toFixed(2) + ' 秒 · ' + this.sideName(side) + '军' + (flagger?.lead ?? '') + '从' + LANE_INFO[lane].label +
        '破营夺旗。' + (defenderTie ? '双方同时夺旗，守方胜。' : '')
      this.events.push({ kind: 'objective', phase: 'flag', side, lane, time, progress: 100, holders: lanes.find((line) => line.lane === lane)!.holders })
      this.beginPursuit(side, { time, summary, objective: { kind: 'flag', lane, lanes, defenderTie, gates } })
      return
    }
    const disabled = !this.squads.some((s) => !s.casualty && s.troops > 0 && (
      onField(s) || !s.hasRouted && (s.state === 'retreating' || s.state === 'resting' || s.state === 'reserve')
    ))
    if (this.elapsed < RULES.duration.limit && !disabled) return
    const lanes = this.objectiveLines(true)
    const { winner, tie } = progressDecision(lanes.map(({ progress }) => fixed(progress)), defender)
    const ranked = (side: Side) => lanes.filter(line => direction(side) * line.progress > 0)
      .sort((a, b) => direction(side) * (b.progress - a.progress))
    const leaders = ranked(winner), rivals = ranked(opponent(winner))
    const index = leaders.findIndex((line, i) => Math.abs(line.progress) > Math.abs(rivals[i]?.progress ?? 0))
    const front = leaders[index]
    const { shu: leading, wei: trailing } = scoreLabels(Math.abs(front?.progress ?? 0), Math.abs(rivals[index]?.progress ?? 0))
    const summary = (disabled ? '双方失去作战能力' : '72 秒时限') + ' · ' + (tie
      ? '推进同分，守方' + this.sideName(winner) + '军胜。'
      : (index ? '最高路持平，比较次高路。' : '比较最高路。') + this.sideName(winner) + '军凭' +
        LANE_INFO[front.lane].label + '推进胜出（' + leading + ' 比 ' + trailing + '）。')
    const forces = { shu: this.forceBalance('shu'), wei: this.forceBalance('wei') }
    this.decision = { reason: 'time', winner, time: this.elapsed, enemyName: this.enemyName, forces,
      readyReserves: this.readyReserves().map((s) => s.name), turns: this.objectiveTurns(winner, front?.lane),
      summary, objective: { kind: disabled ? 'disabled' : 'time', lane: front?.lane, lanes, gates: this.gateStatus(true), defenderTie: tie } }
    this.reviewDecision(this.decision)
    this.finish(this.decision, summary)
  }

  private reviewDecision(decision: BattleDecision) {
    const { lane, lanes, kind, gates } = decision.objective!
    const alternate = lanes.filter(line => line.lane !== lane && line.progress)
      .sort((a, b) => Math.abs(b.progress) - Math.abs(a.progress))
    const rival = alternate.find(line => direction(decision.winner) * line.progress < 0) ?? alternate[0]
    decision.otherLane = rival?.lane
    const events = [...this.turningPoints, ...this.facts].sort((a, b) => a.time - b.time)
    decision.commands = this.commands.filter(command => command.time <= decision.time).map(command => {
      const executed = command.executed && command.executed.time <= decision.time ? command.executed : undefined
      const later = executed ? events.filter(event => event.time > executed.time && event.time <= decision.time &&
        event.lane === command.lane) : []
      const next = later.find(event => event.kind === 'fire' || event.kind === 'fog' || event.kind === 'rout' ||
        event.kind === 'captured' || event.kind === 'flank' || event.kind === 'gate') ?? later[0]
      return { ...command, executed, next: next && { time: next.time, text: next.text } }
    })
    const risk = decision.winner === 'shu' ? rival?.lane : lane
    const exposed = this.facts.find(fact => fact.kind === 'suppressed' && fact.lane === risk &&
      fact.time <= decision.time && this.unit(fact.actor)?.side === 'shu')
    const relief = decision.commands.find(c => c.lane === risk && c.source === '失守接应')
    const gate = gates?.find(g => g.lane === risk)
    const label = risk ? LANE_INFO[risk].label : ''
    if (kind === 'disabled') decision.advice = '双方都已失去作战能力，下次留一支后备轮换。'
    else if (kind === 'time') {
      const off = LANES.find(route => this.progress[route] > 0 && !lanes.find(line => line.lane === route)?.progress)
      decision.advice = off ? LANE_INFO[off].label + '未有部队越过中线维持进度，末段可改推或派后备接力。'
        : !lane ? '同分由守方获胜，留意次高路能否越过中线。'
        : '末段调兵前先确认' + LANE_INFO[lane!].label + '的驻兵位置，越过中线才计入裁决。'
    }
    else if (relief && !relief.executed)
      decision.advice = label + '接应未赶上裁决。下次可在前将溃退前手动换防，预留行军时间。'
    else if (exposed)
      decision.advice = (relief ? label + '已安排接应。' : label) + this.unit(exposed.actor)!.name +
        '曾失去屏护，可在同路前置盾兵或长枪。'
    else if (gate?.side === 'wei' && (relief || this.formation.relief?.lane === risk))
      decision.advice = label + '已安排接应，可把前排调到这一路，提前迎击' + gate.lead + '。'
    else if (gate?.side === 'wei' && decision.readyReserves.length)
      decision.advice = label + '受压时，可调' + decision.readyReserves[0] + '接防，或在大帐预设失守接应。'
    else if (gate?.blocker && gate.side === 'shu')
      decision.advice = label + gate.lead + '遇' + gate.blocker + '阻击，可试从邻路调兵协攻。'
    else if (gate?.side === 'wei') decision.advice = '下次在' + label + '加一名前排，留意' + gate.lead + '逼近营门。'
    else if (lane) decision.advice = '复看' + LANE_INFO[lane].label + '的推进次序，调兵前留一队在阵维持进度。'
  }

  private objectiveTurns(winner: Side, lane?: Lane) {
    if (!lane) return decisiveTurns(this.turningPoints, winner, false)
    const history = this.turningPoints.filter((turn) => turn.lane === lane).reverse()
    const gate = history.find((turn) => turn.kind === 'gate' && turn.side === winner)
    const encounter = history.find((turn) => turn.side !== winner && (turn.kind === 'rally' || turn.kind === 'rout' ||
      turn.kind === 'captured' || turn.kind === 'withdraw')) ?? history.find((turn) => turn.kind === 'flank')
    return gate || encounter ? [gate, encounter].filter((turn): turn is BattleTurn => !!turn).sort((a, b) => a.time - b.time)
      : decisiveTurns(this.turningPoints, winner, false)
  }

  step(speed: BattleSpeed = 1) {
    if (this.winner) return
    this.tick++
    const multiplier = this.objective || this.managed ? 1 : speed
    this.battleTicks += multiplier === 1.5 ? 3 : 2
    const dt = BATTLE_STEP * multiplier
    if (this.tick === 1) {
      for (const s of this.squads) {
        if (s.state === 'frontline' && s.tacticalIntent?.kind === 'raid') this.beginRaid(s, edgeFor(s.lane), false)
        else if (this.objective && s.state === 'frontline' && s.arm !== 'archer' && s.tacticalIntent?.kind === 'support') {
          this.beginMarch(s, s.tacticalIntent.lane, undefined, undefined, point(s))
        }
      }
    }
    if (this.formation.tacticalIntents && this.elapsed >= RULES.opening.guard && this.elapsed - dt < RULES.opening.guard) {
      for (const lane of LANES) if (!this.issuedOrders.has(lane)) this.orders[lane] = 'push'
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
          if (s.side === 'shu' && !s.casualty && (!this.objective || !s.hasRouted) && s.stamina === 100 && s.morale >= RULES.morale.reserveMinimum) s.state = 'reserve'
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
    if (this.objective) {
      if (this.managed) this.measureCover(dt)
      this.updateConditions()
      this.updateRelief()
      this.resolveObjective(dt)
    }
    else this.resolve()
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
    const ruling = timeDecision(forces, this.enemyName, this.friendlyName)
    this.decision = { ...ruling, forces, reason: 'time', enemyName: this.enemyName, time: this.elapsed,
      readyReserves: this.readyReserves().map((s) => s.name), turns: decisiveTurns(this.turningPoints, ruling.winner, false) }
    this.finish(this.decision, ruling.summary)
  }

  private beginPursuit(side: Side, ruling?: { time: number; summary: string; objective: NonNullable<BattleDecision['objective']> }) {
    this.releaseRear()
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
    this.decision = { reason: 'pursuit', winner: side, time: ruling?.time ?? this.elapsed, enemyName: this.enemyName, forces, readyReserves,
      turns: ruling ? this.objectiveTurns(side, ruling.objective.lane) : turningPoints, summary: ruling?.summary ?? summary, objective: ruling?.objective }
    if (ruling) this.reviewDecision(this.decision)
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
    if (ruling) {
      const withdrawing = this.squads.filter((unit) => unit.side === loser && onField(unit))
      for (const unit of withdrawing) {
        unit.state = 'routed'
        unit.flank = unit.raid = unit.march = undefined
        unit.dangerUntil = undefined
        unit.fighting = false
        unit.moving = true
        this.event('rout', unit)
      }
      if (withdrawing.length) this.report(this.sideName(loser) + '军余部脱离战线，向营门撤退')
    }
    this.events.push({ kind: 'pursuit', side, at: gate })
    this.report(ruling?.summary ?? (this.sideName(loser) + '军前线已空，' + this.sideName(side) + '军开始追击'))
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
      if (this.objective) {
        // Survivors outside the eight-second pursuit window leave the rendered battlefield.
        for (const unit of this.squads) {
          if (unit.side === side || (unit.state !== 'routed' && unit.state !== 'retreating')) continue
          unit.state = 'resting'
          unit.x = -direction(unit.side) * field.campX
          unit.z = 0
        }
      }
      this.finish(this.decision!, this.sideName(side) + '军追击告终，生擒 ' + pursuit.captures.length + ' 将')
    }
  }

  private finish({ winner: side, reason }: BattleDecision, report: string) {
    this.releaseRear()
    this.winner = side
    this.endReason = reason
    for (const s of this.squads) s.fighting = s.moving = false
    this.events.push({ kind: 'victory', side, at: reason === 'pursuit' ? campGate(opponent(side)) : { x: 0, z: 0 } })
    this.report(report)
  }
}
