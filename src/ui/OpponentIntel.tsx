import { useEffect, useId, useRef, useState } from 'react'
import type { ForecastInput } from '../core/battleForecast'
import type { Campaign } from '../core/campaign'
import { factions, type City } from '../core/model'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, type Abilities } from '../core/officerAbilities'
import { ARM_LABELS, FORCE_LABELS, scoutGarrison, summarizeForce, type ForceMetric, type ScoutOfficer } from '../core/opponentIntel'
import { defenderDoctrine, REHEARSAL_OPPONENTS, type RehearsalOpponentId } from '../core/rehearsalOpponents'
import type { Arm } from '../core/threeLaneBattle'
import { Icon } from './Art'
import { CampForecast } from './CampForecast'
import { CampTradeoff } from './CampTradeoff'
import './opponentIntel.css'

const format = (value: number) => value.toLocaleString('zh-CN')
const metrics = Object.keys(FORCE_LABELS) as ForceMetric[]
const arms = Object.keys(ARM_LABELS) as Arm[]

function radarPoint(axis: number, value: number) {
  const angle = axis * 2 * Math.PI / ABILITIES.length - Math.PI / 2
  const radius = 70 * value / 100
  return { x: 122 + radius * Math.cos(angle), y: 101 + radius * Math.sin(angle) }
}

function radarShape(valueFor: (axis: (typeof ABILITIES)[number]) => number) {
  return ABILITIES.map((axis, index) => {
    const { x, y } = radarPoint(index, valueFor(axis))
    return `${x},${y}`
  }).join(' ')
}

function Radar({ enemy, friendly }: { enemy: Abilities; friendly?: Abilities }) {
  return <svg viewBox="0 0 244 202" className="opponent-radar" role="img" aria-label={friendly ? '敌我将领五维叠图，统一使用 0 至 100 刻度' : '守将五维雷达，使用 0 至 100 刻度'}>
    {[25, 50, 75, 100].map((tick) => <polygon key={tick} className="opponent-radar-grid" points={radarShape(() => tick)} />)}
    {ABILITIES.map((axis, index) => {
      const tip = radarPoint(index, 100), label = radarPoint(index, 129)
      return <g key={axis}><line className="opponent-radar-grid" x1="122" y1="101" x2={tip.x} y2={tip.y} />
        <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="middle">{ABILITY_LABELS[axis]}</text></g>
    })}
    <polygon className="opponent-radar-enemy" points={radarShape((axis) => enemy[axis])} />
    {friendly && <polygon className="opponent-radar-friendly" points={radarShape((axis) => friendly[axis])} />}
  </svg>
}

