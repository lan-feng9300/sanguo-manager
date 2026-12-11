import { friendlyOpening, type ForecastInput } from '../core/battleForecast'
import { LANE_INFO } from '../core/threeLaneBattle'

function change(before: number, after: number) {
  const delta = Math.round((after - before) / before * 100)
  return delta ? (delta > 0 ? '+' : '−') + Math.abs(delta) + '%' : ''
}

export function CampTradeoff({ current, previous }: { current: ForecastInput; previous?: ForecastInput }) {
  const lanes = friendlyOpening(current)
  const baseline = previous && friendlyOpening(previous)
  return <section className="camp-tradeoff" aria-label="三路开局取舍" aria-live="polite">
    <h3>三路开局取舍</h3>
    {lanes.map(({ lane, names, defense, breach, exposed, empty, incoming }, i) => {
      const prior = baseline?.[i]
      const coverDelta = prior?.defense ? change(prior.defense, defense) : ''
      const breachDelta = prior?.breach ? change(prior.breach, breach) : ''
      const delta = [coverDelta && '承伤能力 ' + coverDelta, breachDelta && '破阵 ' + breachDelta].filter(Boolean).join(' · ')
      const risk = empty ? '开局无人守线，营门靠接应' : exposed.length
        ? exposed.join('、') + '无前排，遇骑兵贴阵易失守' : ''
      const moved = prior && prior.names.join('、') !== names.join('、')
      return <div key={lane} data-tradeoff-lane={lane}>
        <strong>{LANE_INFO[lane].label}</strong>{(moved || !risk || !exposed.length) &&
          <span>{moved ? (prior.names.join('、') || '空阵') + ' → ' : ''}{names.join('、') || '空阵'}</span>}
        {delta && <b data-tradeoff-delta>{delta}</b>}
        {risk && <small data-tradeoff-risk>{risk}</small>}
        {incoming.length > 0 && <small>接应 · {incoming.join('、')}</small>}
      </div>
    })}
    {baseline && <small>指数对比刚才的我方布置，按兵种、将领、体能、地形与开局军令估算。</small>}
  </section>
}
