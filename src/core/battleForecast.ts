import { abilityFactor } from './officerAbilities'
import { EXPEDITION_SEED, LANES, ThreeLaneBattle, combatModifiers, isCavalry, terrainModifiers, type BattleSetup, type Formation, type Lane, type Side, type Squad } from './threeLaneBattle'

export type ForecastInput = { formation: Formation; stamina: Readonly<Record<string, number>>; setup: BattleSetup }
export const FORECAST_ROUNDS = 32
export const FORECAST_RULE = '按开局部署与默认行为作战。第 8、28 秒向兵力最多的敌军前线落火，第 12、26、41 秒依次尝试派出后营第 1、2、3 席，驰援当时最吃紧的交战路。全程 1×，无其他指令。'
export const OBJECTIVE_FORECAST_RULE = '双方按假设敌阵与当前开局布置作战。我军经理未下临场军令、未施放锦囊，已设置的失守接应和条件军令照常执行。守军按假设的援军时机与军令行动。'
export const FORECAST_SEEDS = Array.from({ length: FORECAST_ROUNDS }, (_, index) => EXPEDITION_SEED + index * 104729)

export const COMPARISONS = {
  defense: '前排承伤', breach: '正面破阵', arrows: '远程火力', maneuver: '机动奇袭', condition: '体能／士气',
} as const
type Dimension = keyof typeof COMPARISONS
const dimensions = Object.keys(COMPARISONS) as Dimension[]
type Team = { index: number; field: number; rear: number; ready: number; power: Record<Dimension, number> }

function front(s: Squad) {
  return s.arm !== 'archer'
}

function squadPower(battle: ThreeLaneBattle, s: Squad, enemy: Squad[]) {
  const foot = front(s) && !isCavalry(s.arm)
  const horse = isCavalry(s.arm)
  const order = s.state === 'frontline' ? battle.order(s) : 'push'
  const stance = combatModifiers(s, order)
  const land = terrainModifiers(s.lane, s.arm)
  const vitality = (0.55 + s.morale * 0.0045) * (0.68 + s.stamina * 0.0032)
  const mass = s.troops * vitality
  const damage = abilityFactor(s.abilities?.siege)
  const motion = abilityFactor(s.abilities?.mobility)
  const screened = battle.squads.some((ally) => ally.side === s.side && ally.lane === s.lane && ally.state === 'frontline' &&
    front(ally) && ally.tacticalIntent?.kind !== 'raid')
  const arrows = enemy.some((v) => v.arm === 'archer')
  const rider = enemy.some((v) => isCavalry(v.arm))
  const raid = s.tacticalIntent?.kind === 'raid'
  return {
    defense: mass * (s.arm === 'shield' ? 1.42 : foot ? 1.02 : horse ? 0.62 : 0) * (s.arm === 'shield' && arrows ? 1.12 : 1) /
      stance.damageTaken * abilityFactor(s.abilities?.protection, 0.009) * (raid ? 0.45 : 1),
    breach: mass * (s.arm === 'archer' ? 0 : s.arm === 'shield' ? 0.52 : 1) * damage * stance.attack *
      (s.arm === 'spear' && rider ? 1.22 : 1) * (raid ? 0.35 : order === 'guard' ? 0.68 : 1),
    arrows: s.arm === 'archer' ? mass * damage * stance.attack * (screened ? 1.12 : 0.77) : 0,
    maneuver: mass * (horse ? 1.32 : raid ? 1.23 : foot ? 0.44 : 0.17) * land.speed * motion *
      (order === 'guard' ? 0.45 : 1) * (s.behavior === 'press' ? 1.12 : 1),
    condition: mass * (abilityFactor(s.abilities?.composure) + abilityFactor(s.abilities?.endurance)) / 2,
  }
}

function index(values: Record<Dimension, number>) {
  return values.defense * 0.24 + values.breach * 0.22 + values.arrows * 0.24 + values.maneuver * 0.14 + values.condition * 0.16
}

export function friendlyOpening({ formation, stamina, setup }: ForecastInput) {
  const battle = new ThreeLaneBattle(EXPEDITION_SEED, formation, stamina, {
    ...setup, officers: setup.officers.filter(({ side }) => side === 'shu'),
  })
  const starters = battle.squads.filter((unit) => unit.state === 'frontline' && !unit.rearTask)
  return LANES.map((lane) => {
    const stationed = starters.filter((unit) => unit.lane === lane)
    const stays = stationed.filter(({ arm, tacticalIntent }) => arm === 'archer' || !tacticalIntent ||
      tacticalIntent.kind === 'push' || tacticalIntent.kind === 'guard')
    const power = stays.reduce((total, unit) => {
      const rating = squadPower(battle, unit, [])
      return { defense: total.defense + rating.defense, breach: total.breach + rating.breach }
    }, { defense: 0, breach: 0 })
    const incoming = battle.squads.filter((unit) =>
      unit.state === 'frontline' && (unit.tacticalIntent?.kind === 'support' && unit.tacticalIntent.lane === lane ||
        unit.rearTask?.allyId && stationed.some(({ id }) => id === unit.rearTask?.allyId)))
    return { lane, names: stationed.map(({ name }) => name), incoming: incoming.map(({ name }) => name),
      exposed: stays.length && stays.every(({ arm }) => arm === 'archer') ? stays.map(({ name }) => name) : [],
      empty: !stays.length, ...power }
  })
}

