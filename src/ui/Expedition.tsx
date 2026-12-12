import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { unlock } from '../audio/sfx'
import { fitForCamp, type BattleHonor, type Campaign } from '../core/campaign'
import { battleOfficerId, campAssignments, completeCamp, reassignCamp, type CampSlot } from '../core/campFormation'
import { ARM_LABELS, scoutGarrison } from '../core/opponentIntel'
import type { RehearsalOpponentId } from '../core/rehearsalOpponents'
import { adjacentLanes, canRaid, INTENT_LABELS, LANES, LANE_INFO, parseTacticalIntent, type Lane, type TacticalIntent } from '../core/threeLaneBattle'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, BEHAVIOR_LABELS } from '../core/officerAbilities'
import { friendlyDossierOfficer, OfficerDossier } from './OfficerDossier'
import { OpponentIntel, type Scouting } from './OpponentIntel'
import { heroStars, stars, type City, type Hero } from '../core/model'
import { Icon } from './Art'
import { CampFace, CampName } from './CampFace'
import { OrderBook } from './ConditionalOrders'
import './expedition.css'
import { TroopDispatch } from './TroopDispatch'
import { GrainConfirmation, MarchBudget } from './MarchBudget'

const filterNames = ['全部', '猛将', '军师', '休整'] as const
const base = { kind: 'push' } as const
const centerY = (lane: Lane) => (LANES.indexOf(lane) + 0.5) * 130
const format = (value: number) => value.toLocaleString('zh-CN')
const starterPositions = [[], [446], [308, 607], [294, 512, 730], [266, 426, 586, 746], [266, 386, 506, 626, 746]]

export function conditionText(officer: Pick<Hero, 'stamina' | 'injured' | 'captured' | 'captiveUntil'>) {
  if (officer.captured) return officer.captiveUntil ? '被俘 · 第 ' + officer.captiveUntil + ' 旬归队' : '被俘'
  return officer.injured ? '重伤缺阵 ' + officer.injured + ' 旬' : '体能 ' + officer.stamina + '%'
}

export function campDutyText(officer: Hero, turn: number) {
  if (officer.campUntil && officer.campUntil > turn) return '留营至第 ' + officer.campUntil + ' 旬'
  if (officer.trained === turn) return '本旬留营'
}

function specialty(h: Hero) {
  const profile = h.army
  if (!profile || profile.role === 'strategist') return '军师'
  return profile.raider ? '奇袭 · 步兵' : ARM_LABELS[profile.arm]
}

function raidOfficer(h?: Hero) {
  return !!h?.army && h.army.role !== 'strategist' && canRaid(h.army)
}

function Stamina({ value }: { value: number }) {
  return <span className="camp-stamina" data-fitness={value < 30 ? 'low' : value < 70 ? 'tired' : 'fit'}>
    <i style={{ width: value + '%' }} />
  </span>
}

function ArrowMap({ lines }: { lines: { id: string; x: number; lane: Lane; intent: TacticalIntent; selected: boolean }[] }) {
  return <svg className="camp-arrows" viewBox="0 0 1000 390" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <marker id="camp-arrowhead" markerWidth="27" markerHeight="23" refX="22" refY="11.5" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M 2 2 L 24 11.5 L 2 21 L 7 11.5 Z" fill="#f3d17a" stroke="#79531f" strokeWidth="2" />
      </marker>
      <marker id="camp-raidhead" markerWidth="31" markerHeight="27" refX="26" refY="13.5" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M 2 2 L 28 13.5 L 2 25 L 7 13.5 Z" fill="#ae3b28" stroke="#64271c" strokeWidth="2.4" />
      </marker>
    </defs>
    {lines.map(({ id, x, lane, intent, selected }) => {
      const y = centerY(lane), sx = x + 101
      let path = 'M ' + sx + ' ' + y + ' H ' + Math.min(x + 190, 822)
      if (intent.kind === 'support') {
        const direction = Math.sign(centerY(intent.lane) - y)
        const end = centerY(intent.lane) - direction * 34
        path = 'M ' + sx + ' ' + (y + direction * 7) + ' C ' + (sx + 55) + ' ' + (y + direction * 7) +
          ', 767 ' + (end - direction * 60) + ', 790 ' + end
      } else if (intent.kind === 'raid') {
        const edge = lane === 'bot' ? 364 : 24
        const end = lane === 'bot' ? 220 : 164
        path = 'M ' + (sx - 8) + ' ' + (y + (lane === 'bot' ? 6 : -6)) + ' C ' + (sx + 78) + ' ' + edge +
          ', 858 ' + edge + ', 882 ' + ((y + edge) / 2) + ' Q 909 ' + (y + (lane === 'bot' ? -34 : 36)) + ', 870 ' + end
      }
      if (intent.kind === 'guard') return <g key={id} data-arrow={id} data-intent="guard" className={selected ? 'selected' : ''}>
        <path className="camp-guard-rail" d={'M ' + (sx - 10) + ' ' + y + ' H ' + (sx + 45)} />
        <path className="camp-guard-shield" d="M -11 -13 L 0 -17 L 11 -13 V -1 Q 10 9 0 13 Q -10 9 -11 -1 Z M -4 -4 H 4 M 0 -8 V 1" transform={'translate(' + (sx + 45) + ' ' + y + ')'} />
      </g>
      return <g key={id} className={'camp-arrow ' + intent.kind + (selected ? ' selected' : '')}
        data-arrow={id} data-intent={intent.kind} data-target-lane={intent.kind === 'support' ? intent.lane : undefined}>
        <path className="camp-arrow-rim" d={path} vectorEffect="non-scaling-stroke" />
        <path className="camp-arrow-ink" d={path} vectorEffect="non-scaling-stroke"
          markerEnd={'url(#' + (intent.kind === 'raid' ? 'camp-raidhead' : 'camp-arrowhead') + ')'} />
      </g>
    })}
  </svg>
}

