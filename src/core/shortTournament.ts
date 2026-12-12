import { cities, type City } from './model'
import { REHEARSAL_OPPONENTS } from './rehearsalOpponents'

export const TOURNAMENT_ROUNDS = [
  { name: '首轮', opponent: 'xiang', after: 1, troops: 3700 },
  { name: '半决赛', opponent: 'wan', after: 3, troops: 4700 },
  { name: '决赛', opponent: 'jiang', after: 5, troops: 5350 },
] as const

export type Tournament = {
  enrolled: number
  results: ('win' | 'loss' | 'missed')[]
  finish?: 'champion' | 'runner-up' | 'semifinalist' | 'first-round' | 'missed'
  silverAwarded: number
}

export const TOURNAMENT_FINISH = {
  champion: '冠军', 'runner-up': '亚军', semifinalist: '四强', 'first-round': '首轮出局', missed: '缺席出局',
} as const

export function tournamentSchedule(enrolled: number, northLord = '曹操') {
  return TOURNAMENT_ROUNDS.map((round) => ({ ...round, turn: enrolled + round.after,
    city: tournamentCity('cup-' + round.opponent, northLord)! }))
}

export function tournamentCity(id: string, northLord = '曹操'): City | undefined {
  const round = TOURNAMENT_ROUNDS.find(({ opponent }) => id === 'cup-' + opponent)
  if (!round) return
  const city = cities().find(({ id }) => id === round.opponent)!
  const opponent = REHEARSAL_OPPONENTS.find(({ id }) => id === round.opponent)!
  return { ...city, id, name: city.name + '演武场', commander: round.opponent === 'wan' ? northLord : opponent.commander,
    owner: opponent.garrison?.owner ?? 'wei', soldiers: round.troops }
}
