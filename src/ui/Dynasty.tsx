import { useLayoutEffect, useRef, useState } from 'react'
import { playScaleTick } from '../audio/sfx'
import type { Campaign } from '../core/campaign'
import {
  firstWin, LORDS, SEASON_LENGTH, seasonAt, TERRITORIES, VISITS, type Dynasty, type Visit,
} from '../core/dynasty'
import { heroStars, type Hero } from '../core/model'
import { Icon } from './Art'
import type { Mode } from './campaignSaves'
import { TalentCard } from './TalentCard'
import { FinanceReport } from './Budget'
import './dynasty.css'

const kinds = Object.keys(VISITS) as Visit[]
export const visitCount = (d: Dynasty) => kinds.reduce((n, kind) => n + d.tickets[kind], 0)

export function DynastyActions({ g, visit, switchTo }: {
  g: Campaign; visit: () => void; switchTo: (mode: Mode) => void
}) {
  const d = g.dynasty!
  const book = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState(false)
  const review = current ? undefined : d.review
  const newSeason = d.review && (g.turn - 1) % SEASON_LENGTH === 0
  const record = review ?? d.season
  return <div className="dynasty-actions">
    <span title={LORDS[d.lord].title + ' · ' + LORDS[d.lord].effect}><Icon name="crown" size={16} />声望 <b>{d.fame}</b></span>
    <span><Icon name="grain" size={16} />军粮 <b>{g.grain.toLocaleString('zh-CN')}</b></span>
    <button type="button" className="gold" onClick={visit}>
      <Icon name="scroll" size={16} />{d.pending ? '待签入 · ' + d.pending.name : '寻访令 ×' + visitCount(d)}
    </button>
    <button type="button" className="sub" data-new-season={newSeason} onClick={() => book.current?.showModal()}>
      <Icon name="book" size={16} />赛季回顾{newSeason && ' · 青年令 +1'}
    </button>
    <button type="button" className="textbtn" onClick={() => switchTo('classic')}>原版战役</button>
    <button type="button" className="textbtn" onClick={() => switchTo('opening')}>重开新生涯</button>
    <dialog ref={book} className="dynasty-dialog season-review" aria-labelledby="season-title" onClose={() => setCurrent(false)}>
      <div className="chapter"><i />{d.lord}军 <span>·</span> 新野纪事</div>
      {d.review && <button type="button" className="textbtn season-switch" onClick={() => setCurrent(!current)}>
        {current ? '查看上季' : '查看本季'}
      </button>}
      <h2 id="season-title">第 {review?.season ?? seasonAt(g.turn)} 赛季{review ? '回顾' : '进行中'}</h2>
      <p>{d.lord} · {LORDS[d.lord].title}　{LORDS[d.lord].effect}</p>
      <div className="season-totals">
        <span>出战 <b>{record.battles}</b></span><span>获胜 <b>{record.wins}</b></span>
        <span>寻访签入 <b>{record.signings}</b></span><span>招降 <b>{record.recruits}</b></span>
      </div>
      {record.finance && <FinanceReport key={review?.season ?? 'current'} finance={record.finance} season={review ? 'previous' : 'current'} />}
      {review ? <>
        <dl>
          <dt>当季首功</dt><dd>{review.mvp}</dd>
          <dt>能力成长</dt><dd>{review.growth.join('、') || '暂无'}</dd>
          <dt>伤退与被俘</dt><dd>{review.casualties.join('、') || '无'}</dd>
          <dt>新登场人才</dt><dd>{review.debuts.join('、') || '暂无'}</dd>
        </dl>
        <p>新季已至，全员年长一岁。<b>青年令 +1</b></p>
      </> : <p>每 {SEASON_LENGTH} 旬为一个赛季。季末回顾首功、成长和伤退，新季全员年长一岁，获一枚青年令。</p>}
      <footer><button type="button" className="sub" onClick={() => book.current?.close()}>返回沙盘</button></footer>
    </dialog>
  </div>
}

