import { useLayoutEffect, useRef, useState } from 'react'
import type { Campaign } from '../core/campaign'
import type { CampFormation } from '../core/campFormation'
import type { City } from '../core/model'
import { ARM_LABELS, summarizeForce } from '../core/opponentIntel'
import type { Arm, Officer } from '../core/threeLaneBattle'
import { allocationRange, distribute, scaleAllocation, type TroopAllocation } from '../core/troopAllocation'
import { Icon } from './Art'
import { CampFace, CampName } from './CampFace'
import './troopDispatch.css'
import { grainShortage, MarchBudget } from './MarchBudget'

const format = (amount: number) => amount.toLocaleString('zh-CN')
const arms = Object.keys(ARM_LABELS) as Arm[]
type Props = {
  campaign: Campaign
  origin: City
  target: City
  muster: ReturnType<Campaign['musterThreeLane']>
  changed: () => void
  apply: (deployment: CampFormation['deployment']) => void
}

export function TroopDispatch(props: Props) {
  const [open, setOpen] = useState(false)
  const { muster } = props
  return <>
    <button type="button" className="dispatch-trigger" aria-haspopup="dialog" disabled={!muster.capacity}
      onClick={() => setOpen(true)}>
      <span><Icon name="army" size={15} />调兵{muster.custom ? '·自定' : muster.manual && props.campaign.formation.deployment?.allocation ? '·重算' : ''} ▾</span><b>{format(muster.committed)} 人</b>
    </button>
    {open && <DispatchEditor {...props} close={() => setOpen(false)} />}
  </>
}

