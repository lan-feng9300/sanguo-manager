import type { Officer } from './threeLaneBattle'

export type TroopAllocation = Record<string, number>
type Unit = Pick<Officer, 'id' | 'maxTroops'>
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export function distribute(total: number, weights: number[]) {
  const weightTotal = sum(weights)
  if (!weightTotal) return weights.map(() => 0)
  const exact = weights.map((weight) => total * weight / weightTotal)
  const allotted = exact.map(Math.floor)
  const remaining = total - sum(allotted)
  const ranked = exact.map((value, index) => ({ index, remainder: value - allotted[index] })).sort((a, b) => b.remainder - a.remainder)
  for (const { index } of ranked.slice(0, remaining)) allotted[index]++
  return allotted
}

// The same largest-remainder rule is used for both the editor and the final muster.
export function fieldShares(total: number, weights: number[]) {
  const shares = distribute(total, weights)
  if (total >= weights.length) {
    shares.forEach((count, i) => {
      if (count) return
      shares[shares.indexOf(Math.max(...shares))]--
      shares[i] = 1
    })
  }
  return shares
}

export function matchingAllocation(plan: TroopAllocation | undefined, ids: string[], total: number) {
  if (!plan || !ids.length || Object.keys(plan).length !== ids.length) return
  const weights = ids.map(id => plan[id])
  if (weights.every(n => Number.isSafeInteger(n) && n > 0) && sum(weights) === total) return weights
}

export function scaleAllocation(units: Unit[], total: number): TroopAllocation {
  const counts = fieldShares(total, units.map(unit => unit.maxTroops))
  return Object.fromEntries(units.map(({ id }, i) => [id, counts[i]]))
}

// Moving one slider always redistributes the difference among the other unlocked units.
// An arm's locked officers still count toward its displayed total.
export function allocationRange(units: Unit[], selected: Set<string>, locked: Set<string>) {
  const group = units.filter(u => selected.has(u.id))
  const moving = group.filter(u => !locked.has(u.id))
  const rest = units.filter(u => !selected.has(u.id) && !locked.has(u.id))
  const count = (rows: Unit[]) => sum(rows.map(u => u.maxTroops))
  const current = count(group)
  const fixed = current - count(moving)
  const adjustable = moving.length && rest.length
  const min = adjustable ? fixed + moving.length : current
  const max = adjustable ? current + count(rest) - rest.length : current
  return {
    current, min, max,
    assign(amount: number): TroopAllocation {
      if (!Number.isSafeInteger(amount) || amount < min || amount > max) throw new RangeError('超出可调兵力')
      return {
        ...Object.fromEntries(units.map(u => [u.id, u.maxTroops])),
        ...scaleAllocation(moving, amount - fixed),
        ...scaleAllocation(rest, count(rest) + current - amount),
      }
    },
  }
}

// Men reassigned between selected units are borrowed before using unassigned city troops.
// Charge the lenders only for their share of losses in the reinforced units.
export function transferredLosses(units: { owned: number; sent: number; lost: number }[]) {
  const spare = units.map(u => Math.max(0, u.owned - u.sent))
  const extra = units.map(u => Math.max(0, u.sent - u.owned))
  const borrowed = distribute(Math.min(sum(spare), sum(extra)), extra)
  let losses = 0
  units.forEach(({ owned, sent, lost }, i) => {
    if (borrowed[i]) losses += Math.round(lost * (owned + borrowed[i]) / sent) - Math.round(lost * owned / sent)
  })
  return distribute(losses, spare)
}