function OfficerDossier({ officer, campaign, managed, close }: {
  officer: ScoutOfficer; campaign: Campaign; managed: boolean; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [friendlyId, setFriendlyId] = useState('')
  const friendlyOfficers = campaign.roster.filter((hero) => hero.army && hero.army.role !== 'strategist')
  const friendly = friendlyOfficers.find((hero) => hero.id === friendlyId)
  const friendlyAbilities = friendly && campaign.combatAbilities(friendly)
  useEffect(() => { dialog.current?.showModal() }, [])

  return <dialog className="opponent-dossier" ref={dialog} aria-labelledby={title} onClose={close}>
    <div className="opponent-dossier-header">
      <div><h2 id={title}>{officer.name} · 五维雷达</h2><p>{officer.stars} 星 · {ARM_LABELS[officer.arm]}</p></div>
      <form method="dialog"><button type="submit">关闭</button></form>
    </div>
    {!managed && <p className="opponent-dossier-note">经典演武按兵种和星级计算战斗。五维供查看武将档案。</p>}
    <label className="opponent-friendly-select">叠图对照<select value={friendlyId} onChange={(event) => setFriendlyId(event.target.value)} aria-label="选择我将叠图">
      <option value="">选择我将</option>
      {friendlyOfficers.map((hero) => <option key={hero.id} value={hero.id}>{hero.name}</option>)}
    </select></label>
    <div className="opponent-dossier-body">
      <Radar enemy={officer.abilities} friendly={friendlyAbilities} />
      <table className="opponent-abilities">
        <thead><tr><th scope="col">五维 / 100</th><th scope="col" data-force="enemy">{officer.name}</th>
          {friendly && <th scope="col" data-force="friendly">{friendly.name}</th>}</tr></thead>
        <tbody>{ABILITIES.map((axis) => <tr key={axis} title={ABILITY_DETAILS[axis]}>
          <th scope="row">{ABILITY_LABELS[axis]}</th><td data-force="enemy">{officer.abilities[axis]}</td>
          {friendlyAbilities && <td data-force="friendly">{friendlyAbilities[axis]}</td>}
        </tr>)}</tbody>
      </table>
    </div>
  </dialog>
}

export function OpponentIntel({ campaign, city, managed, battlePlan, priorPlan, chooseOpponent }: {
  campaign: Campaign; city: City; managed: boolean; battlePlan?: ForecastInput; priorPlan?: ForecastInput
  chooseOpponent?: (opponent: RehearsalOpponentId) => void
}) {
  const home = city.owner === 'shu'
  const besieged = campaign.isBesieged(city)
  const targets = home ? campaign.scoutableFrom(city) : [city]
  const [targetId, setTargetId] = useState('')
  const [officerId, setOfficerId] = useState('')
  const target = targets.find(({ id }) => id === targetId) ?? targets[0]
  const title = useId()
  const enemy = target && scoutGarrison(campaign, target, managed)
  const origin = target && campaign.source(target)
  const muster = origin && campaign.musterThreeLane([...campaign.formation.starters, ...campaign.formation.reserves], origin, managed)
  const friendly = muster && summarizeForce(muster.officers, campaign.expeditionMorale, muster.stamina)
  const officer = enemy?.officers.find(({ id }) => id === officerId)
  const cityGarrison = target && managed ? campaign.garrisonOf(target) : undefined
  const inbound = target && campaign.marches.filter((march) => march.relief && march.to === target.id)
  const arrivals = target && campaign.troopMovements.filter((move) => move.kind === 'arrival' && move.to === target.name).slice(0, 2)
  const weakShields = cityGarrison && enemy?.officers.filter((unit) => {
    const slot = cityGarrison.units[unit.id] ?? cityGarrison.units[unit.id.replace(target!.id + '-', '')]
    return unit.arm === 'shield' && slot && unit.maxTroops < slot.ceiling * 0.75
  })

  if (besieged) return <section className="opponent-intel" aria-labelledby={title}>
    <header className="opponent-heading"><h2 id={title}><Icon name="flag" size={18} />新野守备</h2></header>
    <div className="opponent-muster"><strong>城外曹军</strong><span><b>{format(campaign.siege)}</b> 人</span></div>
    <dl className="opponent-arms" aria-label="围城部队按兵种汇总">
      {Object.entries(summarizeForce(campaign.siegeAttackers(), campaign.expeditionMorale).arms).filter(([, troops]) => troops)
        .map(([arm, troops]) => <div key={arm}><dt>{ARM_LABELS[arm as keyof typeof ARM_LABELS]}</dt><dd>{format(troops)}</dd></div>)}
    </dl>
    <p className="opponent-doctrine">迎战沿用三路夺旗，时限同分由新野守方胜。胜则解围，败则按实战兵损退回城中，可整备后再战。</p>
    {battlePlan && <CampTradeoff current={battlePlan} previous={priorPlan} />}
  </section>

  return <section className="opponent-intel" aria-labelledby={title}>
    <header className="opponent-heading">
      <h2 id={title}><Icon name="scroll" size={18} />对手情报</h2>
      {home && targets.length > 0 && <label>侦察城池<select aria-label="侦察城池" value={target?.id ?? ''} onChange={(event) => {
        setTargetId(event.target.value)
        setOfficerId('')
      }}>{targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
    </header>
    {chooseOpponent && <div className="rehearsal-opponents" role="group" aria-label="选择演武对手">
      {REHEARSAL_OPPONENTS.map(({ id, commander, difficulty }) => (
        <button key={id} type="button" aria-pressed={id === city.id} onClick={() => chooseOpponent(id)}>
          <strong>{commander}</strong><span>{difficulty}</span>
        </button>
      ))}
    </div>}
    {target && enemy ? <>
      <div className="opponent-muster" aria-live="polite">
        <div><strong>{target.name}</strong><span>{factions[target.owner]}</span></div>
        <span>守军总兵力 <b data-garrison-total>{format(target.soldiers)}</b> 人</span>
      </div>
      {cityGarrison && <div className="opponent-garrison" aria-label="守军补员军情">
        {target.soldiers !== enemy.troops && <p>可列阵 {format(enemy.troops)} 人 · 养伤所部及未编城兵 {format(target.soldiers - enemy.troops)} 人</p>}
        {weakShields && weakShields.length > 0 && <p>重盾未整 · {weakShields.map((unit) => unit.name + ' ' + format(unit.maxTroops) + ' 人').join('、')}</p>}
        {inbound?.map((march) => <p key={march.from + march.arrival}>援军在途 · {campaign.cities.find(({ id }) => id === march.from)?.name}
          {' ' + format(march.troops) + ' 人 · 第 ' + march.arrival + ' 旬抵城'}</p>)}
        {arrivals?.map((move) => <p key={move.from + move.turn}>已获增援 · 第 {move.turn} 旬 {move.from} {format(move.troops)} 人</p>)}
      </div>}
      <dl className="opponent-arms" aria-label="守军按兵种汇总">
        {arms.filter((arm) => enemy.arms[arm] > 0).map((arm) => <div key={arm}><dt>{ARM_LABELS[arm]}</dt><dd>{format(enemy.arms[arm])}</dd></div>)}
      </dl>
      <div className="opponent-comparison-heading">
        <h3>敌我军力</h3>
        <span data-force="friendly">我方{friendly ? ' ' + format(friendly.troops) + ' 人' : ''}</span>
        <span data-force="enemy">守军</span>
      </div>
      <dl className="opponent-comparison" aria-label="敌我军力对照">
        {metrics.map((metric) => {
          const ours = friendly?.troops ? Math.round(friendly.metrics[metric]) : undefined
          const theirs = enemy.troops ? Math.round(enemy.metrics[metric]) : undefined
          const scale = metric === 'morale' ? 100 : Math.max(1, ours ?? 0, theirs ?? 0)
          return <div key={metric}><dt>{FORCE_LABELS[metric]}</dt>
            <dd data-force="friendly" aria-label={'我方 ' + (ours ?? '无兵')}><b>{ours === undefined ? '—' : format(ours)}</b><span aria-hidden="true"><i style={{ width: (ours ?? 0) / scale * 100 + '%' }} /></span></dd>
            <dd data-force="enemy" aria-label={'守军 ' + (theirs ?? '无兵')}><b>{theirs === undefined ? '—' : format(theirs)}</b><span aria-hidden="true"><i style={{ width: (theirs ?? 0) / scale * 100 + '%' }} /></span></dd>
          </div>
        })}
      </dl>
      {managed && battlePlan && <CampTradeoff current={battlePlan} previous={priorPlan} />}
      <div className="opponent-methods">
        <details className="opponent-method">
          <summary>军力口径</summary>
          <p>四项指数按兵力、兵种、体能及生效的将领能力，以平地推进估算。每项双方共用一把尺。士气取开战时实际兵员加权值，满值 100。</p>
          {(home || !battlePlan) && <p>我方按现编可上阵武将和可调兵力测算。</p>}
        </details>
        {!home && <CampForecast input={battlePlan} />}
      </div>
      {defenderDoctrine(target.commander) && <p className="opponent-doctrine">{defenderDoctrine(target.commander).hint}</p>}
      <div className="opponent-officers-heading"><h3>守军将领 · {enemy.officers.length} 将</h3>{enemy.officers.length > 0 && <span>点将查看五维</span>}</div>
      {enemy.officers.length ? <ul className="opponent-officers">
        {enemy.officers.map((member) => <li key={member.id}><button type="button" aria-haspopup="dialog" onClick={() => setOfficerId(member.id)}>
          <strong>{member.name}</strong><span><b aria-label={member.stars + ' 星'}>★{member.stars}</b> {ARM_LABELS[member.arm]} · {format(member.maxTroops)} 人</span>
        </button></li>)}
      </ul> : <p className="opponent-empty">该城当前无守军将领。</p>}
      {officer && <OfficerDossier key={officer.id} officer={officer} campaign={campaign} managed={managed} close={() => setOfficerId('')} />}
    </> : <p className="opponent-empty">本城暂无可侦察的敌城。</p>}
  </section>
}
