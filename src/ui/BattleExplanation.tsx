import { battleClock, type BattleDecision, type PursuitCapture } from '../core/battleDecision'
import './battleExplanation.css'

export function BattleExplanation({ decision, captures = [] }: { decision: BattleDecision; captures?: PursuitCapture[] }) {
  return <div className="battle-explanation" aria-label="胜败复盘">
    <p className="battle-cause">{decision.summary}</p>
    {decision.reason === 'time' && <div className="battle-points" aria-label="裁决分明细">
      {(['shu', 'wei'] as const).map((side) => {
        const force = decision.forces[side]
        return <span key={side}>{side === 'shu' ? '蜀' : decision.enemyName}军 · 在阵 {force.fieldScore.toFixed(2)} ＋ 后营 {force.rearScore.toFixed(2)}</span>
      })}
      <small>在阵按士气折算，离阵余兵计 24%，被俘计零。{decision.readyReserves.length > 0 && '当时' + decision.readyReserves.join('、') + '在后营待命。'}</small>
    </div>}
    {!!decision.turns.length && <ol className="battle-turns" aria-label="战局转折">
      {decision.turns.map((turn, i) => <li key={i}><time>{battleClock(turn.time)}</time>{turn.text}</li>)}
    </ol>}
    {decision.reason === 'pursuit' && <p className="battle-spoils">
      {decision.winner === 'shu' ? '追击战果' : decision.enemyName + '军追击'} · {captures.length ? (['fire', 'cavalry'] as const).map((method) => {
        const names = captures.filter((c) => c.method === method).map((c) => c.name)
        return names.length ? (method === 'fire' ? '火墙封门' : '轻骑截击') + '生擒' + names.join('、') : ''
      }).filter(Boolean).join('，') : decision.winner === 'shu' ? '未擒获敌将' : '追击阶段未生擒我军将领'}
    </p>}
  </div>
}
