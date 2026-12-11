import { estimateWinRate, FORECAST_SEEDS } from './battleForecast'
import { Random } from './model'
import type { PublicForecast } from './opponentIntel'
import { LANES, type Arm, type Officer, type Role } from './threeLaneBattle'

const roles: Record<Arm, Role> = { shield: 'tank', spear: 'support', infantry: 'fighter', archer: 'adc', lightCavalry: 'assassin', spearCavalry: 'assassin' }
const fronts = [5, 4, 3]
const seeds = FORECAST_SEEDS.slice(0, 12)
export const SCOUT_FORECAST_RUNS = fronts.length * seeds.length

function shuffled<T>(values: readonly T[], random: Random) {
  const arranged = [...values]
  for (let i = arranged.length - 1; i > 0; i--) {
    const j = random.int(i + 1)
    const value = arranged[i]
    arranged[i] = arranged[j]
    arranged[j] = value
  }
  return arranged
}

export function estimateScoutRange({ friendly, garrison }: PublicForecast) {
  const rates = fronts.map((front, scenario) => {
    const random = new Random(1759 + scenario * 839)
    const lines = shuffled(LANES, random)
    const opponents: Officer[] = shuffled(garrison, random).map(({ name, stars, abilities, arm, maxTroops }, seat) => ({
      id: 'scout-opponent-' + seat, name, stars, abilities, arm, maxTroops, side: 'wei', role: roles[arm],
      lane: lines[seat % lines.length], x: arm === 'archer' ? 17.4 : 13.8, offset: seat < 3 ? -0.6 : 1.2,
      reinforcementAt: seat < front ? undefined : 14 + (seat - front) * 5,
    }))
    const { wins, rounds } = estimateWinRate({ ...friendly, setup: { ...friendly.setup, officers: [...friendly.setup.officers, ...opponents] } }, seeds)
    return Math.round(wins / rounds * 100)
  })
  return { min: Math.min(...rates), max: Math.max(...rates) }
}
