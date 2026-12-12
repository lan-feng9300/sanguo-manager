import { battleClock, type BattleDecision, type CommandRecord, type PursuitCapture } from '../core/battleDecision'
import { LANE_INFO } from '../core/threeLaneBattle'
import './battleExplanation.css'

function OrderLine({ command }: { command: CommandRecord }) {
  const { source, lane, time, text, executed, next } = command
  return <p data-order-source={source}>
    <b>{source} · {time.toFixed(2)}秒</b> {LANE_INFO[lane].label}{text}
    {executed ? ' → ' + (executed.time > time ? executed.time.toFixed(2) + '秒 ' : '') + executed.text : ' · 裁决前未完成'}
    {next ? ' ｜ 同路随后 ' + next.time.toFixed(2) + '秒 ' + next.text : executed && ' ｜ 裁决前无后续同路记录'}
  </p>
}

function Commands({ decision, compact }: { decision: BattleDecision; compact: boolean }) {
  if (!decision.commands) return null
  const commands = decision.commands
  const manual = commands.filter(c => c.source === '手令')
  const recent = [...manual].reverse()
  const key = recent.find(c => c.lane === decision.objective?.lane) ??
    recent.find(c => c.lane === decision.otherLane) ?? recent[0]
  const plan = commands.filter(c => c.source !== '手令')
  const automatic = plan.find(c => c.lane === decision.objective?.lane) ??
    plan.find(c => c.lane === decision.otherLane) ?? plan.at(-1)
  return <div className="battle-orders" aria-label="指挥复盘">
    {key ? <OrderLine command={key} /> : <p>裁决前未下手令{decision.readyReserves.length > 0 && ' · 当时待命 ' + decision.readyReserves.join('、')}</p>}
    {automatic && <OrderLine command={automatic} />}
    {plan.length > 1 && <p>另已触发 · {plan.filter(c => c !== automatic)
      .map(c => c.time.toFixed(2) + '秒 ' + LANE_INFO[c.lane].label + c.text).join(' ｜ ')}</p>}
    {!compact && commands.length > Number(!!key) + Number(!!plan.length) && <details>
      <summary>全部军令与执行 · {commands.length} 条</summary>
      {commands.map((command, i) => <OrderLine key={i} command={command} />)}
    </details>}
  </div>
}

type BattleExplanationProps = { compact?: boolean; decision: BattleDecision; captures?: PursuitCapture[] }

export function BattleExplanation({ decision, captures, compact }: BattleExplanationProps) {
  return <div className="battle-explanation" aria-label="胜败复盘">
    <p className="battle-cause">{decision.objective && '决胜 · '}{decision.summary}</p>
    <BattleDetails decision={decision} captures={captures} compact={compact} />
    {decision.advice && <p className="battle-advice">下次布阵 · {decision.advice}</p>}
  </div>
}

export function BattleDetails({ decision, captures = [], compact = false }: BattleExplanationProps) {
  return <>
    {decision.objective && <div className="battle-points" aria-label="裁决时战线进度">
      {decision.objective.lanes.map(({ lane, progress, holders }) => <span key={lane} data-result-lane={lane}
        data-progress={progress} data-holders={holders.join(' ')}>{LANE_INFO[lane].label} · {!progress ? '0' :
          (progress > 0 ? '我方 ' : decision.enemyName + ' ') + (Math.abs(progress) < 1 ? '<1' : Math.abs(progress) < 100 && Math.abs(progress) >= 99.995 ? '<100' : Math.abs(progress).toFixed(2))} · {holders.length} 队维持</span>)}
    </div>}
    {decision.objective && (() => {
      const { gates, lane, kind } = decision.objective
      const rival = gates?.find(g => g.lane === decision.otherLane) ?? gates?.find(g => g.lane !== lane)
      const lead = kind === 'time' && gates?.find(g => g.lane === lane)
      return <div className="battle-gates" aria-label="裁决时到门情况">
        {lead && <p>{LANE_INFO[lead.lane].label}{lead.lead}{lead.distance ? '尚未到门' : '已到门'}，未夺旗，按时限裁决。</p>}
        {rival && <p>另一战线 · {LANE_INFO[rival.lane].label}{rival.lead}
          {rival.distance ? '尚未到门，距门 ' + (Math.ceil(rival.distance * 10) / 10).toFixed(1) : '已到门'}
          {rival.blocker && '，' + rival.blocker + '仍在前方接战'}{kind === 'flag' ? '，未先夺旗。' : '。'}</p>}
        {kind === 'flag' && <p>任一路推进到 100 且有队伍到达营门，先夺旗者胜。同一时刻夺旗，守方胜。</p>}
        {kind !== 'flag' && <p>只计过中线的在阵部队维持的进度，依次比最高路、次高路和总和，同分守方胜。</p>}
      </div>
    })()}
    {decision.reason === 'time' && !decision.objective && <div className="battle-points" aria-label="裁决分明细">
      {(['shu', 'wei'] as const).map((side) => {
        const force = decision.forces[side]
        return <span key={side}>{side === 'shu' ? '我' : decision.enemyName}军 · 在阵 {force.fieldScore.toFixed(2)} ＋ 后营 {force.rearScore.toFixed(2)}</span>
      })}
      <small>在阵按士气折算，离阵余兵计 24%，被俘计零。{decision.readyReserves.length > 0 && '当时' + decision.readyReserves.join('、') + '在后营待命。'}</small>
    </div>}
    {!!decision.turns.length && <ol className="battle-turns" aria-label="战局转折">
      {decision.turns.map((turn, i) => <li key={i}><time title={turn.time.toFixed(2) + ' 战斗秒'}>{battleClock(turn.time)}</time>{turn.text}</li>)}
    </ol>}
    <Commands decision={decision} compact={compact} />
    {decision.reason === 'pursuit' && <p className="battle-spoils">
      {decision.winner === 'shu' ? '追击战果' : decision.enemyName + '军追击'} · {captures.length ? (['fire', 'cavalry'] as const).map((method) => {
        const names = captures.filter((c) => c.method === method).map((c) => c.name)
        return names.length ? (method === 'fire' ? '火墙封门' : '轻骑截击') + '生擒' + names.join('、') : ''
      }).filter(Boolean).join('，') : decision.winner === 'shu' ? '未擒获敌将' : '追击阶段未生擒我军将领'}
    </p>}
  </>
}
