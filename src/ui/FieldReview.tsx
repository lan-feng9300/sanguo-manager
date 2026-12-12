import { useState } from 'react'
import { battleClock } from '../core/battleDecision'
import { fieldNumbers, type BattleStatRow, type BattleStats, type FieldNumbers } from '../core/battleStats'
import { LANES, LANE_INFO, type Lane, type Side } from '../core/threeLaneBattle'

function total(rows: BattleStatRow[], lane?: Lane) {
  const sum = fieldNumbers()
  for (const row of rows) {
    const numbers = lane ? row.lanes[lane] : row.numbers
    if (numbers) for (const key of Object.keys(sum) as (keyof FieldNumbers)[]) sum[key] = (sum[key] ?? 0) + (numbers[key] ?? 0)
  }
  return sum
}

const number = (value: number) => Math.round(value).toLocaleString()
function Numbers({ n }: { n: FieldNumbers }) {
  return <>
    <td>{number(n.damage)}／{number(n.taken)}</td>
    <td>{n.effective}／{n.rounds}</td>
    <td>{number(n.ranged)}</td>
    <td>{n.protected}</td>
    <td>{n.disrupted}</td>
    <td>{n.flank}／{number(n.flankMorale)}</td>
    <td>{n.counters}</td>
    <td>{n.fatigue.toFixed(1)}</td>
  </>
}
function Header({ name }: { name: string }) {
  return <thead><tr><th scope="col">{name}</th><th scope="col">杀伤／承伤</th><th scope="col">有效／齐射</th><th scope="col">弓伤</th>
    <th scope="col">护弓</th><th scope="col">受扰</th><th scope="col">侧击／士气</th><th scope="col">克制</th><th scope="col">疲劳秒</th></tr></thead>
}

export function FieldReview({ stats, enemyName }: { stats: BattleStats; enemyName: string }) {
  const [side, setSide] = useState<Side>('shu')
  const [lane, setLane] = useState<Lane | ''>('')
  const names = { shu: '我军', wei: enemyName + '军' }
  const active = stats.units.filter((s) => s.deployed)
  const fielded = (team: Side) => active.filter((s) => s.side === team)
  const selected = fielded(side).filter((s) => !lane || s.lanes[lane])
  const covers = stats.covers.filter((cover) => !lane || cover.lane === lane)
  const officers = new Map(active.map((s) => [s.id, s.name]))
  const shownFacts = stats.facts.filter((fact) => !lane || fact.lane === lane)
  return <section className="field-review" aria-label="双方技术统计">
    <header><h2>技术统计</h2><span>火墙杀伤 {number(stats.strategy)}
      {stats.fog && ' · 迷雾使 ' + stats.fog.missedShots + ' 次射击失准、削弱 ' + stats.fog.weakenedCharges + ' 次冲阵'}</span></header>
    <div className="field-table"><table aria-label="双方统计总计">
      <Header name="军队" />
      <tbody>{(['shu', 'wei'] as const).map((team) => <tr key={team} data-team-stats={team}><th scope="row">{names[team]}</th><Numbers n={total(fielded(team))} /></tr>)}</tbody>
    </table></div>
    <p>齐射至少一箭造成杀伤才计有效。护弓计前排处在弓手与威胁之间、且正在接战时命中的齐射轮数。侧击列同时记录实际削减的士气。</p>
    {active.some(({ numbers }) => numbers.shieldSaved) && <p aria-label="铁壁减伤">铁壁抵消兵损 · {active.filter(({ numbers }) => numbers.shieldSaved)
      .map(({ name, numbers, ironWallLevel }) => name + (ironWallLevel ? ' ' + ironWallLevel + ' 级' : '') +
        ' · ' + number(numbers.shieldSaved ?? 0) + ' 人').join('、')}</p>}
    {!!stats.rearOrders?.length && <details className="field-breakdown"><summary>后援调度记录</summary>
      <ol className="field-facts">{stats.rearOrders.map((e, i) => <li key={i}><time>{battleClock(e.time)}</time>
        <span>{officers.get(e.unitId)} · {LANE_INFO[e.lane].label} · {e.action === 'assign' ? (e.reason === 'automatic' ? '自动转援' : '受命支援') : e.action === 'arrive' ? '抵达接应' : e.action === 'effect' ? '首次有效支援' : '结束支援'}
          {officers.get(e.allyId)}{e.action === 'effect' && '，击中' + officers.get(e.targetId!) + '，杀伤 ' + number(e.damage ?? 0)}{e.reason === 'battle-end' ? '（裁决）' : ''}</span></li>)}</ol></details>}
    <div className="field-cover" aria-label="护弓搭档">
      <strong>护弓搭档</strong>
      {covers.length ? <ul>{covers.map((cover) => <li key={cover.guard + '/' + cover.archer + '/' + cover.lane}
        data-cover-guard={cover.guard} data-cover-archer={cover.archer} data-cover-lane={cover.lane} data-cover-rounds={cover.rounds}>
        <time>{battleClock(cover.firstAt)}</time> {LANE_INFO[cover.lane].label} · {officers.get(cover.guard)}护{officers.get(cover.archer)}
        {cover.seconds !== undefined && ' · 掩护 ' + cover.seconds.toFixed(1) + ' 秒'} · {cover.rounds} 轮有效齐射 · 弓伤 {number(cover.damage)}
      </li>)}</ul> : <span>所选范围内无有效护弓齐射</span>}
    </div>
    <details className="field-breakdown">
      <summary>逐将与分路数据</summary>
      <div className="field-filters">
        <label>军队 <select aria-label="复盘军队" value={side} onChange={(event) => setSide(event.target.value as Side)}>
          <option value="shu">{names.shu}</option><option value="wei">{names.wei}</option></select></label>
        <label>战线 <select aria-label="复盘战线" value={lane} onChange={(event) => setLane(event.target.value as Lane | '')}>
          <option value="">全场</option>{LANES.map((item) => <option key={item} value={item}>{LANE_INFO[item].label}</option>)}</select></label>
      </div>
      <div className="field-table"><table aria-label="逐将技术统计">
        <Header name="将领" />
        <tbody>{selected.map((s) => <tr key={s.id} data-stat-officer={s.id}><th scope="row">{s.name}</th><Numbers n={lane ? s.lanes[lane]! : s.numbers} /></tr>)}</tbody>
      </table></div>
    </details>
    {!!shownFacts.length && <details className="field-breakdown">
      <summary>关键行动时间线</summary>
      <ol className="field-facts">{shownFacts.map((fact, i) => <li key={i} data-fact={fact.kind}>
        <time>{battleClock(fact.time)}</time><span>{fact.text}</span>
      </li>)}</ol>
    </details>}
  </section>
}