function DispatchEditor({ campaign, origin, target, muster, apply, changed, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { dialog.current?.showModal() }, [])
  const { capacity, regular, minimum } = muster
  const [entry, setEntry] = useState(muster.manual ? String(muster.committed) : undefined)
  // Rescale from the last explicit split, never from rounded intermediate slider positions.
  const [split, setSplit] = useState(muster.custom ? muster.officers : undefined)
  const [locked, setLocked] = useState(new Set<string>())
  const [invalid, setInvalid] = useState('')
  const choices = campaign.rehearsal
    ? [5000, 10000, 15000].map(count => ({ count, label: format(count) + ' 人' }))
    : [20, 50, 75].map(percent => ({ count: Math.floor(origin.soldiers * percent / 100), label: '驻军 ' + percent + '%' }))
  const amount = entry === undefined ? regular : Number(entry)
  const valid = Number.isSafeInteger(amount) && amount >= minimum && amount <= capacity
  const deployment = entry === undefined && !split ? undefined : {
    originId: origin.id, troops: amount, ...(split && valid && { allocation: scaleAllocation(split, amount) }),
  }
  const { starters, reserves } = campaign.formation
  const preview = valid ? campaign.musterThreeLane([...starters, ...reserves], origin, true, campaign.turn, { deployment }, target.id) : muster
  const budget = campaign.budgetFor(preview.committed, target.id)
  const force = summarizeForce(preview.officers, campaign.expeditionMorale, preview.stamina)
  const percentages = distribute(100, arms.map(arm => force.arms[arm]))
  const enemy = target.owner !== 'shu' && summarizeForce(campaign.defenderPlan(target, true), campaign.expeditionMorale)
  const warning = !valid ? '请输入 ' + format(minimum) + ' 至 ' + format(capacity) + ' 之间的整数'
    : invalid || (campaign.dynasty ? (budget.affordable ? '' : grainShortage(campaign, budget))
    : preview.supply > campaign.grain ? '军粮不足，现有军粮可供 ' + format(campaign.suppliedTroops) + ' 人出征'
    : budget.cost > campaign.silver ? '库银不足，还差 ' + format(budget.cost - campaign.silver) + ' 银' : '')
  const stale = !muster.custom && muster.manual && campaign.formation.deployment?.allocation

  function adjustTotal(value?: string) {
    setEntry(value)
    setLocked(new Set())
    if (value === undefined) setSplit(undefined)
  }
  function controls(name: string, units: Officer[]) {
    const ids = new Set(units.map(u => u.id))
    const pinned = units.every(u => locked.has(u.id))
    return <AllocationControls name={name} range={allocationRange(preview.officers, ids, locked)} pinned={pinned} total={preview.committed}
      onInvalid={setInvalid} assign={plan => setSplit(preview.officers.map(u => ({ ...u, maxTroops: plan[u.id] })))}
      toggle={() => {
        const next = new Set(locked)
        for (const id of ids) pinned ? next.delete(id) : next.add(id)
        setLocked(next)
      }} />
  }
  function group(label: string, ids: (string | null)[]) {
    const officers = ids.flatMap(id => preview.officers.filter(s => s.id === id))
    const total = officers.reduce((sum, s) => sum + s.maxTroops, 0)
    return <div className="dispatch-group">
      <h3>{label} <b>{format(total)} 人</b></h3>
      {officers.map(s => <div className="dispatch-officer" key={s.id}>
        <CampFace officer={campaign.campOfficer(s.id)!} />
        <strong><CampName officer={s} /></strong><small>{ARM_LABELS[s.arm]}</small>
        {controls(s.name, [s])}
      </div>)}
    </div>
  }

  return <dialog className="dispatch-panel" aria-label="调配出征兵力" ref={dialog}
    onClose={event => { if (event.target === event.currentTarget) close() }}>
    <form onSubmit={event => {
      event.preventDefault()
      if (warning) return
      apply(deployment)
      dialog.current?.close()
    }}>
      <header><h2>调配出征兵力</h2>
        <span>{origin.name}驻军 <b>{format(origin.soldiers)}</b> 人　最多可调 <b>{format(capacity)}</b> 人</span>
      </header>
      <div className="dispatch-total">
        <label>本次出征
          <input type="number" min={minimum} max={capacity} required aria-label="出征人数"
            value={entry ?? regular} onChange={e => adjustTotal(e.target.value)} /> 人
        </label>
        <input type="range" aria-label="调整出征人数" min={minimum} max={capacity} value={preview.committed}
          onChange={e => adjustTotal(e.target.value)} />
        <div className="dispatch-choices">
          <button type="button" aria-pressed={entry === undefined && !split} onClick={() => adjustTotal()}>按所部</button>
          {choices.map(({ count, label }) => (
            <button type="button" key={label} disabled={count < minimum || count > capacity}
              aria-pressed={entry !== undefined && amount === count && count !== capacity}
              onClick={() => adjustTotal(String(count))}>{label}</button>
          ))}
          <button type="button" aria-pressed={entry !== undefined && amount === capacity}
            onClick={() => adjustTotal(String(capacity))}>最大</button>
        </div>
      </div>
      <div className="dispatch-summary" aria-live="polite" data-dynasty={campaign.dynasty?.lord}>
        <span>城内留守<b>{valid ? format(origin.soldiers - amount) : '—'} 人</b></span>
        <span>{budget.extraGrain ? '军粮合计' : '消耗军粮' + (campaign.supplyPercent < 100 ? ' −15%' : '')}<b>{valid ? format(budget.grain) : '—'} 石</b></span>
        <span>出征军费<b>{valid ? format(budget.cost) : '—'} 银</b></span>
        {campaign.dynasty && <>
          <span>城池已抵<b>{valid ? format(budget.aid) : '—'} 银</b></span>
          <span>付军费后<b>{valid ? format(budget.cash) : '—'} 银</b></span>
        </>}
        <span>综合战力<b>{valid ? format(Math.round(force.team.score)) : '—'}</b></span>
      </div>
      {campaign.dynasty && valid && <MarchBudget g={campaign} target={target} quote={budget} muster={preview}
        changed={changed} adjust={count => adjustTotal(String(count))} />}
      <div className="dispatch-method">
        <strong>{split ? '自定义分兵' : '按所部比例'}</strong>
        <span>{stale && !split ? '出阵名单或配兵已变，已按所部比例重分。' : '调一项，其余未锁定的队伍按比例分摊。每队至少 1 人。'}</span>
        <button type="button" disabled={!split && !locked.size} onClick={() => { setSplit(undefined); setLocked(new Set()) }}>
          <Icon name="repeat" size={14} />恢复比例
        </button>
      </div>
      <fieldset className="dispatch-units" disabled={!valid}>
        <section className="dispatch-arms" aria-label="兵种配比">
          <h3>兵种配比 <span>我方占比</span><small>{enemy && target.commander + '军'}</small></h3>
          {arms.map((arm, index) => {
            const units = preview.officers.filter(s => s.arm === arm)
            const pct = percentages[index]
            return <div key={arm} className="dispatch-arm">
              <strong>{ARM_LABELS[arm]}</strong>
              <span>{!pct && units.length ? '<1' : pct === 100 && force.arms[arm] < force.troops ? '>99' : pct}%</span>
              {units.length ? controls(ARM_LABELS[arm], units) : <small>未编入该兵种</small>}
              <em>{enemy && format(enemy.arms[arm])}</em>
            </div>
          })}
          <p>锁定兵种会锁定所属将领。更改总人数会按当前比例缩放并解锁。关窗后锁定失效。</p>
        </section>
        <section className="dispatch-officers" aria-label="将领兵力">
          {group('首发', starters)}{group('预备', reserves)}
        </section>
      </fieldset>
      <footer>
        <div>{warning ? <span role="alert">{warning}</span> : <>
          <p>城内至少留守 5%{capacity > regular && '，超过 ' + format(regular) + ' 人时从未编城兵补入'}。出阵各部可临时借兵，战损按兵源分摊。</p>
          <p>{campaign.rehearsal ? '切换对手保留分兵，演武不影响正式战役。' : '分兵仅本场生效。'}更换出阵名单将按所部比例重分。</p>
        </>}</div>
        <button type="button" onClick={() => dialog.current?.close()}>取消</button>
        <button type="submit" disabled={!!warning}>确认调兵</button>
      </footer>
    </form>
  </dialog>
}

