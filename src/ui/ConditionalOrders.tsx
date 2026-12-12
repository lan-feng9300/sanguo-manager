import { useRef, useState } from 'react'
import { campConditions } from '../core/campFormation'
import { LANES, LANE_INFO, type ConditionalOrders, type Lane } from '../core/threeLaneBattle'
import type { Campaign } from '../core/campaign'

export function OrderBook({ campaign, changed }: { campaign: Campaign; changed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const draft = campaign.formation
  const orders = campConditions(draft)
  const [pending, setPending] = useState<ConditionalOrders>({})
  const [target, setTarget] = useState('')
  const starters = draft.starters.filter((id): id is string => !!id)
  const reserves = draft.reserves.filter((id): id is string => !!id)
  const options = (ids: string[]) => ids.map(id => <option key={id} value={id}>{campaign.campOfficer(id)?.name}</option>)
  const lanes = (kind: 'press' | 'defend', label: string) =>
    <select aria-label={label} value={pending[kind] ?? ''} onChange={e => setPending({ ...pending, [kind]: e.target.value as Lane || undefined })}>
      <option value="">不启用</option>
      {LANES.map(lane => <option key={lane} value={lane}>{LANE_INFO[lane].label}</option>)}
    </select>
  return <>
    <button type="button" className="camp-order-trigger" aria-haspopup="dialog" onClick={() => {
      setPending(orders)
      setTarget(orders.replace?.target ?? starters[0] ?? '')
      dialog.current?.showModal()
    }}>条件军令 · {Object.keys(orders).length}/3</button>
    <dialog ref={dialog} className="camp-order-book" aria-label="条件军令">
      <h2>条件军令</h2>
      <p>每场各触发一次。临场下达守、推、攻后，该路不再触发条件军令。</p>
      <div><strong>换防</strong>
        <select aria-label="换防首发" value={target} disabled={!starters.length} onChange={e => {
          setTarget(e.target.value)
          if (pending.replace) setPending({ ...pending, replace: { ...pending.replace, target: e.target.value } })
        }}>{options(starters)}</select>兵力低于 30% 时，由
        <select aria-label="换防后备" value={pending.replace?.reserve ?? ''} disabled={!target || !reserves.length}
          onChange={e => setPending({ ...pending, replace: e.target.value ? { target, reserve: e.target.value } : undefined })}>
          <option value="">{reserves.length ? '不启用' : '无后备'}</option>{options(reserves)}
        </select>接替
      </div>
      <div><strong>强攻</strong>{lanes('press', '敌溃强攻战线')}敌队溃败且我方仍有驻兵时强攻</div>
      <div><strong>固守</strong>{lanes('defend', '劣势固守战线')}我方驻兵不足敌军 75% 时转守</div>
      <p>换防只派指定的待命后备。手动调走或撤下的将领不再自动换防。失守接应另行设置，共用后备时先到先派。</p>
      <footer>
        <button type="button" onClick={() => setPending({})}>全部移除</button>
        <button type="button" onClick={() => dialog.current?.close()}>取消</button>
        <button type="button" onClick={() => {
          campaign.formation = { ...draft, conditions: campConditions({ ...draft, conditions: pending }) }
          changed()
          dialog.current?.close()
        }}>保存军令</button>
      </footer>
    </dialog>
  </>
}
