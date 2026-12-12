import { useId, useState } from 'react'
import type { ForecastInput } from '../core/battleForecast'
import type { Campaign } from '../core/campaign'
import type { City } from '../core/model'
import { ABILITIES } from '../core/officerAbilities'
import { ARM_LABELS, FORCE_LABELS, TEAM_LABELS, TEAM_METHOD, scoutGarrison, summarizeForce, type ForceMetric, type scoutPlan } from '../core/opponentIntel'
import { defenderDoctrine, REHEARSAL_OPPONENTS, type RehearsalOpponentId } from '../core/rehearsalOpponents'
import type { Arm } from '../core/threeLaneBattle'
import { Icon } from './Art'
import { OfficerDossier } from './OfficerDossier'
import { CampForecast } from './CampForecast'
import { CampTradeoff } from './CampTradeoff'
import './opponentIntel.css'

const format = (value: number) => value.toLocaleString('zh-CN')
const metrics = Object.keys(FORCE_LABELS) as ForceMetric[]
const arms = Object.keys(ARM_LABELS) as Arm[]

type Force = ReturnType<typeof summarizeForce>
const troopCount = (force?: Force) => force?.troops ? format(force.troops) + ' 人' : '—'
const teamScore = (force?: Force) => force?.troops ? format(Math.round(force.team.score)) : '—'

function ForceComparison({ friendly, enemy, managed, opponent = '守军' }: {
  friendly?: Force; enemy: Force; managed: boolean; opponent?: string
}) {
  function pair(value: (force: Force) => number, kind: 'ability' | 'morale' | 'index') {
    const ours = friendly?.troops ? value(friendly) : undefined
    const theirs = enemy.troops ? value(enemy) : undefined
    const scale = kind === 'index' ? Math.max(1, ours ?? 0, theirs ?? 0) : 100
    return ([ours, theirs] as const).map((amount, i) => {
      const text = amount === undefined ? '—' : kind === 'ability' ? amount.toFixed(1) : format(amount)
      const label = i ? opponent : '我方'
      return <dd key={label} data-force={i ? 'enemy' : 'friendly'} aria-label={label + ' ' + (amount === undefined ? '无兵' : managed ? text : amount)}>
        <b className={managed && text.length > 5 ? 'opponent-long-number' : undefined}>{text}</b>
        <span aria-hidden="true"><i style={{ width: Math.min(100, (amount ?? 0) / scale * 100) + '%' }} /></span>
      </dd>
    })
  }

  return <>
    {managed ? <>
      <div className="opponent-team-heading" aria-live="polite">
        <h3>敌我军力</h3>
        <span data-force="friendly">我方 {troopCount(friendly)}</span>
        <span data-force="enemy">{opponent} {troopCount(enemy)}</span>
        <strong>综合战力</strong>
        <b data-force="friendly" data-team-score="friendly" aria-label={'我方综合战力 ' + teamScore(friendly)}>{teamScore(friendly)}</b>
        <b data-force="enemy" data-team-score="enemy" aria-label={opponent + '综合战力 ' + teamScore(enemy)}>{teamScore(enemy)}</b>
      </div>
      <dl className="opponent-team-abilities" aria-label="全队五维对照">
        {ABILITIES.map(key => <div key={key} data-team-ability={key}>
          <dt>{TEAM_LABELS[key]}</dt>
          {pair(force => force.team.abilities[key], 'ability')}
        </div>)}
      </dl>
    </> : <div className="opponent-comparison-heading">
      <h3>敌我军力</h3>
      <span data-force="friendly">我方{friendly ? ' ' + format(friendly.troops) + ' 人' : ''}</span>
      <span data-force="enemy">{opponent}</span>
    </div>}
    <dl className="opponent-comparison" aria-label="敌我军力对照">
      {metrics.map(metric => <div key={metric}>
        <dt>{FORCE_LABELS[metric]}</dt>
        {pair(force => Math.round(force.metrics[metric]), metric === 'morale' ? 'morale' : 'index')}
      </div>)}
    </dl>
  </>
}