function AllocationControls({ name, range, pinned, total, assign, toggle, onInvalid }: {
  name: string
  range: ReturnType<typeof allocationRange>
  pinned: boolean
  total: number
  assign: (plan: TroopAllocation) => void
  toggle: () => void
  onInvalid: (value: string) => void
}) {
  // Keep the weights from the start of this gesture, including when typing one digit at a time.
  const start = useRef(range)
  const [raw, setRaw] = useState<string>()
  const { min, max, current } = range
  const hint = pinned ? '已锁定' : min === max ? '没有其他可调队伍' : '可调 ' + format(min) + ' 至 ' + format(max) + ' 人'
  return <>
    <input type="range" aria-label={'调整' + name + '兵力'} min={min === max ? 0 : min} max={min === max ? total : max}
      value={current} disabled={min === max}
      title={hint} onFocus={() => { start.current = range }} onPointerDown={() => { start.current = range }}
      onChange={e => assign(start.current.assign(Number(e.target.value)))} />
    <input type="number" required aria-label={name + '兵力'} title={hint} min={min} max={max} disabled={min === max}
      value={raw ?? current} onFocus={e => { start.current = range; e.target.select() }}
      onBlur={() => { setRaw(undefined); onInvalid('') }}
      onChange={e => {
        setRaw(e.target.value)
        const n = e.target.valueAsNumber
        const valid = Number.isSafeInteger(n) && n >= min && n <= max
        if (valid) assign(start.current.assign(n))
        onInvalid(valid ? '' : name + hint + '，移开焦点恢复上次有效人数')
      }} />
    <button type="button" className="dispatch-lock" aria-label={'锁定' + name + '兵力'} title={(pinned ? '解锁' : '锁定') + name}
      aria-pressed={pinned} onClick={toggle}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="4" y="8" width="12" height="10" rx="1.5" /><path d={pinned ? 'M6 8V6a4 4 0 0 1 8 0v2' : 'M6 8V5a3.5 3.5 0 0 1 7 0'} /><path d="M10 12v3" />
      </svg>
    </button>
  </>
}
