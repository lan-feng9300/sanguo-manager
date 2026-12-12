import type { Lane, Side } from './threeLaneBattle'

export type ForceBalance = {
  troops: number
  fieldCount: number
  fieldScore: number
  rearScore: number
  capturedTroops: number
  score: number
}

export type BattleTurn = {
  time: number
  kind: 'flank' | 'rally' | 'withdraw' | 'rout' | 'captured' | 'relief-expired' | 'gate'
  side: Side
  lane: Lane
  unitId?: string
  targetId?: string
  text: string
}

export type GateStatus = {
  lane: Lane
  side: Side
  distance: number
  lead: string
  leadId?: string
  blocker?: string
  advancing: boolean
}

export type CommandRecord = {
  source: '手令' | '失守接应' | '条件军令'
  time: number
  lane: Lane
  text: string
  executed?: { time: number; text: string }
  next?: { time: number; text: string }
}

export type BattleDecision = {
  commands?: CommandRecord[]
  advice?: string
  otherLane?: Lane

  reason: 'pursuit' | 'time'
  winner: Side
  time: number
  enemyName: string
  forces: Record<Side, ForceBalance>
  readyReserves: string[]
  summary: string
  turns: BattleTurn[]
  objective?: {
    kind: 'flag' | 'time' | 'disabled'
    lane?: Lane
    defenderTie: boolean
    lanes: { lane: Lane; progress: number; holders: string[] }[]
    gates?: GateStatus[]
  }
}

export type PursuitCapture = { id: string; name: string; method: 'fire' | 'cavalry' }

export function battleClock(time: number) {
  const seconds = Math.floor(time)
  return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':')
}

// Display close calls with enough precision to show which unrounded score won.
export function scoreLabels(shu: number, wei: number) {
  let digits = 2
  while (shu !== wei && digits < 15 && shu.toFixed(digits) === wei.toFixed(digits)) digits++
  if (shu !== wei && shu.toFixed(digits) === wei.toFixed(digits)) return { shu: String(shu), wei: String(wei) }
  return { shu: shu.toFixed(digits), wei: wei.toFixed(digits) }
}

export function timeDecision(forces: BattleDecision['forces'], enemyName: string, friendlyName = '蜀') {
  const { shu, wei } = forces
  const { shu: left, wei: right } = scoreLabels(shu.score, wei.score)
  const bothOff = !shu.fieldCount && !wei.fieldCount
  const opening = bothOff ? '时限已至，双方均已离阵' : '两军战至时限'
  if (!!shu.fieldCount !== !!wei.fieldCount) {
    const winner = shu.fieldCount ? 'shu' : 'wei'
    return { winner, summary: '时限已至，仅' + (shu.fieldCount ? friendlyName : enemyName) + '军仍有部队在阵。' } as const
  }
  if (shu.score === wei.score) {
    return { winner: 'wei', summary: opening + '，双方同为 ' + left + ' 分，守方' + enemyName + '军守住城池。' } as const
  }
  const winner = shu.score > wei.score ? 'shu' : 'wei'
  const leader = forces[winner], other = winner === 'shu' ? wei : shu
  const advantage = leader.fieldScore - other.fieldScore >= leader.rearScore - other.rearScore ? '在阵得分' : '后营得分'
  const score = winner === 'shu' ? left + ' 比 ' + right : right + ' 比 ' + left
  return { winner, summary: opening + '，' + (winner === 'shu' ? friendlyName : enemyName) + '军' + advantage + '占优，以 ' + score + ' 分得胜。' } as const
}

export function decisiveTurns(history: BattleTurn[], winner: Side, pursuit: boolean) {
  const latest = [...history].reverse()
  const exit = (e: BattleTurn) => e.kind === 'rout' || e.kind === 'captured' || e.kind === 'withdraw'
  if (!pursuit) {
    const prisoner = latest.find((e) => e.kind === 'captured' && e.side !== winner)
    const other = latest.find((e) => e !== prisoner && e.side !== winner && exit(e))
      ?? latest.find((e) => e !== prisoner && (exit(e) || e.kind === 'flank'))
    return [prisoner, other].filter((e): e is BattleTurn => !!e).sort((a, b) => a.time - b.time)
  }
  const last = latest.find((e) => e.side !== winner && exit(e))
  if (!last) return []
  const leadUp = latest.filter((e) => e !== last && e.time <= last.time && last.time - e.time <= 12)
  const preceding = leadUp.find((e) => e.kind === 'flank' && e.targetId === last.unitId)
    ?? leadUp.find((e) => e.side === winner && e.lane === last.lane && (e.kind === 'flank' || e.kind === 'rally'))
    ?? leadUp.find((e) => e.side !== winner && exit(e))
  return preceding ? [preceding, last] : [last]
}
