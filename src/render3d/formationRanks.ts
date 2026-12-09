import { isCavalry, type Arm } from '../core/threeLaneBattle'

function ranks(filesPerRank: number[], rankSpacing: number, fileSpacing: number) {
  const slots = filesPerRank.flatMap((files, rank) =>
    Array.from({ length: files }, (_, file) => ({
      x: ((filesPerRank.length - 1) / 2 - rank) * rankSpacing,
      z: (file - (files - 1) / 2) * fileSpacing,
      rank,
    })),
  )
  // Losing a man leaves a hole in his own file. Survivors keep their positions and gait.
  return slots.map((slot, index) => ({ ...slot, index, priority: index * 7 % slots.length }))
    .sort((a, b) => a.priority - b.priority)
}

const foot = ranks([6, 6, 6, 6], 0.76, 0.52)
const pikes = ranks([5, 5, 5, 5], 0.8, 0.61)
const bows = ranks([6, 6, 6], 0.72, 0.64)
const wedge = ranks([1, 2, 3, 4, 5], 0.71, 0.68)
export const MAX_RANK_SIZE = foot.length
export const SOLDIER_SCALE = 0.78

export function formationRanks(arm: Arm) {
  return isCavalry(arm) ? wedge : arm === 'archer' ? bows : arm === 'spear' ? pikes : foot
}

export function visibleRankSize(arm: Arm, troops: number, full: number) {
  return full > 0 ? Math.ceil(formationRanks(arm).length * Math.max(0, Math.min(1, troops / full))) : 0
}