function ForceMethod({ managed, explainMuster }: { managed: boolean; explainMuster: boolean }) {
  return <details className="opponent-method">
    <summary>军力口径</summary>
    {managed && <p>{TEAM_METHOD}</p>}
    <p>四项指数按兵力、兵种、体能及生效的将领能力，以平地推进估算。每项双方共用一把尺。士气取开战时实际兵员加权值，满值 100。</p>
    {explainMuster && <p>我方按现编可上阵武将和可调兵力测算。</p>}
  </details>
}

export type Scouting = ReturnType<typeof scoutPlan> & { select: (id: string) => void }

export function OpponentIntel({ campaign, city, scouting, managed, muster, battlePlan, priorPlan, chooseOpponent }: {
  scouting: Scouting
  muster?: ReturnType<Campaign['musterThreeLane']>
  campaign: Campaign; city: City; managed: boolean; battlePlan?: ForecastInput; priorPlan?: ForecastInput
  chooseOpponent?: (opponent: RehearsalOpponentId) => void
}) {
  const home = city.owner === 'shu'
  const besieged = campaign.isBesieged(city)
  const { targets, target } = scouting
  const [officerId, setOfficerId] = useState('')
  const title = useId()
  const last = managed && campaign.result?.stamped && campaign.target?.id === city.id ? campaign.result.decision : undefined
  const reminder = last?.advice && <details className="opponent-method last-battle">
    <summary>上战布阵提醒 · {last.advice}</summary>
    <p>{last.summary}</p>
  </details>
  const enemy = target && scoutGarrison(campaign, target, managed)
  const friendly = muster && summarizeForce(muster.officers, campaign.expeditionMorale, muster.stamina)
  const officer = enemy?.officers.find(({ id }) => id === officerId)
  const cityGarrison = target && managed ? campaign.garrisonOf(target) : undefined
  const inbound = target && campaign.marches.filter((march) => march.relief && march.to === target.id)
  const arrivals = target && campaign.troopMovements.filter((move) => move.kind === 'arrival' && move.to === target.name).slice(0, 2)
  const weakShields = cityGarrison && enemy?.officers.filter((unit) => {
    const slot = cityGarrison.units[unit.id] ?? cityGarrison.units[unit.id.replace(target!.id + '-', '')]
    return unit.arm === 'shield' && slot && unit.maxTroops < slot.ceiling * 0.75
  })

  const panel = managed ? 'opponent-intel opponent-managed' : 'opponent-intel'
  if (besieged) {
    const attackingArmy = campaign.dynasty ? campaign.factionName('wei') : '曹军'
    const attackers = summarizeForce(campaign.siegeAttackers(), campaign.expeditionMorale)
    return <section className={panel} aria-labelledby={title}>
      <header className="opponent-heading"><h2 id={title}><Icon name="flag" size={18} />新野守备</h2></header>
      <div className="opponent-muster"><strong>城外{attackingArmy}</strong><span><b>{format(campaign.siege)}</b> 人</span></div>
      <dl className="opponent-arms" aria-label="围城部队按兵种汇总">
        {arms.filter(arm => attackers.arms[arm] > 0).map(arm =>
          <div key={arm}><dt>{ARM_LABELS[arm]}</dt><dd>{format(attackers.arms[arm])}</dd></div>)}
      </dl>
      {managed && <>
        <ForceComparison friendly={friendly} enemy={attackers} managed opponent={attackingArmy} />
        <ForceMethod managed explainMuster />
      </>}
      {reminder}
      <p className="opponent-doctrine">迎战沿用三路夺旗，时限同分由新野守方胜。胜则解围，败则按实战兵损退回城中，可整备后再战。</p>
      {battlePlan && <CampTradeoff current={battlePlan} previous={priorPlan} />}
    </section>
  }

  return <section className={panel} aria-labelledby={title}>
    <header className="opponent-heading">
      <h2 id={title}><Icon name="scroll" size={18} />对手情报</h2>
      {home && targets.length > 0 && <label>侦察城池<select aria-label="侦察城池" value={target?.id ?? ''} onChange={(event) => {
        scouting.select(event.target.value)
        setOfficerId('')
      }}>{targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>}
    </header>
    {chooseOpponent && <div className="rehearsal-opponents" role="group" aria-label="选择演武对手">
      {REHEARSAL_OPPONENTS.map(({ id, commander, difficulty }) => {
        const conquered = campaign.cities.some(c => c.id === id && c.owner === 'shu')
        return <button key={id} type="button" disabled={conquered} aria-pressed={!conquered && id === city.id} onClick={() => chooseOpponent(id)}>
          <strong>{commander}</strong><span>{conquered ? '已攻克' : difficulty}</span>
        </button>
      })}
    </div>}
    {target && enemy ? <>
      <div className="opponent-muster" aria-live="polite">
        <div><strong>{target.name}</strong><span>{campaign.factionName(target.owner)}</span></div>
        <span>守军总兵力 <b data-garrison-total>{format(target.soldiers)}</b> 人</span>
      </div>
      <dl className="opponent-arms" aria-label="守军按兵种汇总">
        {arms.filter((arm) => enemy.arms[arm] > 0).map((arm) => <div key={arm}><dt>{ARM_LABELS[arm]}</dt><dd>{format(enemy.arms[arm])}</dd></div>)}
      </dl>
      <ForceComparison friendly={friendly} enemy={enemy} managed={managed} />
      <div className="opponent-methods">
        <ForceMethod managed={managed} explainMuster={home || !battlePlan} />
        {!home && <CampForecast input={battlePlan} />}
      </div>
      {reminder}
      {cityGarrison && <div className="opponent-garrison" aria-label="守军补员军情">
        {target.soldiers !== enemy.troops && <p>可列阵 {format(enemy.troops)} 人 · 养伤所部及未编城兵 {format(target.soldiers - enemy.troops)} 人</p>}
        {weakShields && weakShields.length > 0 && <p>重盾未整 · {weakShields.map((unit) => unit.name + ' ' + format(unit.maxTroops) + ' 人').join('、')}</p>}
        {inbound?.map((march) => <p key={march.from + march.arrival}>援军在途 · {campaign.cities.find(({ id }) => id === march.from)?.name}
          {' ' + format(march.troops) + ' 人 · 第 ' + march.arrival + ' 旬抵城'}</p>)}
        {arrivals?.map((move) => <p key={move.from + move.turn}>已获增援 · 第 {move.turn} 旬 {move.from} {format(move.troops)} 人</p>)}
      </div>}
      {managed && battlePlan && <CampTradeoff current={battlePlan} previous={priorPlan} />}
      {defenderDoctrine(target.commander) && <p className="opponent-doctrine">{defenderDoctrine(target.commander).hint}</p>}
      <div className="opponent-officers-heading"><h3>守军将领 · {enemy.officers.length} 将</h3>{enemy.officers.length > 0 && <span>点将查看五维</span>}</div>
      {enemy.officers.length ? <ul className="opponent-officers">
        {enemy.officers.map((member) => <li key={member.id}><button type="button" aria-haspopup="dialog" onClick={() => setOfficerId(member.id)}>
          <strong>{member.name}</strong><span><b aria-label={member.stars + ' 星'}>★{member.stars}</b> {ARM_LABELS[member.arm]} · {format(member.maxTroops)} 人</span>
        </button></li>)}
      </ul> : <p className="opponent-empty">该城当前无守军将领。</p>}
      {officer && <OfficerDossier key={officer.id} officer={{ ...officer, side: 'enemy' }} campaign={campaign} managed={managed} close={() => setOfficerId('')} />}
    </> : <p className="opponent-empty">本城暂无可侦察的敌城。</p>}
  </section>
}
