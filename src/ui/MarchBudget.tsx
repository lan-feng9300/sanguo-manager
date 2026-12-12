import { useRef, type RefObject } from 'react'
import type { Campaign } from '../core/campaign'
import type { City } from '../core/model'
import { DYNASTY_PRICING as prices, type Budget } from '../core/economy'
import { Icon } from './Art'
import { reservationGaps } from './Budget'

const fmt = (n: number) => n.toLocaleString('zh-CN')
type Muster = ReturnType<Campaign['musterThreeLane']>
const [free, regular, upper] = prices.expedition.bands

export function grainShortage(g: Campaign, q: Budget) {
  return '军粮还差 ' + fmt(q.grain - g.grain) + ' 石'
}

// The camp and the editor use the same quote, but only the editor changes draft troop counts.
export function MarchBudget({ g, target, muster, quote: q, changed, adjust, scouting }: {
  g: Campaign; target: City; muster: Muster; quote: Budget; changed: () => void
  adjust?: (count: number) => void; scouting?: boolean
}) {
  const details = useRef<HTMLDialogElement>(null)
  const { lord, fame, reservation } = g.dynasty!
  const attack = target.owner !== 'shu' && !target.id.startsWith('cup-')
  const officers = attack ? g.defenderPlan(target, true) : []
  const terms = reservation && g.reservationTerms(q.cash)
  const elsewhere = reservation && reservation.cityId !== target.id
  const gaps = terms && reservationGaps(g, terms, q.cash)
  const canAdjust = attack && muster.adjustable
  const maxTroops = g.maxBudgetTroops(target.id, muster.capacity)
  const limit = maxTroops < muster.minimum ? 0 : maxTroops
  const short = terms && q.cash < terms.cost
  const reservedLimit = short ? g.maxBudgetTroops(target.id, muster.capacity, terms.cost) : limit
  const lower = short && reservedLimit >= muster.minimum && reservedLimit > 0 && reservedLimit < muster.committed
  const suggestion = lower ? reservedLimit : limit
  const reduce = canAdjust && suggestion > 0 && suggestion >= muster.minimum && suggestion < muster.committed
  const advice = lower ? '减至 ' + fmt(suggestion) + ' 人可预留' : '免补粮最多 ' + fmt(suggestion) + ' 人'
  return <div className="march-budget" aria-label="出征报价">
    {!adjust && <div className="march-quote" aria-live="polite">
      <span>{scouting && target.name + '试算 · '}<b>{fmt(muster.committed)}</b> 人 · {q.extraGrain > 0 && '共 '}<b>{fmt(q.grain)}</b> 粮</span>
      <span>军费 <b>{fmt(q.cost)} 银</b>{q.aid > 0 && '（已抵 ' + fmt(q.aid) + '）'}</span>
      <span>付后余 <b>{fmt(q.cash)} 银</b></span>
    </div>}
    {(officers.length > 0 || reservation) && <select aria-label="预留安家费" title="选择守将，预留立即存档，仅作提醒"
      value={reservation?.officerId ?? ''} onChange={event => {
        const id = event.target.value
        if (g.reserveOfficer(!id && reservation ? reservation.cityId : target.id, id || undefined)) changed()
      }}>
      <option value="">{reservation ? '取消预留' : '预留安家费'}</option>
      {reservation && !officers.some(o => o.id === reservation.officerId) &&
        <option disabled value={reservation.officerId}>已预留 · {reservation.name}</option>}
      {officers.map(o => <option key={o.id} value={o.id}>{o.name} · ★{o.stars}</option>)}
    </select>}
    <div className="march-advice" aria-live="polite">
      {q.extraGrain > 0 && <strong>实付 {fmt(q.paid)} 银 · 含补粮 {fmt(q.extraGrain)} 石</strong>}
      {!adjust && !q.affordable && <strong>{grainShortage(g, q)}</strong>}
      {reservation && terms && <span>
        {elsewhere ? '为' + reservation.name + '预留' : '若擒' + reservation.name + '，付'} {fmt(terms.cost)} 银
        {terms.eligible ? <b> 后余 {fmt(q.cash - terms.cost)} 银</b> :
          <strong> · {gaps}{canAdjust && short && g.silver < terms.cost && '，减兵也不足'}</strong>}
      </span>}
      {reduce && (adjust ? <button type="button" className="budget-reduce" onClick={() => adjust(suggestion)}>
        减至 {fmt(suggestion)} 人{lower ? '可预留' : '免补粮'}
      </button> : <span>{advice}</span>)}
      {!q.affordable && (!canAdjust || !limit) && <span>建议先休整补粮</span>}
    </div>
    <button className="budget-expand" type="button" aria-haspopup="dialog" onClick={() => details.current?.showModal()}>
      军费明细 <Icon name="next" size={12} />
    </button>
    <dialog className="dynasty-dialog march-book" ref={details} aria-label="军费明细">
      <h2>{target.name} · 军费明细</h2>
      <dl className="budget-lines">
        <dt>编入 {fmt(muster.committed)} 人 · 原始兵费</dt><dd>{fmt(q.raw)} 银</dd>
        <dt>{g.holdings} 城供给 {fmt(q.tax)} 银 · 抵兵费</dt><dd>{fmt(q.aid)} 银</dd>
        <dt>应付军费 {fmt(q.cost)} 银 · 实付</dt><dd>{fmt(q.paid)} 银</dd>
        <dt>行军粮{g.supplyPercent < 100 && '（刘表 −15%）'} ＋ 补军费</dt><dd>{fmt(q.grain - q.extraGrain)} ＋ {fmt(q.extraGrain)} 石</dd>
        <dt>付军费后库银</dt><dd>{fmt(q.cash)} 银</dd>
        {canAdjust && <><dt>无需补粮最多可派</dt><dd>{fmt(limit)} 人</dd></>}
      </dl>
      <p>{attack ? <>前 {fmt(free.upto)} 人免费，其后每百人 {regular.unit * 100} 银。超过 {fmt(regular.upto)} 人的部分每百人 {upper.unit * 100} 银，合计后四舍五入。城池供给先抵营务，余量最多抵兵费的 {prices.aidPercent}%。</> : '守城和演武免兵费。'}</p>
      {q.extraGrain > 0 && <p>用尽库银后，每缺 1 银须另补 {prices.grainPerSilver} 粮。出征时需确认补粮。</p>}
      {reservation && terms && <>
        <dl className="budget-lines">
          <dt>{reservation.name}安家费{lord === '曹操' && '（−15%）'}</dt><dd>{fmt(terms.cost)} 银</dd>
          <dt>城池 · 当前 / 所需</dt><dd>{g.holdings} / {terms.cities} 城</dd>
          <dt>声望{lord === '刘备' && terms.required > 0 && '（−20%）'} · 当前 / 所需</dt><dd>{fame} / {terms.required}</dd>
        </dl>
        <p>预留只作提醒，立即存档，不冻结库银。{gaps && gaps + '。'}</p>
      </>}
      <p>先付军费，再按当时的库银招降。首克或演武奖励随后到账，最后扣营务缺口 {fmt(q.upkeep)} 银，最多扣至零。</p>
      <footer><button type="button" className="sub" onClick={() => details.current?.close()}>关闭明细</button></footer>
    </dialog>
  </div>
}