type DragSource = { id: string; starter?: number }
const dragMime = 'application/x-sanguo-officer'
function readDrag(event: DragEvent) {
  try { return JSON.parse(event.dataTransfer.getData(dragMime)) as DragSource } catch { return undefined }
}

export function Expedition({ campaign, city, scouting, rehearsal = false, managed = true, chooseOpponent, back, ready, changed, train, initialOfficerId }: {
  initialOfficerId?: string
  scouting: Scouting
  campaign: Campaign
  city: City
  rehearsal?: boolean
  managed?: boolean
  chooseOpponent?: (opponent: RehearsalOpponentId) => void
  back: () => void
  ready: () => void
  changed: () => void
  train: () => void
}) {
  const draft = campaign.formation
  const defending = campaign.isBesieged(city)
  const cup = campaign.nextTournamentRound?.city.id === city.id ? campaign.nextTournamentRound : undefined
  const [selected, setSelected] = useState<string | null>(initialOfficerId ? battleOfficerId(initialOfficerId) : draft.starters[0])
  const [placing, setPlacing] = useState(() => !!initialOfficerId && campaign.roster.some(h => h.id === initialOfficerId && fitForCamp(h, campaign.turn)))
  const [dossierId, setDossierId] = useState<string | null>(null)
  const [filter, setFilter] = useState<(typeof filterNames)[number]>('全部')
  const [rosterPage, setRosterPage] = useState<number>()
  const [pageSize, setPageSize] = useState(() => window.innerHeight < 690 ? 5 : 7)
  const [notice, setNotice] = useState('')
  const supplement = useRef<HTMLDialogElement>(null)
  const [priorDraft, setPriorDraft] = useState<typeof draft>()
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [city.id])
  useEffect(() => {
    const resize = () => setPageSize(window.innerHeight < 690 ? 5 : 7)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  const assignments = campAssignments(draft)
  const officer = selected ? campaign.campOfficer(selected) : undefined
  const selectedSlot = selected ? assignments.get(selected) : undefined
  const threeTwo = managed && draft.shape === 'three-two'
  const rearTargets: [Lane, Lane] = draft.rearTargets ?? ['top', 'bot']
  const lineup = draft.starters.map((id, index) => {
    const rear = threeTwo && index >= 3
    const lane = threeTwo ? LANES[index] ?? rearTargets[index - 3] : draft.lanes[index]
    const previous = draft.lanes.slice(0, index).filter((entry) => entry === lane).length
    const laneSeats = draft.lanes.filter((entry) => entry === lane).length
    const x = threeTwo ? (rear ? 338 : 654) : starterPositions[laneSeats][laneSeats - previous - 1]
    const member = id ? campaign.campOfficer(id) : undefined
    const intent = member?.army && member.army.role !== 'strategist' ? parseTacticalIntent(draft.tacticalIntents[id!], lane, member.army) : base
    const y = rear ? 130 * (index - 2) : centerY(lane)
    return { id, lane, x, y, intent, member, index, laneSeats, rear }
  })
  const selectedStarter = selectedSlot?.kind === 'starters' ? lineup[selectedSlot.index] : undefined
  const opening = selectedStarter?.intent
  const lineNeighbors = selectedStarter ? lineup.filter((entry) => entry.id && entry.lane === selectedStarter.lane) : []
  const lineRank = lineNeighbors.findIndex((entry) => entry.id === selectedStarter?.id)
  const advisor = draft.advisor ? campaign.campOfficer(draft.advisor) : undefined
  const origin = scouting.origin
  const target = scouting.target ?? city
  const muster = origin && campaign.musterThreeLane([...draft.starters, ...draft.reserves], origin, managed, campaign.turn, cup ? {} : draft, target.id)
  const canAdjust = !cup && muster?.adjustable
  const dispatchCounts = new Map(muster?.custom ? muster.officers.map(s => [s.id, format(s.maxTroops)]) : [])
  const formation = completeCamp(draft, !managed && !Object.keys(draft.tacticalIntents).length)
  const battleFormation = formation && (managed ? { ...formation, rules: 'manager' as const } : formation)
  const battlePlan = battleFormation && campaign.planThreeLane(battleFormation, city.id)
  const budget = campaign.dynasty && muster && (defending || target.owner !== 'shu')
    ? battlePlan?.budget ?? campaign.budgetFor(muster.committed, target.id) : undefined
  const priorFormation = priorDraft && managed && completeCamp(priorDraft)
  const priorPlan = priorFormation ? campaign.planThreeLane({ ...priorFormation, rules: 'manager' }, city.id) : undefined
  const abilities = officer?.army && officer.army.role !== 'strategist' ? campaign.combatAbilities(officer) : undefined
  const behavior = officer && campaign.fieldBehavior(officer)
  const limits = abilities && officer && campaign.combatPotential(officer)
  const dossierHero = dossierId ? campaign.campOfficer(dossierId) : undefined
  const dossier = dossierHero && friendlyDossierOfficer(campaign, dossierHero)
  const readyCount = (ids: (string | null)[]) => ids.filter((id) => {
    const h = id && campaign.campOfficer(id)
    return h && fitForCamp(h, campaign.turn)
  }).length
  const startCount = readyCount(draft.starters), reserveCount = readyCount(draft.reserves)
  const advisorCount = advisor && fitForCamp(advisor, campaign.turn) ? 1 : 0
  const canLaunch = !!battlePlan?.canPaySilver
  const rejection = cup && campaign.turn !== cup.turn ? `第 ${cup.turn} 旬开赛，可提前排阵。`
    : startCount < 5 ? '需要五名可出战的首发。'
    : !advisorCount ? '需要一名可出战的军师。'
    : reserveCount < draft.reserves.filter(Boolean).length ? '请移出休训、伤重、被俘或无兵的后营将领。'
    : budget && !budget.affordable ? undefined // The quote shows the actual grain shortage and troop limit.
    : battlePlan && !battlePlan.canPaySilver ? '库银不足，需 ' + format(battlePlan.silverCost) + ' 银。'
    : canAdjust && muster.supply > campaign.grain ? '军粮不足，需 ' + format(muster.supply) + ' 石，可调低出征人数。'
    : !canLaunch ? '当前兵力或军粮不足，或本城暂不可出征。' : undefined
  const rosterOrder = new Map([...draft.starters, ...draft.reserves, draft.advisor].map((id, index) => [id, index]))
  const rosterRank = (h: Hero) => h.id.startsWith('capt-') ? -1 : rosterOrder.get(battleOfficerId(h.id)) ?? 99
  const roster = campaign.roster.filter((h) => {
    const id = battleOfficerId(h.id)
    if (filter === '猛将') return h.army?.role !== 'strategist'
    if (filter === '军师') return h.army?.role === 'strategist'
    if (filter === '休整') return !assignments.has(id) || !fitForCamp(h, campaign.turn)
    return true
  }).sort((a, b) => rosterRank(a) - rosterRank(b))
  const lastPage = Math.max(0, Math.ceil(roster.length / pageSize) - 1)
  const initialPage = Math.max(0, Math.floor(roster.findIndex(h => h.id === initialOfficerId) / pageSize))
  const currentPage = Math.min(rosterPage ?? initialPage, lastPage)

  function launch(allowGrain = false) {
    if (battleFormation && campaign.startThreeLane(battleFormation, city.id, allowGrain)) ready()
    else setNotice('请核对兵力、军粮和库银')
  }

  function assign(id: string, slot?: CampSlot) {
    const hero = campaign.campOfficer(id)
    if (!hero) return
    if (slot && !fitForCamp(hero, campaign.turn)) {
      const reason = campDutyText(hero, campaign.turn) ?? (hero.captured || hero.injured ? conditionText(hero) : '无可用兵力')
      setNotice(hero.name + ' · ' + reason)
      return
    }
    if (slot && (slot.kind === 'advisor') !== (hero.army?.role === 'strategist')) {
      setNotice(slot.kind === 'advisor' ? '场外军师席仅接纳军师' : '请将军师编入场外军师席')
      return
    }
    const next = reassignCamp(draft, id, slot)
    if (next.starters.some((id, i) => id !== draft.starters[i])) setPriorDraft(draft)
    campaign.formation = next
    setSelected(id)
    setPlacing(false)
    setNotice('')
    changed()
  }

  function chooseSlot(slot: CampSlot, current: string | null) {
    if (placing && selected && selected !== current) assign(selected, slot)
    else {
      setSelected(current)
      setPlacing(false)
      setNotice('')
      if (!placing && slot.kind !== 'advisor') setDossierId(current)
    }
  }

  function tactics(index: number, value: TacticalIntent) {
    const { id, member, lane } = lineup[index]
    if (!id || !member?.army || member.army.role === 'strategist') return
    const next = parseTacticalIntent(value, lane, member.army)
    if (next.kind !== value.kind) return
    const tacticalIntents = { ...draft.tacticalIntents }
    if (!managed && next.kind === 'raid') {
      for (const other of Object.keys(tacticalIntents)) {
        if (other !== id && tacticalIntents[other].kind === 'raid') delete tacticalIntents[other]
      }
    }
    if (next.kind === 'push') delete tacticalIntents[id]
    else tacticalIntents[id] = next
    setPriorDraft(draft)
    campaign.formation = { ...draft, tacticalIntents }
    setSelected(id)
    setPlacing(false)
    setNotice('')
    changed()
  }

  function shiftDepth(step: -1 | 1) {
    const next = lineNeighbors[lineRank + step]
    if (!selectedStarter?.id || !next?.id) return
    assign(selectedStarter.id, { kind: 'starters', index: next.index })
  }

  function startDrag(event: DragEvent, id: string, starter?: number) {
    event.dataTransfer.setData(dragMime, JSON.stringify({ id, starter }))
    event.dataTransfer.effectAllowed = starter === undefined ? 'move' : 'copyMove'
    setSelected(id)
    setPlacing(false)
  }

  function dropAtSlot(event: DragEvent, slot: CampSlot) {
    event.preventDefault()
    event.stopPropagation()
    const dragged = readDrag(event)
    if (dragged) assign(dragged.id, slot)
  }

  function dropOnField(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const dragged = readDrag(event)
    if (!dragged || threeTwo) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width, y = (event.clientY - bounds.top) / bounds.height
    const lane = LANES[Math.min(2, Math.max(0, Math.floor(y * 3)))]
    if (dragged.starter === undefined) {
      const inLane = lineup.filter((entry) => entry.lane === lane)
      const target = inLane.find((entry) => !entry.id) ?? inLane[Math.min(inLane.length - 1, x > 0.49 ? 1 : 0)]
      if (target) assign(dragged.id, { kind: 'starters', index: target.index })
      return
    }
    const origin = lineup[dragged.starter]
    if (x > 0.75 && (y < 0.19 || y > 0.81) && raidOfficer(origin.member)) tactics(origin.index, { kind: 'raid' })
    else if (adjacentLanes(origin.lane).includes(lane)) tactics(origin.index, { kind: 'support', lane })
    else if (lane === origin.lane) tactics(origin.index, { kind: x * 1000 < origin.x + 58 ? 'guard' : 'push' })
  }

  const summary = selectedStarter?.member && opening
    ? selectedStarter.member.name + ' · ' + (opening.kind === 'raid'
      ? (selectedStarter.lane === 'bot' ? '平川' : '林间') + '密道绕后 → 敌军后排'
      : opening.kind === 'support'
        ? LANE_INFO[selectedStarter.lane].label + (selectedStarter.member.army?.role === 'adc' ? '斜射' : '斜插') + ' → ' + LANE_INFO[opening.lane].label
        : opening.kind === 'guard' ? '就地固守 · 开场 20 秒降低体能消耗' : '沿' + LANE_INFO[selectedStarter.lane].label + '正面推进')
    : '选中首发将领布置开局战术'

  return <main className="camp-shell" onPointerDownCapture={unlock} onKeyDownCapture={unlock}>
    <header className={'camp-header' + (canAdjust ? ' camp-dispatch-enabled' : '')}>
      <div className="camp-title"><h1>中军大帐 <span>·</span> 阵型编排</h1>
        <p>第 {String(campaign.turn).padStart(2, '0')} 旬 <span>│</span> {cup ? `${cup.name} · 对阵${city.commander} · 第 ${cup.turn} 旬开赛` : `${city.name}${city.owner === 'shu' ? '守备' : '之战'} · ${rehearsal && managed ? '自由演武' : '阵前筹备'}`}</p>
      </div>
      <div className="camp-accounts" aria-label="军中资源">
        <span><Icon name="coin" />库银 <b>{format(campaign.silver)}</b><small>两</small></span>
        <span><Icon name="grain" />军粮 <b>{format(campaign.grain)}</b><small>石</small></span>
        <span><Icon name="flag" />全军士气 <b>{campaign.morale}</b></span>
      </div>
      <div className="camp-actions">
        {canAdjust && origin && <TroopDispatch campaign={campaign} origin={origin} target={target} changed={changed}
          muster={muster} apply={deployment => {
            setPriorDraft(draft)
            campaign.formation = { ...draft, deployment }
            setNotice('')
            changed()
          }} />}
        <button type="button" className="camp-march" disabled={!canLaunch} aria-haspopup={budget?.extraGrain ? 'dialog' : undefined}
          onClick={() => {
            if (budget?.extraGrain) supplement.current?.showModal()
            else launch()
          }}><Icon name="sword" size={20} />{cup ? `出战${cup.name}` : (defending ? '出营守' : '出征') + city.name}</button>
        {managed && <button type="button" className="camp-training" onClick={train}><Icon name="book" />武将特训</button>}
        <button type="button" onClick={back}>返回天下</button>
      </div>
    </header>
    {budget && muster && <MarchBudget g={campaign} target={target} muster={muster} quote={budget}
      scouting={target.id !== city.id} changed={changed} />}
    {budget && budget.extraGrain > 0 && canLaunch &&
      <GrainConfirmation ref={supplement} g={campaign} quote={budget} confirm={() => launch(true)} />}
    <div className="camp-body">
      <OpponentIntel key={city.owner === 'shu' ? city.id : 'enemy'} campaign={campaign} city={city} scouting={scouting} managed={managed} muster={muster} battlePlan={battlePlan} priorPlan={priorPlan} chooseOpponent={chooseOpponent} />
      <div className={'camp-board' + (managed ? ' camp-board-managed' : '')}>
        <section className="camp-deployment" aria-label="三路部署与开局箭线">
          <div className="camp-layout-chooser"><h2 className="camp-plaque"><span>阵线部署 · 三路沙盘</span></h2>
            {managed && <OrderBook campaign={campaign} changed={changed} />}
            {managed && <label>阵型 <select aria-label="首发阵型" value={threeTwo ? 'three-two' : 'free'}
              onChange={event => {
                setPriorDraft(draft)
                campaign.formation = { ...draft, shape: event.target.value === 'three-two' ? 'three-two' : undefined }
                setPlacing(false)
                changed()
              }}><option value="free">自由布阵</option><option value="three-two">三前两后</option></select></label>}
          </div>
          <div className="camp-field" onDragOver={(event) => event.preventDefault()} onDrop={dropOnField}>
            <div className="camp-lanes">
              {LANES.map((lane) => <div key={lane} className="camp-lane" data-lane={lane}>
                <div className="camp-terrain"><strong>{LANE_INFO[lane].label} · {LANE_INFO[lane].terrain}</strong></div>
              </div>)}
            </div>
            <ArrowMap lines={lineup.flatMap(({ id, x, lane, intent, rear }) => id && !rear ? [{ id, x, lane, intent, selected: id === selected }] : [])} />
            {threeTwo && <svg className="camp-arrows camp-rear-routes" viewBox="0 0 1000 390" preserveAspectRatio="none" aria-hidden="true">
              {rearTargets.map((lane, post) => <path key={post} d={'M 430 ' + (130 * (post + 1)) + ' L 565 ' + centerY(lane)} />)}
            </svg>}
            {lineup.map(({ id, x, y, lane, member, index, intent, laneSeats, rear }) => <button type="button" key={index}
              className={'camp-starter' + (member ? '' : ' camp-empty') + (member && !fitForCamp(member, campaign.turn) ? ' camp-unfit' : '')}
              aria-label={member ? '首发 ' + member.name : LANE_INFO[lane].label + '空席'}
              aria-haspopup={member && !placing ? 'dialog' : undefined}
              title={member && !placing ? '查看' + member.name + '的五维' : undefined}
              aria-pressed={!!id && id === selected && !placing}
              data-camp-slot="starter" data-camp-slot-index={index} data-assigned={id ?? ''} data-start-lane={lane}
              data-rear-slot={rear ? index - 3 : undefined} data-tactical-intent={rear ? undefined : intent.kind} data-crowded={!threeTwo && laneSeats >= 4 || undefined}
              data-behavior={member && campaign.fieldBehavior(member)}
              style={{ '--slot-x': x / 10 + '%', '--slot-y': y / 3.9 + '%' } as CSSProperties}
              draggable={!!id && !!member && fitForCamp(member, campaign.turn)}
              onDragStart={(event) => id && startDrag(event, id, index)}
              onDragOver={(event) => { event.preventDefault() }}
              onDrop={(event) => dropAtSlot(event, { kind: 'starters', index })}
              onClick={() => chooseSlot({ kind: 'starters', index }, id)}>
              {member ? <><CampFace officer={member} /><span className="camp-starter-info">
                {id && dispatchCounts.has(id) && <span className="camp-dispatched">{dispatchCounts.get(id)} 人</span>}
                <strong><CampName officer={member} />{rear && <small>后援</small>}</strong>
                <span className="camp-stars" aria-label={heroStars(member) + ' 星'}>{'★'.repeat(heroStars(member))}</span>
                <Stamina value={member.stamina} /><small>{specialty(member)} <span>{member.stamina}%</span></small>
              </span></> : <><Icon name="plus" /><span>首发空席</span></>}
            </button>)}
          </div>
          <div className="camp-tactical">
            {threeTwo && <div className="camp-rear-assignments">{rearTargets.map((target, post) => <label key={post}>
              {post === 0 ? '上后援' : '下后援'} · {lineup[post + 3].member?.name ?? '空席'} <span>援</span> <select
                aria-label={(post === 0 ? '上后援' : '下后援') + '支援友将'} value={target} onChange={event => {
                  const targets: [Lane, Lane] = [...rearTargets]
                  targets[post] = event.target.value as Lane
                  setPriorDraft(draft)
                  campaign.formation = { ...draft, rearTargets: targets }
                  changed()
                }}>{LANES.map((lane, i) => <option key={lane} value={lane}>{LANE_INFO[lane].label} · {lineup[i].member?.name ?? '空席'}</option>)}</select>
            </label>)}</div>}
            <div className="camp-intents" role="group" aria-label="战前开局战术">
              {(Object.keys(INTENT_LABELS) as TacticalIntent['kind'][]).map((kind) => <button type="button" key={kind}
                data-intent-button={kind} aria-pressed={opening?.kind === kind}
                disabled={selectedStarter?.rear || !selectedStarter?.member || !fitForCamp(selectedStarter.member, campaign.turn) || kind === 'raid' && !raidOfficer(selectedStarter.member)}
                onClick={() => selectedStarter && tactics(selectedStarter.index, kind === 'support'
                  ? { kind, lane: adjacentLanes(selectedStarter.lane)[0] } : { kind })}>
                <i aria-hidden="true">{kind === 'guard' ? '⛨' : kind === 'support' ? '↗' : kind === 'raid' ? '⤺' : '➝'}</i>
                {INTENT_LABELS[kind]}
              </button>)}
              {opening?.kind === 'support' && selectedStarter && <select aria-label="协防目标战线" value={opening.lane}
                onChange={(event) => tactics(selectedStarter.index, { kind: 'support', lane: event.target.value as Lane })}>
                {adjacentLanes(selectedStarter.lane).map((lane) => <option key={lane} value={lane}>{LANE_INFO[lane].label}</option>)}
              </select>}
            </div>
            <div className="camp-brief" role="status" data-tactical-summary>
              <Icon name="flag" size={12} />{selectedStarter?.rear ? '前将离阵后自动转援，可点将改派' : summary}
            </div>
            {managed && officer && abilities && limits && behavior && <div className="camp-officer-detail" aria-label="选中将领能力">
              <button type="button" className="camp-officer-dossier" aria-haspopup="dialog" title="查看五维雷达"
                aria-label={'查看' + officer.name + '的五维雷达'} onClick={() => setDossierId(selected)}>{officer.name} · {campaign.fieldSpecialty(officer)}</button>
              {ABILITIES.map((key) => <span key={key} title={ABILITY_DETAILS[key]}>{ABILITY_LABELS[key]} <b data-ability={key}>{abilities[key]}</b>/{limits[key]}</span>)}
              <span className="camp-disposition" data-officer-behavior={behavior} title="明确军令优先，其次开局战术。路已打通且没有额外指令时，持阵优先照应仍能交战的弓手，进取先寻侧击。">将风 <b>{BEHAVIOR_LABELS[behavior]}</b></span>
              {!threeTwo && selectedStarter && <label>调路 <select aria-label="首发战线" value={selectedStarter.lane} onChange={(event) => {
                const lanes = [...draft.lanes]
                lanes[selectedStarter.index] = event.target.value as Lane
                setPriorDraft(draft)
                campaign.formation = { ...draft, lanes }
                changed()
              }}>{LANES.map((lane) => <option key={lane} value={lane}>{LANE_INFO[lane].label}</option>)}</select></label>}
              {!threeTwo && selectedStarter && lineNeighbors.length > 1 && <span className="camp-depth">
                <button type="button" disabled={lineRank <= 0} onClick={() => shiftDepth(-1)}>向前换位</button>
                <button type="button" disabled={lineRank === lineNeighbors.length - 1} onClick={() => shiftDepth(1)}>向后换位</button>
              </span>}
            </div>}
          </div>
        </section>
        <div className="camp-trays">
          <section className="camp-rail camp-reserves" aria-label="后营预备队">
            <h2 className="camp-plaque"><span>后营预备队（{reserveCount}/3）</span></h2>
            <div className="camp-reserve-cards">
              {draft.reserves.map((id, index) => {
                const h = id && campaign.campOfficer(id)
                return <button type="button" className={'camp-portrait-card' + (h && !fitForCamp(h, campaign.turn) ? ' camp-unfit' : '')}
                  key={index} data-camp-slot="reserve" data-camp-slot-index={index} data-assigned={id ?? ''}
                  aria-label={h ? '预备 ' + h.name : '后营空席 ' + (index + 1)} aria-pressed={!!id && id === selected && !placing}
                  aria-haspopup={h && !placing ? 'dialog' : undefined}
                  title={h && !placing ? '查看' + h.name + '的五维' : undefined}
                  draggable={!!h && fitForCamp(h, campaign.turn)}
                  onDragStart={(event) => id && startDrag(event, id)}
                  onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropAtSlot(event, { kind: 'reserves', index })}
                  onClick={() => chooseSlot({ kind: 'reserves', index }, id)}>
                  {h ? <><CampFace officer={h} /><span className="camp-card-star">★{heroStars(h)}</span>
                    {(raidOfficer(h) || h.army?.role === 'assassin') && <span className="camp-card-trait">奇兵</span>}
                    <span className="camp-card-caption"><strong><CampName officer={h} /></strong><span>{dispatchCounts.has(id) && dispatchCounts.get(id) + ' 人 · '}{h.stamina}%</span><Stamina value={h.stamina} /></span>
                  </> : <span className="camp-portrait-vacancy"><Icon name="plus" />预备空席</span>}
                </button>
              })}
            </div>
          </section>
          <section className="camp-rail camp-advisor" aria-label="场外军师">
            <h2 className="camp-plaque"><span>场外军师（{advisorCount}/1）</span></h2>
            <button type="button" className={'camp-portrait-card' + (advisor && !fitForCamp(advisor, campaign.turn) ? ' camp-unfit' : '')}
              aria-label={advisor ? '军师 ' + advisor.name : '军师空席'} data-camp-slot="advisor" data-assigned={draft.advisor ?? ''}
              draggable={!!advisor && fitForCamp(advisor, campaign.turn)}
              onDragStart={(event) => draft.advisor && startDrag(event, draft.advisor)}
              onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropAtSlot(event, { kind: 'advisor' })}
              onClick={() => chooseSlot({ kind: 'advisor' }, draft.advisor)}>
              {advisor ? <><CampFace officer={advisor} />{advisor.quality != null && <span className="camp-card-star">★{heroStars(advisor)}</span>}<span className="camp-card-caption"><strong><CampName officer={advisor} /></strong>
                <span>计谋 {Math.round(advisor.attrs.谋略)}</span></span></> : <span className="camp-portrait-vacancy"><Icon name="plus" />军师空席</span>}
            </button>
          </section>
        </div>
        <div className="camp-totals">
          <span>首发 <b>{startCount}/5</b></span><span>预备队 <b>{reserveCount}/3</b></span>
          <span>军师 <b>{advisorCount}/1</b></span><span>开战士气 <b className="camp-good">{campaign.expeditionMorale}</b></span>
          {!campaign.dynasty && !!battlePlan?.silverCost && <span aria-label="出征报价">出征军费 <b>{format(battlePlan.silverCost)} 银</b> · 编入 {format(battlePlan.committed)} 兵</span>}
          {rejection && <span role="status" className="camp-rejection">{rejection}</span>}
          {managed && reserveCount > 0 && <label>失守接应 <select aria-label="预备队接应预案"
            value={draft.relief && draft.reserves[draft.relief.seat] ? draft.relief.seat + '/' + draft.relief.lane : ''}
            onChange={(event) => {
              const value = event.target.value
              const [seat, lane] = value.split('/')
              campaign.formation = { ...draft, relief: value ? { seat: Number(seat), lane: lane as Lane } : undefined }
              changed()
            }}>
            <option value="">手动派遣</option>
            {draft.reserves.flatMap((id, seat) => id ? LANES.map((lane) => <option key={seat + '/' + lane}
              value={seat + '/' + lane}>{campaign.campOfficer(id)?.name}接应{LANE_INFO[lane].label}</option>) : [])}
          </select></label>}
        </div>
      </div>

      <section className="camp-rail camp-roster" aria-label="大军名册">
        <h2 className="camp-plaque"><span>大军名册</span></h2>
        <div className="camp-tabs" role="group" aria-label="筛选名册">
          {filterNames.map((item) => <button type="button" key={item} aria-pressed={item === filter} onClick={() => {
            setFilter(item)
            setRosterPage(0)
          }}>{item}</button>)}
        </div>
        <div className="camp-roster-tools">
          <span role="status">{notice || (placing && officer ? officer.name + ' · 请选择上阵席位' : '点选或拖拽入阵')}</span>
          <button type="button" disabled={!selected || !selectedSlot} data-camp-rest onClick={() => selected && assign(selected)}
            onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault()
              const dragged = readDrag(event)
              if (dragged) assign(dragged.id)
            }}><Icon name="minus" size={13} />撤下休整</button>
        </div>
        <div className="camp-members">
          {roster.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map((h) => {
            const id = battleOfficerId(h.id), slot = assignments.get(id)
            const fit = fitForCamp(h, campaign.turn)
            const profile = h.army && h.army.role !== 'strategist' ? h.army : undefined
            const sent = muster?.officers.find(s => s.id === id)?.maxTroops
            const disposition = campaign.fieldBehavior(h)
            const status = campDutyText(h, campaign.turn) ?? (h.captured || h.injured ? conditionText(h)
              : profile?.troops === 0 ? h.pendingTournamentReplacements ? '待休整重编' : '兵力告罄'
                : h.stamina < 30 ? '体能告急·需轮休'
                  : slot?.kind === 'starters' ? '首发' : slot?.kind === 'reserves' ? '预备' : slot?.kind === 'advisor' ? '军师' : '休整')
            return <button type="button" key={h.id} className={'camp-member' + (!fit ? ' camp-unfit' : '')}
              data-camp-officer={h.id} data-stamina={h.stamina} data-injured={h.injured} data-troops={profile?.troops}
              data-status={status} data-assignment={slot?.kind ?? ''} aria-label={'名册 ' + h.name}
              aria-pressed={id === selected && placing} aria-disabled={!fit} draggable={fit}
              onDragStart={(event) => startDrag(event, id)}
              onClick={() => {
                if (!fit) { setNotice(status); return }
                setNotice('')
                setSelected(id)
                setPlacing(true)
              }}>
              <CampFace officer={h} />
              <span className="camp-member-name">
                <strong><CampName officer={h} />{h.quality != null && <span className="camp-ability">能力 {h.rating.toFixed(1)} / 潜力 {h.cap}</span>}</strong>
                <small><b>★{heroStars(h)}{h.quality == null && stars(h.cap) > heroStars(h) && '→' + stars(h.cap)}</b><span>{h.age}岁</span>
                  <span className="camp-role"><Icon name={profile?.role === 'tank' ? 'army' : profile ? 'sword' : 'scroll'} size={12} />{specialty(h)}{disposition && managed && ' · ' + BEHAVIOR_LABELS[disposition]}</span>
                </small>
              </span>
              <span className="camp-member-state">
                <b className={h.stamina < 30 || !fit ? 'camp-warn' : slot?.kind === 'starters' ? 'camp-good' : undefined}>{status}</b>
                <small>体能 {h.stamina}%{profile && (sent !== undefined && sent !== profile.troops
                  ? <span title={'原有所部 ' + format(profile.troops) + ' 人'}> · 派 {format(sent)}</span>
                  : <span title="可出阵兵力"> · 兵 {format(profile.troops)}</span>)}</small>
                <Stamina value={h.stamina} />
              </span>
            </button>
          })}
          {!roster.length && <p className="camp-no-members">本筛选下无武将</p>}
        </div>
        <div className="camp-roster-pages">
          <button type="button" disabled={currentPage === 0} onClick={() => setRosterPage(currentPage - 1)}>上页</button>
          <span>{currentPage + 1} / {lastPage + 1} · {roster.length} 将</span>
          <button type="button" disabled={currentPage === lastPage} onClick={() => setRosterPage(currentPage + 1)}>下页</button>
        </div>
      </section>
    </div>
    {dossier && <OfficerDossier key={dossier.id} officer={dossier} campaign={campaign} managed={managed}
      opponents={city.owner !== 'shu' ? scoutGarrison(campaign, city, managed).officers : undefined} close={() => setDossierId(null)} />}
  </main>
}

