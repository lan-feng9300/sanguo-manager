import { isCavalry, type Arm } from '../core/threeLaneBattle'

// Width runs across the lane. Extra ranks grow behind the original contact
// line, so a large army does not appear to engage or reach the gate early.
function ranks(filesPerRank: number[], depth: number, width: number, front: number) {
  const rows = filesPerRank.length
  const spacing = width / Math.max(1, Math.max(...filesPerRank) - 1)
  let index = 0
  return filesPerRank.flatMap((files, rank) =>
    Array.from({ length: files }, (_, file) => {
      const z = (file - (files - 1) / 2) * spacing
      const behind = rank / Math.max(1, rows - 1)
      // Trim the flanks and rear first, leaving irregular gaps. Keeping a
      // prefix of this fixed order preserves each survivor's position and gait.
      const priority = Math.abs(z) / width + behind * 0.3 + (index * 0.618034 % 1) * 0.15
      return { x: Math.min(front, depth / 2) - behind * depth, z, rank, index: index++, priority }
    }),
  ).sort((a, b) => a.priority - b.priority)
}

type Block = [columns: number, rows: number, depth: number, width: number]
type Wedge = [rows: number, depth: number, width: number]

function layout(upTo: number, foot: Block, pikes: Block, bows: Block, [rows, depth, width]: Wedge) {
  const block = ([columns, rows, depth, width]: Block, front: number) =>
    ranks(Array(rows).fill(columns), depth, width, front)
  return {
    upTo, foot: block(foot, 1.14), pikes: block(pikes, 1.2), bows: block(bows, .72),
    horse: ranks(Array.from({ length: rows }, (_, row) => row + 1), depth, width, 1.42),
  }
}

// Precompute once. The regular formation keeps the original opening standoff.
//       Troops   Infantry/shields    Spears              Archers              Cavalry
const layouts = [
  layout(120,      [2, 2, .7, .55],     [2, 2, .8, .6],      [2, 2, .7, .64],     [2, .72, .68]),
  layout(370,      [3, 3, 1.3, 1.2],    [3, 3, 1.4, 1.3],    [4, 2, .9, 1.9],     [3, 1.42, 1.36]),
  layout(740,      [5, 3, 1.6, 2.08],   [4, 3, 1.6, 1.83],   [5, 2, 1.1, 2.56],   [4, 2.13, 2.04]),
  layout(899,      [6, 4, 2.28, 2.6],   [5, 4, 2.4, 2.44],   [6, 3, 1.44, 3.2],   [5, 2.84, 2.72]),
  layout(1149,     [7, 4, 2.55, 3],     [6, 4, 2.65, 2.95],  [7, 3, 1.8, 3.45],   [6, 3.1, 3.15]),
  layout(1499,     [7, 5, 2.88, 3.25],  [6, 5, 2.9, 3.2],    [7, 4, 2, 3.6],      [7, 3.3, 3.4]),
  layout(2299,     [8, 6, 3.22, 3.5],   [7, 6, 3.25, 3.45],  [8, 5, 2.55, 3.8],   [8, 3.55, 3.6]),
  layout(3999,     [8, 7, 3.5, 3.7],    [8, 6, 3.55, 3.7],   [8, 6, 2.8, 3.95],   [8, 3.7, 3.85]),
  layout(7499,     [9, 7, 3.75, 3.95],  [8, 7, 3.8, 3.95],   [9, 6, 3.15, 4.1],   [9, 3.95, 4.05]),
  layout(12499,    [10, 7, 4.05, 4.2],  [9, 7, 4.1, 4.2],    [10, 6, 3.5, 4.25],  [10, 4.2, 4.25]),
  layout(Infinity, [11, 8, 4.4, 4.4],   [10, 8, 4.4, 4.4],   [11, 7, 3.85, 4.4],  [11, 4.45, 4.4]),
]
const allRanks = layouts.flatMap(({ foot, pikes, bows, horse }) => [foot, pikes, bows, horse])
export const MAX_RANK_SIZE = Math.max(...allRanks.map(slots => slots.length))
export const MAX_FRONT_SIZE = Math.max(...allRanks.map(slots => slots.filter(slot => !slot.rank).length))
export const SOLDIER_SCALE = 1

export function formationRanks(arm: Arm, full = 800) {
  const layout = layouts.find(row => full <= row.upTo) ?? layouts.at(-1)!
  return isCavalry(arm) ? layout.horse : arm === 'archer' ? layout.bows : arm === 'spear' ? layout.pikes : layout.foot
}

export function visibleRankSize(arm: Arm, troops: number, full: number, slots = formationRanks(arm, full)) {
  if (!(full > 0 && troops > 0)) return 0
  return Math.ceil(Math.min(full, slots.length) * Math.min(1, troops / full))
}
