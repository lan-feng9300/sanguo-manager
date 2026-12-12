import { useRef } from 'react'
import type { Campaign } from '../core/campaign'
import { LORDS } from '../core/dynasty'
import { DYNASTY_PRICING, type Finance } from '../core/economy'
import { Icon } from './Art'
import './budget.css'

const fmt = (n: number) => n.toLocaleString('zh-CN')
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n))

export function reservationGaps(g: Campaign, terms: NonNullable<ReturnType<Campaign['reservationTerms']>>, silver: number) {
  const gaps: string[] = []
  if (g.holdings < terms.cities) gaps.push('差 ' + (terms.cities - g.holdings) + ' 城')
  if (g.dynasty!.fame < terms.required) gaps.push('差 ' + (terms.required - g.dynasty!.fame) + ' 声望')
  if (silver < terms.cost) gaps.push('差 ' + fmt(terms.cost - silver) + ' 银')
  return gaps.join('、')
}

export function ReservationWarning({ g, cost }: { g: Campaign; cost: number }) {
  const reserved = g.dynasty?.reservation
  if (!reserved || !cost || cost > g.silver) return null
  const after = g.silver - cost
  const terms = g.reservationTerms(after)
  if (!terms || after >= terms.cost) return null
  return <small className="reservation-warning" role="status">
    支付后，{reserved.name}的安家费还差 {fmt(terms.cost - after)} 银
  </small>
}

export function Treasury({ g, changed }: { g: Campaign; changed: () => void }) {
  const book = useRef<HTMLDialogElement>(null)
  const { lord, reservation } = g.dynasty!
  const { tax, upkeep } = g.budgetFor(0, 'xin')
  const charge = Math.min(g.silver, upkeep)
  const rest = g.silver - charge
  const terms = reservation && g.reservationTerms(g.silver)
  return <>
    <button className="treasury" type="button" aria-haspopup="dialog" title="查看本旬城池供给与营务"
      onClick={() => book.current?.showModal()}>
      <span><Icon name="coin" />库银 <b>{fmt(g.silver)}</b></span>
      <em>休整后 {fmt(rest)} ▾</em>
    </button>
    <dialog ref={book} className="dynasty-dialog treasury-book" aria-label="本旬城池供给">
      <h2>第 {g.turn} 旬 · 城池供给</h2>
      <p>{lord} · {LORDS[lord].title}　{LORDS[lord].effect}</p>
      <dl className="budget-lines">
        <dt>城池供给 · {g.holdings} 城</dt><dd>{fmt(tax)} 银</dd>
        <dt>营务缺口</dt><dd>{fmt(upkeep)} 银</dd>
        <dt>休整实付</dt><dd>{fmt(charge)} 银</dd>
        <dt>休整后库银</dt><dd>{fmt(g.silver)} → {fmt(rest)} 银</dd>
      </dl>
      <p>供给先抵每旬 {DYNASTY_PRICING.upkeep} 银营务，结余最多抵攻城兵费的 {DYNASTY_PRICING.aidPercent}%。未用的供给不入库，营务扣至零为止。</p>
      {reservation && terms && <p>已为{reservation.name}预留安家费 {fmt(terms.cost)} 银，仅作提醒。
        <ReservationWarning g={g} cost={charge} />
      </p>}
      <footer>
        {reservation && <button type="button" className="textbtn" onClick={() => {
          g.reserveOfficer(reservation.cityId)
          changed()
        }}>取消预留</button>}
        <button type="button" className="sub" onClick={() => book.current?.close()}>关闭</button>
      </footer>
    </dialog>
  </>
}

export function FinanceReport({ finance: f, season, tournament, onOpen }: {
  finance: Finance
  season?: 'current' | 'previous'
  tournament?: boolean
  onOpen?: () => void
}) {
  const net = f.closing - f.opening
  const items = [
    ['首克', f.conquest], ['演武奖金', f.prize], ['特训', -f.training], ['康复', -f.recovery],
    ['招降安家费', -f.recruiting], ['实付军费', -f.military], ['营务', -f.upkeep],
  ] as const
  return <details className="finance-report" onToggle={event => { if (event.currentTarget.open) onOpen?.() }}>
    <summary>
      {season ? <span>{f.partial ? '记账时' : '季初'} <b>{fmt(f.opening)}</b></span>
        : <span>{tournament ? '演武奖金' : f.conquest ? '首克' : '军费'} <b>{signed(tournament ? f.prize : f.conquest || -f.military)}</b></span>}
      <span>{!season && (tournament ? '该轮' : '本旬')}净变动 <b data-loss={net < 0}>{signed(net)}</b></span>
      <span>{season === 'previous' ? '季末' : '结余'} <b>{fmt(f.closing)} 银</b></span>
      <span>收支明细</span>
    </summary>
    <div className="finance-items">
      {!season && <span>出发前 <b>{fmt(f.opening)} 银</b></span>}
      {items.map(([label, value]) => (season || value !== 0) && <span key={label}>{label} <b>{signed(value)} 银</b></span>)}
      <span>城池抵兵费 <b>{fmt(f.aid)} 银</b></span>
      <span>补军费耗粮 <b>{fmt(f.extraGrain)} 石</b></span>
    </div>
    <small>抵扣与补粮不计入库银净变动。{f.partial && '本季从存档升级时开始记账。'}</small>
  </details>
}
