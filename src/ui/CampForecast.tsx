import { useEffect, useState } from 'react'
import { COMPARISONS, FORECAST_RULE, FORECAST_ROUNDS, matchup, type ForecastInput, type estimateWinRate } from '../core/battleForecast'
import { LANE_INFO } from '../core/threeLaneBattle'

type Rate = ReturnType<typeof estimateWinRate>
const results = new Map<string, Rate>()

export function CampForecast({ input }: { input?: ForecastInput }) {
  const key = input ? JSON.stringify({ setup: input.setup, formation: input.formation, stamina: input.stamina }) : ''
  // The serialized input keys the worker result so a superseded lineup cannot display its odds.
  const [reply, setReply] = useState<{ key: string; rate?: Rate }>()
  useEffect(() => {
    if (!key || results.has(key)) return
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      worker = new Worker(new URL('../workers/battleForecast.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<Rate>) => {
        if (results.size >= 32) results.clear()
        results.set(key, event.data)
        setReply({ key, rate: event.data })
        worker?.terminate()
      }
      worker.onerror = () => { setReply({ key }); worker?.terminate() }
      worker.postMessage(JSON.parse(key))
    }, 120)
    return () => { clearTimeout(timer); worker?.terminate() }
  }, [key])

  if (!input) return <section className="camp-forecast" aria-label="战前评估"><h2>战前评估</h2><p>编齐可出征的首发、后营与军师，并备足军粮后重算。</p></section>
  const { shu, wei, lanes } = matchup(input)
  const rate = results.get(key) ?? (reply?.key === key ? reply.rate : undefined)
  const foe = input.setup.enemyName + '军'
  return <section className="camp-forecast" aria-label="战前评估">
    <header>
      <h2>战前评估</h2>
      <span>战力 <b data-power="shu">蜀 {shu.index}</b> <small>对</small> <b data-power="wei">{input.setup.enemyName} {wei.index}</b></span>
      <strong data-forecast-wins={rate?.wins} data-forecast-rounds={rate?.rounds}>
        基准胜率 {rate ? Math.round(100 * rate.wins / rate.rounds) + '% · ' + rate.wins + '/' + rate.rounds + ' 胜' : reply?.key === key ? '暂不可用' : '推演中…'}
      </strong>
      <details className="camp-method">
        <summary>估计口径</summary>
        <div>
          <p>{FORECAST_RULE}</p>
          <p>{rate ? rate.wins + ' 胜 / ' + rate.rounds + ' 局。' : ''}同一组 {FORECAST_ROUNDS} 个种子按实战裁决定胜负。换阵可直接对照，单局取决于临场操作。</p>
          <p>能力指数采用兵数、个人能力、兵种、地形、体能与开局意图。总战力由五项按 24／22／24／14／16 加权。预备队按可出营状态折为 42% 或 28%。</p>
        </div>
      </details>
    </header>
    <div className="camp-muster"><span data-side="shu"><i aria-hidden="true" />蜀军 首发 {shu.field.toLocaleString()} · 后营 {shu.rear.toLocaleString()}／{shu.ready} 队待命</span>
      <span data-side="wei"><i aria-hidden="true" />{foe} 首发 {wei.field.toLocaleString()} · 后营 {wei.rear.toLocaleString()}</span></div>
    <dl className="camp-comparisons">
      {Object.entries(COMPARISONS).map(([key, label]) => {
        const dim = key as keyof typeof COMPARISONS
        const left = Math.round(shu.power[dim]), right = Math.round(wei.power[dim])
        const scale = Math.max(1, left, right)
        return <div key={key}><dt>{label}</dt>
          <dd data-comparison={key} aria-label={'蜀军 ' + left + '，' + foe + ' ' + right}>
            <div className="camp-comparison-bars" aria-hidden="true">
              <span data-side="shu"><i style={{ width: left / scale * 100 + '%' }} /></span>
              <span data-side="wei"><i style={{ width: right / scale * 100 + '%' }} /></span>
            </div>
            <div className="camp-comparison-values" aria-hidden="true"><b data-side="shu">{left}</b><b data-side="wei">{right}</b></div>
          </dd>
        </div>
      })}
    </dl>
    <ul className="camp-matchups">{lanes.map(({ lane, advantage, reason }) => <li key={lane} data-matchup={lane} data-advantage={advantage}>
      <strong>{LANE_INFO[lane].label} <b><i aria-hidden="true" />{advantage}</b></strong><span>{reason}</span>
    </li>)}</ul>
  </section>
}
