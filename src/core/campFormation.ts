import { DEFAULT_FORMATION, LANES, type ConditionalOrders, type Formation, type Lane, type TacticalIntent } from './threeLaneBattle'

export type CampFormation = {
  deployment?: Formation['deployment']
  conditions?: ConditionalOrders
  shape?: 'three-two'
  rearTargets?: [Lane, Lane]
  starters: (string | null)[]
  lanes: Lane[]
  reserves: (string | null)[]
  advisor: string | null
  tacticalIntents: Record<string, TacticalIntent>
  relief?: { seat: number; lane: Lane }
}

export type CampSlot = { kind: 'starters' | 'reserves'; index: number } | { kind: 'advisor' }

const aliases: Record<string, string> = { 'zhao-yun': 'zhao', 'zhang-fei': 'fei' }
const battleIds: Record<string, string> = { zhao: 'zhao-yun', fei: 'zhang-fei' }
export const campaignOfficerId = (id: string) => aliases[id] ?? id
export const battleOfficerId = (id: string) => battleIds[id] ?? id

export function initialCamp(rehearsal = false): CampFormation {
  return {
    starters: rehearsal ? ['dian-wei', 'zhang-fei', 'guan-yu', 'huang-zhong', 'chen-dao'] : ['zhang-fei', 'wei-yan', 'guan-yu', 'dian-wei', 'huang-zhong'],
    lanes: rehearsal ? ['top', 'mid', 'bot', 'mid', 'bot'] : ['top', 'top', 'mid', 'mid', 'bot'],
    reserves: [...DEFAULT_FORMATION.reserves],
    advisor: 'liang',
    tacticalIntents: {},
  }
}

export function campAssignments(draft: CampFormation) {
  const assigned = new Map<string, CampSlot>()
  for (const kind of ['starters', 'reserves'] as const) {
    draft[kind].forEach((id, index) => { if (id) assigned.set(id, { kind, index }) })
  }
  if (draft.advisor) assigned.set(draft.advisor, { kind: 'advisor' })
  return assigned
}

export function campConditions(draft: CampFormation) {
  const { replace, press, defend } = draft.conditions ?? {}
  const valid: ConditionalOrders = {}
  if (replace && draft.starters.includes(replace.target) && draft.reserves.includes(replace.reserve) &&
      replace.target && replace.reserve) valid.replace = { ...replace }
  if (press && LANES.includes(press)) valid.press = press
  if (defend && LANES.includes(defend)) valid.defend = defend
  return valid
}

export function reassignCamp(draft: CampFormation, id: string, target?: CampSlot): CampFormation {
  const next: CampFormation = { ...draft, starters: [...draft.starters], reserves: [...draft.reserves] }
  const from = campAssignments(draft).get(id)
  const occupant = target ? target.kind === 'advisor' ? draft.advisor : draft[target.kind][target.index] : null
  function place(slot: CampSlot, unit: string | null) {
    if (slot.kind === 'advisor') next.advisor = unit
    else next[slot.kind][slot.index] = unit
  }
  if (from) place(from, occupant ?? null)
  if (target) place(target, id)
  next.tacticalIntents = Object.fromEntries(Object.entries(draft.tacticalIntents).filter(([unit]) => next.starters.includes(unit)))
  if (next.conditions) next.conditions = campConditions(next)
  return next
}

export function completeCamp(draft: CampFormation, rehearsal = false): Formation | undefined {
  const { starters, reserves, advisor, tacticalIntents, lanes, relief } = draft
  const occupied = reserves.flatMap((id) => id ? [id] : [])
  if (starters.length !== 5 || reserves.length !== 3 || !advisor ||
      starters.some((id) => !id) || new Set([...starters, ...occupied, advisor]).size !== 6 + occupied.length) return
  const conditions = campConditions(draft)
  const base = { starters: starters as string[], reserves: occupied, advisor,
    ...(!rehearsal && draft.deployment && { deployment: draft.deployment }),
    ...(Object.keys(conditions).length > 0 && { conditions }) }
  const reliefId = relief && reserves[relief.seat]
  if (draft.shape === 'three-two') {
    const targets = draft.rearTargets ?? ['top', 'bot']
    return { ...base, lanes: ['top', 'mid', 'bot', ...targets], rearTargets: targets,
      tacticalIntents, relief: relief && reliefId ? { lane: relief.lane, seat: occupied.indexOf(reliefId) } : undefined }
  }
  return rehearsal ? base : { ...base, lanes, tacticalIntents,
    relief: relief && reliefId ? { lane: relief.lane, seat: occupied.indexOf(reliefId) } : undefined }
}