export function ExpeditionRoster({ honors, roster, inspect }: { honors: BattleHonor[]; roster: Hero[]; inspect: (id: string) => void }) {
  const [page, setPage] = useState(0)
  const mustered = new Set(honors.map(({ officer }) => officer.id))
  const officers = [...honors, ...roster.filter((officer) => !mustered.has(officer.id)).map((officer) => ({ officer, score: null }))]
  const pageSize = 9, pages = Math.ceil(officers.length / pageSize)
  const current = Math.min(page, pages - 1)
  return <section className="panel expedition-roster" aria-label="出征武将状态">
    <div className="panelhead"><h2>出征武将状态</h2>{pages > 1 && <div className="expedition-roster-pages">
      <button type="button" disabled={!current} onClick={() => setPage(current - 1)} aria-label="武将状态上页">上页</button>
      <span>{current + 1} / {pages}</span>
      <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="武将状态下页">下页</button>
    </div>}</div>
    <ul>{officers.slice(current * pageSize, (current + 1) * pageSize).map(({ officer, score }) => <li key={officer.id} data-campaign-officer={officer.id} data-rating={score ?? 'bench'}
      data-stamina={officer.stamina} data-injured={officer.injured} data-captured={!!officer.captured}>
      <button type="button" onClick={() => inspect(officer.id)} title={'查看' + officer.name + '的武将档案'}>
        <strong>{officer.name}<small>{score === null ? '未出战' : score.toFixed(1) + ' 分'}</small></strong>
        <span>{conditionText(officer)}{(officer.captured || officer.injured > 0) && ' · 体能 ' + officer.stamina + '%'}</span>
      </button>
    </li>)}</ul>
  </section>
}