function VisitOdds({ dry }: { dry: number }) {
  return <details className="visit-odds">
    <summary>概率与保底 <span>{dry === 9 ? '下次必得六星及以上' : '距六星及以上保底还差 ' + (10 - dry) + ' 次'}</span></summary>
    <table aria-label="寻访基础概率">
      <thead><tr><th>寻访令</th><th>五星</th><th>六星</th><th>七星</th></tr></thead>
      <tbody>{kinds.map(kind => {
        const { label, six, seven } = VISITS[kind]
        return <tr key={kind}><th scope="row">{label}令</th><td>{(10000 - six - seven) / 100}%</td>
          <td>{six / 100}%</td><td>{seven / 100}%</td></tr>
      })}</tbody>
    </table>
    <p>各令共用保底。连续九次五星后，下次至少六星，七星概率不变。寻得六星或七星后重新计数。开局选将和招降不计入。</p>
  </details>
}

function source(g: Campaign, kind: Visit) {
  if (kind === 'youth') return '开局与每季之初获赠 · 仅限 16～21 岁'
  const cities = g.cities.filter(city => TERRITORIES[city.id]?.tier === kind)
  const reward = firstWin(cities[0].id, g.dynasty!.lord)
  return '首克' + cities.map(c => c.name).join('、') + ' · 每城 ' + reward.count + ' 枚'
}

export function VisitHall({ g, changed, inspect, home }: {
  g: Campaign; changed: () => void; inspect: (id: string) => void; home: () => void
}) {
  const d = g.dynasty!
  const [signed, setSigned] = useState<Hero>()
  const [error, setError] = useState('')
  const result = d.pending ?? signed
  const reveal = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (result && reveal.current && reveal.current.getBoundingClientRect().bottom > window.innerHeight)
      reveal.current.scrollIntoView({ block: 'nearest' })
  }, [result])
  function seek(kind: Visit) {
    const hero = g.seek(kind)
    if (!hero) return
    changed()
    setSigned(undefined)
    setError('')
    const notes = heroStars(hero) === 7 ? [3, 4, 5, 7, 9] : [2, 4, 6]
    notes.forEach((note, index) => playScaleTick(note, index * 0.08))
  }
  function sign() {
    const hero = d.pending
    if (!hero) return
    if (!g.signVisit()) { setError('暂时无法签入，请查看武将营名册。'); return }
    changed()
    setSigned(hero)
    playScaleTick(5)
  }
  return <section className="visit-hall" aria-label="寻访人才">
    <div className="panel visit-list">
      <div className="panelhead"><h2><Icon name="scroll" />寻访令</h2><small>每次寻访消耗一枚</small></div>
      <ul>{kinds.map(kind => {
        const label = VISITS[kind].label + '令'
        const count = d.tickets[kind]
        return <li key={kind} data-visit={kind} data-count={count}>
          <span className="visit-seal" aria-hidden="true">{VISITS[kind].label}</span>
          <div><strong>{label} <b>×{count}</b></strong><small>{source(g, kind)}</small></div>
          <button type="button" className={count ? 'gold' : 'sub'} aria-label={'使用' + label + '寻访'}
            disabled={!count || !!d.pending} onClick={() => seek(kind)}>寻访</button>
        </li>
      })}</ul>
      <VisitOdds dry={d.dry} />
    </div>
    <aside className="panel visit-reveal" ref={reveal} aria-live="polite" aria-atomic="true">
      {result ? <div key={result.id} className="visit-result" data-recruit={result.id} data-recruit-signed={!!signed}>
        <TalentCard hero={result} g={g} tag={d.pending ? '待签' : '入营'} />
        {d.pending ? <>
          <small>{result.army && result.army.role !== 'strategist' && '所部 ' + result.army.troops + ' 人 · '}签入后可继续寻访</small>
          <button type="button" className="gold" onClick={sign}>签入武将营 <Icon name="arrow" /></button>
          {error && <span role="alert">{error}</span>}
        </> : <>
          <small>已签入武将营，可安排训练或出阵。</small>
          <button type="button" className="gold" onClick={() => inspect(result.id)}>查看武将 <Icon name="arrow" /></button>
        </>}
      </div> : <div className="visit-empty">
        <span aria-hidden="true">求賢</span>
        <h2>{visitCount(d) ? '持令访贤' : '暂无寻访令'}</h2>
        <p>{visitCount(d) ? '任选一枚寻访令，邀一位五星至七星武将来投。' : '首克城池可获寻访令，新赛季另赠青年令。'}</p>
        {!visitCount(d) && <button className="sub" onClick={home}>返回沙盘 <Icon name="map" /></button>}
      </div>}
    </aside>
  </section>
}