export function GrainConfirmation({ g, quote: q, confirm, ref }: {
  g: Campaign; quote: Budget; confirm: () => void; ref: RefObject<HTMLDialogElement | null>
}) {
  return <dialog ref={ref} className="dynasty-dialog grain-confirm" aria-label="确认以粮补军费">
    <h2>以粮补军费</h2>
    <p>军费 {fmt(q.cost)} 银，用尽库银 {fmt(q.paid)} 银后，仍差 <b>{fmt(q.cost - q.paid)} 银</b>。每缺 1 银需补 {prices.grainPerSilver} 粮。</p>
    <dl className="budget-lines">
      <dt>行军粮</dt><dd>{fmt(q.grain - q.extraGrain)} 石</dd>
      <dt>额外补粮</dt><dd>{fmt(q.extraGrain)} 石</dd>
      <dt>合计耗粮</dt><dd>{fmt(q.grain)} 石</dd>
      <dt>出发后剩余</dt><dd>{fmt(g.grain - q.grain)} 粮 · {fmt(q.cash)} 银</dd>
    </dl>
    <p>当场没有库银可用于招降。也可取消，调低出征人数。</p>
    <footer>
      <button className="sub" type="button" onClick={() => ref.current?.close()}>取消</button>
      <button className="gold" type="button" onClick={() => { ref.current?.close(); confirm() }}>确认补粮出征</button>
    </footer>
  </dialog>
}