export function matchup({ formation, stamina, setup }: ForecastInput) {
  const battle = new ThreeLaneBattle(EXPEDITION_SEED, formation, stamina, setup)
  const starters = battle.squads.filter((s) => s.state === 'frontline')
  const rated = battle.squads.map((s) => {
    const enemies = starters.filter((v) => v.side !== s.side && v.lane === s.lane)
    return { s, values: squadPower(battle, s, enemies) }
  })
  function team(side: Side): Team {
    const ours = rated.filter(({ s }) => s.side === side)
    const power = { defense: 0, breach: 0, arrows: 0, maneuver: 0, condition: 0 }
    let field = 0, rear = 0, ready = 0
    for (const { s, values } of ours) {
      const starts = s.state === 'frontline'
      if (starts) field += s.troops
      else rear += s.troops
      if (!starts && s.state === 'reserve') ready++
      for (const dimension of dimensions) power[dimension] += values[dimension] * (starts ? 1 : s.state === 'reserve' ? 0.42 : 0.28)
    }
    return { index: Math.round(index(power)), field, rear, ready, power }
  }

  function lanePower(lane: Lane, side: Side) {
    return rated.reduce((sum, { s, values }) => {
      if (s.side !== side || s.state !== 'frontline') return sum
      const intent = s.tacticalIntent
      if (s.lane === lane) return sum + index(values) * (intent?.kind === 'support' ? 0.72 : intent?.kind === 'raid' ? 0.47 : 1)
      return sum + (intent?.kind === 'support' && intent.lane === lane ? index(values) * 0.28 : 0)
    }, 0)
  }
  const lanes = LANES.map((lane) => {
    const ours = starters.filter((s) => s.side === 'shu' && s.lane === lane)
    const theirs = starters.filter((s) => s.side === 'wei' && s.lane === lane)
    const edge = lanePower(lane, 'shu') - lanePower(lane, 'wei')
    const tolerance = (lanePower(lane, 'shu') + lanePower(lane, 'wei')) * 0.055
    const advantage = edge > tolerance ? '优势' : edge < -tolerance ? '劣势' : '均势'
    const spear = (own: Squad[], enemy: Squad[]) => own.find((s) => s.arm === 'spear' && enemy.some((v) => isCavalry(v.arm)))
    const archer = ours.find((s) => s.arm === 'archer')
    const screen = ours.find((s) => front(s) && s.tacticalIntent?.kind !== 'raid' && s.behavior === 'hold')
      ?? ours.find((s) => front(s) && s.tacticalIntent?.kind !== 'raid')
    const low = ours.find((s) => s.stamina < 70)
    const support = starters.find((s) => s.side === 'shu' && s.tacticalIntent?.kind === 'support' && s.tacticalIntent.lane === lane)
    const rider = [...ours, ...theirs].find((s) => isCavalry(s.arm))
    const raid = ours.find((s) => s.tacticalIntent?.kind === 'raid')
    const pike = spear(ours, theirs) ?? spear(theirs, ours)
    const guards = ours.find((s) => s.tacticalIntent?.kind === 'guard')
    const reason = [
      ours.length ? undefined : support ? support.name + '从邻路协防' : '我方未排首发',
      theirs.length ? undefined : '守方无首发',
      pike && pike.name + '长枪对骑',
      archer && (screen ? screen.name + '可护' + archer.name : archer.name + '独守易被贴阵'),
      low && low.name + '体能' + low.stamina,
      lane === 'top' && rider && '林地减慢' + rider.name,
      lane === 'bot' && rider?.arm === 'lightCavalry' && '平川利' + rider.name + '冲阵',
      raid && raid.name + '离阵走密道',
      guards && guards.name + '开局固守',
      support && ours.length > 0 && support.name + '自邻路协防',
    ].filter(Boolean).slice(0, 2).join(' · ')
    return { lane, advantage, reason: reason || ours.map((s) => s.name).join('、') + ' 对 ' + theirs.map((s) => s.name).join('、') }
  })
  return { shu: team('shu'), wei: team('wei'), lanes }
}

export function estimateWinRate(input: ForecastInput, seeds = FORECAST_SEEDS) {
  let wins = 0
  for (const seed of seeds) {
    const battle = new ThreeLaneBattle(seed, input.formation, input.stamina, input.setup)
    while (!battle.decision) {
      const { tick } = battle
      if (!input.setup.objective && (tick === 240 || tick === 840)) {
        const target = battle.squads.filter((s) => s.side === 'wei' && s.state === 'frontline')
          .reduce<Squad | undefined>((best, s) => !best || s.troops > best.troops ? s : best, undefined)
        if (target) battle.cast('fire', target)
      }
      const seat = [360, 780, 1230].indexOf(tick)
      if (!input.setup.objective && seat >= 0) {
        const contested = LANES.filter((lane) => battle.squads.some((s) => s.side === 'wei' && s.lane === lane && s.state === 'frontline'))
        const lane = contested.reduce<Lane | undefined>((weakest, v) =>
          !weakest || battle.laneAdvantage(v) < battle.laneAdvantage(weakest) ? v : weakest, undefined)
        if (lane) battle.deployReserve(seat, lane)
      }
      battle.step()
      battle.events.length = 0
    }
    if (battle.decision.winner === 'shu') wins++
  }
  return { wins, rounds: seeds.length }
}
