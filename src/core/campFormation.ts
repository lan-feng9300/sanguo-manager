import { DEFAULT_FORMATION, type Formation, type Lane, type TacticalIntent } from './threeLaneBattle'

export type CampFormation = {
  starters: (string | null)[]
  lanes: Lane[]
  reserves: (string | null)[]
  advisor: string | null
  tacticalIntents: Record<string, TacticalIntent>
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
  return next
}

export function completeCamp(draft: CampFormation, rehearsal = false): Formation | undefined {
  const { starters, reserves, advisor, tacticalIntents, lanes } = draft
  if (starters.length !== 5 || reserves.length !== 3 || !advisor ||
      starters.some((id) => !id) || reserves.some((id) => !id) ||
      new Set([...starters, ...reserves, advisor]).size !== 9) return
  const base = { starters: starters as string[], reserves: reserves as string[], advisor }
  return rehearsal ? base : { ...base, lanes, tacticalIntents }
}
