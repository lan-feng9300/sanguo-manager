import { useEffect, useState } from 'react'
import { FORECAST_RULE, OBJECTIVE_FORECAST_RULE, type ForecastInput } from '../core/battleForecast'
import { publicForecastInput } from '../core/opponentIntel'
import { SCOUT_FORECAST_RUNS, type estimateScoutRange } from '../core/scoutForecast'

type Range = ReturnType<typeof estimateScoutRange>
const results = new Map<string, Range>()

export function CampForecast({ input }: { input?: ForecastInput }) {
  const key = input && JSON.stringify(publicForecastInput(input))
  const [reply, setReply] = useState<{ key: string; range?: Range }>()
  useEffect(() => {
    if (!key || results.has(key)) return
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      worker = new Worker(new URL('../workers/battleForecast.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<Range>) => {
        if (results.size >= 32) results.clear()
        results.set(key, event.data)
        setReply({ key, range: event.data })
        worker?.terminate()
      }
      worker.onerror = () => { setReply({ key }); worker?.terminate() }
      worker.postMessage(JSON.parse(key))
    }, 120)
    return () => { clearTimeout(timer); worker?.terminate() }
  }, [key])

  const range = key ? results.get(key) ?? (reply?.key === key ? reply?.range : undefined) : undefined
  const inconclusive = range && range.max - range.min >= 67
  const label = range ? inconclusive ? '对敌阵敏感' : range.max === 0 ? '假设样本未胜' : range.min === 100 ? '假设样本全胜'
    : range.min === range.max ? `${range.min}%` : `${range.min}%–${range.max}%`
    : !input ? '待编齐出征阵容并备足军粮' : reply?.key === key ? '暂不可用' : '推演中…'
  const starters = new Set(input?.formation.starters), reserves = new Set(input?.formation.reserves)
  const own = input?.setup.officers.filter(({ side }) => side === 'shu') ?? []
  const troops = (ids: Set<string>) => own.reduce((total, officer) => ids.has(officer.id) ? total + officer.maxTroops : total, 0).toLocaleString('zh-CN')
  const ready = own.filter(({ id }) => reserves.has(id) && (input?.stamina[id] ?? 100) >= 100).length

  return <details className="opponent-method opponent-forecast">
    <summary>基准胜算 · 假设敌阵 <strong aria-live="polite">{label}</strong></summary>
    {input && <p>我方首发 {troops(starters)} 人 · 后营 {troops(reserves)} 人 · {ready} 队待命。</p>}
    <p>依据守军名册与各兵种兵力，假设三套分路及到场方案。我方使用当前阵型与体能。区间为各方案胜率的最低至最高值，共 {SCOUT_FORECAST_RUNS} 局。</p>
    {range && <p>{range.scenarios.map(({ front, wins, rounds }, i) =>
      (input?.setup.objective ? ['常规推进', '偏守备', '骑兵强攻'][i] : '假设 ' + (i + 1)) + ' · ' + front + ' 队先发 · ' + wins + '/' + rounds + ' 胜',
    ).join('　')}</p>}
    {inconclusive && <p>三套假设的胜局比例相差较大（{range.min}%–{range.max}%）。临阵应先确认兵力集中在哪一路。</p>}
    <p>{input?.setup.objective ? OBJECTIVE_FORECAST_RULE : FORECAST_RULE}</p>
  </details>
}
