import type { ThreeLaneBattle } from '../core/threeLaneBattle'
import { Battle3DShowcase } from './Battle3DShowcase'

export function War({ battle, opening, finish, back, replay }: {
  battle: ThreeLaneBattle
  opening: boolean
  finish: () => void
  back: () => void
  replay?: () => void
}) {
  return <Battle3DShowcase initialBattle={battle} autoOpening={opening} onComplete={finish} onExit={back} onReplay={replay} />
}
