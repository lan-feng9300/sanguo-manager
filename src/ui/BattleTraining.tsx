import { useLayoutEffect, useRef, useState } from 'react'
import { fitForCamp, type Campaign } from '../core/campaign'
import { IRON_WALL_LEVELS, IRON_WALL_REQUIREMENTS, ironWallRank, ironWallReduction } from '../core/battleStats'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, type Ability } from '../core/officerAbilities'
import { heroStars, stars, type City } from '../core/model'
import { TEAM_LABELS } from '../core/opponentIntel'
import { CAMP_SEATS, RECOVERY_COST, REST_STAMINA, recoveryOutlook, trainingTier, type TrainingImpact, type TrainingResult } from '../core/trainingCamp'
import { TrainingYard } from './TrainingYard'
import { DRILL_NAMES } from '../render3d/drillMotion'
import { Icon } from './Art'
import { CampFace } from './CampFace'
import { ReservationWarning } from './Budget'
import { campDutyText, conditionText } from './Expedition'
import { playScaleTick, unlock } from '../audio/sfx'

function Gain({ label, before, after, digits = 1 }: { label: string; before: number; after: number; digits?: number }) {
  const format = (n: number) => n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const diff = Number(after.toFixed(digits)) - Number(before.toFixed(digits))
  return <span>{label} {format(before)} → <b>{format(after)}</b>
    {after > before && <em>{diff ? '+' + diff.toFixed(digits) : '增幅小于' + (digits ? '0.1' : '1')}</em>}</span>
}

function TeamGain({ ability, team }: { ability: Ability; team?: TrainingImpact }) {
  if (!team) return <span>未计入出战阵容，仅提升个人能力</span>
  return <>
    <Gain label={TEAM_LABELS[ability]} before={team.metricBefore} after={team.metricAfter} />
    <Gain label="综合战力" before={team.scoreBefore} after={team.scoreAfter} digits={0} />
  </>
}

export function TrainingReturns({ results }: { results: TrainingResult[] }) {
  const report = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    // The rest button is below the map and can leave the heading off screen.
    if (report.current && report.current.getBoundingClientRect().top < 0) window.scrollTo(0, 0)
  }, [results])
  if (!results.length) return null
  return <section ref={report} className="training-returns" aria-label="本旬特训成果" role="status">
    <strong>特训归队</strong>
    <div>{results.map(result => <div className="training-gains" key={result.officerId}>
      <strong>{result.name}</strong>
      <span>{ABILITY_LABELS[result.ability]} {result.before} → <b>{result.after}</b></span>
      <span>能力 {result.ratingBefore.toFixed(1)} → <b>{result.ratingAfter.toFixed(1)}</b></span>
      <TeamGain ability={result.ability} team={result.team} />
    </div>)}</div>
  </section>
}

export function BattleTraining({ campaign, origin, changed, back, initialOfficerId, roster: returnToRoster, audio, toggleAudio, home }: {
  audio: boolean; toggleAudio: () => void; home: () => void
  campaign: Campaign; origin?: City; changed: () => void; back: () => void; initialOfficerId?: string; roster?: (id: string) => void
}) {
  const roster = campaign.roster.filter((officer) => officer.army)
  const [id, setId] = useState(roster.find(h => h.id === initialOfficerId)?.id ?? roster[0]?.id ?? '')
  const [ability, setAbility] = useState<Ability>('protection')
  const officer = campaign.campOfficer(id)
  const fieldOfficer = officer?.army?.role !== 'strategist'
  const current = officer && fieldOfficer && campaign.combatAbilities(officer)
  const limits = officer && fieldOfficer && campaign.combatPotential(officer)
  const ironWall = officer && campaign.ironWallStatus(officer)
  const goal = IRON_WALL_REQUIREMENTS
  const round = campaign.nextTournamentRound
  const training = officer && current && campaign.trainingOutlook(officer, ability)
  const assigned = campaign.campAssignments.find(({ officerId }) => officerId === id)
  const impact = training && !assigned && training.gain > 0 && origin
    ? campaign.trainingPreview({ officerId: id, ability, before: training.current, after: training.expected }, origin, training.dueTurn)
    : undefined
  const recovery = officer && recoveryOutlook(officer, campaign.turn)
  const recoveryBlocked = officer && (campaign.campAvailability(officer, RECOVERY_COST) ??
    (!officer.injured && officer.stamina + REST_STAMINA >= 100 ? '普通休整一旬即可恢复' : undefined))
  const scheduleConflict = (returnTurn: number) => campaign.remainingTournamentRounds
    .filter((item) => item.turn >= campaign.turn && item.turn < returnTurn)
    .map((item) => item.name + '第 ' + item.turn + ' 旬').join('、')
  const projectedLevel = ironWall?.level && training && ability === 'protection' ? ironWallRank(training.expected) : undefined
  const nextWall = IRON_WALL_LEVELS.find((_, index) => index === ironWall?.level)
  const trainingConflict = training && scheduleConflict(training.dueTurn)
  const recoveryConflict = recovery && scheduleConflict(recovery.returnTurn)
  const planner = useRef<HTMLDivElement>(null)
  const [seatOrder, setSeatOrder] = useState(() => new Map(campaign.campAssignments.map((entry, i) => [entry.officerId, i])))
  const preferred = useRef<number | undefined>(undefined)
  const overview = () => window.scrollTo(0, 0)
  const arrange = (selected?: string, seat?: number) => {
    preferred.current = seat
    const next = selected ?? roster.find(h => !campaign.campAssignments.some(a => a.officerId === h.id) && h.army?.role !== 'strategist' && !h.captured && !h.injured)?.id
    if (next) {
      setId(next)
      const booked = campaign.campAssignments.find(a => a.officerId === next)
      if (booked?.kind === 'training') setAbility(booked.ability)
    }
    planner.current?.scrollIntoView({ block: 'start' })
  }
  useLayoutEffect(() => {
    if (initialOfficerId) arrange(id)
    else overview()
  }, [initialOfficerId])
  const update = (assigned: boolean | undefined) => {
    if (!assigned) return
    const other = campaign.campAssignments.find(a => a.officerId !== id)
    const slot = other ? 1 - (seatOrder.get(other.officerId) ?? 0) : preferred.current ?? 0
    setSeatOrder(new Map(campaign.campAssignments.map(a => [a.officerId, a.officerId === id ? slot : 1 - slot])))
    preferred.current = undefined
    playScaleTick(4)
    changed()
    overview()
  }
  return <main className="battle-training yard-page" onPointerDownCapture={unlock} onKeyDownCapture={unlock}>
    <header className="heading"><div className="yard-title"><span className="brand-seal">{campaign.dynasty?.lord[0] ?? '蜀'}</span><h1>训练营</h1><div><h2>{origin?.name ?? '军中'}校场</h2>
      <p>第 {campaign.turn} 旬 · {round ? `下轮第 ${round.turn} 旬 · ${round.name}对阵${round.city.commander}` : campaign.freePractice ? '自由演武 · 休整推进课程，换对手保留进度' : '当前无演武赛期'}</p></div></div>
      <div className="training-actions">
        <span><Icon name="coin" size={16} /> 库银 {campaign.silver.toLocaleString('zh-CN')}</span>
        <button type="button" onClick={toggleAudio} aria-label={audio ? '关闭音效' : '开启音效'}><Icon name={audio ? 'sound' : 'mute'} /></button>
        <button className="sub" onClick={() => arrange(id)}>训练与康复</button>
        {returnToRoster && <button type="button" className="sub" onClick={() => returnToRoster(id)}>返回武将营</button>}
        {campaign.freePractice && <button type="button" className="sub" onClick={() => {
          if (campaign.advanceTurn()) { changed(); overview() }
        }}>休整一旬</button>}
        <button type="button" className="sub" onClick={back}>返回中军大帐</button>
        <button type="button" className="sub" onClick={home}>返回天下</button>
      </div>
    </header>
    <div className="yard-overview">
      {campaign.freePractice && <TrainingReturns results={campaign.trainingResults} />}
      <TrainingYard g={campaign} audio={audio} arrange={arrange} order={seatOrder} />
    </div>
    <div className="training-grid" ref={planner}>
      <section className="panel training-roster" aria-label="将领名册">
        <div className="panelhead"><h2>将领名册</h2><small>可出战 {roster.filter((hero) => fitForCamp(hero, campaign.turn)).length} 人</small></div>
        <ul>{roster.map((hero) => {
          return <li key={hero.id}><button aria-pressed={hero.id === id} onClick={() => {
            setId(hero.id)
            const task = campaign.campAssignments.find(a => a.officerId === hero.id)
            if (task?.kind === 'training') setAbility(task.ability)
          }}>
            <strong>{hero.name}</strong><span>{campDutyText(hero, campaign.turn) ?? conditionText(hero)}</span>
          </button></li>
        })}</ul>
      </section>
      <section className="panel field-training" aria-label="训练与康复安排">
        <div className="panelhead"><h2>训练与康复</h2><button className="sub" onClick={overview}>返回校场</button><small>已用 {campaign.campSeatsUsed} / {CAMP_SEATS} 席 · 库银 {campaign.silver}</small></div>
        <div className="field-training-form">
          {officer && recovery && <>
            <div className="training-officer"><CampFace officer={officer} /><div><strong>{officer.name} · {officer.age} 岁 · {campaign.fieldSpecialty(officer) ?? '军师 · 谋略 ' + officer.attrs.谋略}</strong>
              <small>{officer.quality != null ? `固定品质 ${heroStars(officer)} 星 · 能力 ${officer.rating.toFixed(1)} · 潜力 ${officer.cap}` :
                `${heroStars(officer)} 星 · 评级 ${officer.rating.toFixed(1)} · 潜力 ${stars(officer.cap)} 星（${officer.cap}）`} · 体能 {officer.stamina}%{officer.injured ? ` · 伤期 ${officer.injured} 旬` : ''}</small></div></div>
            {officer.army?.role === 'strategist' && <p>军师可安排康复，五维特训仅向带兵武将开放。</p>}
            {current && limits && training && <>
              <fieldset className="training-abilities">
                <legend>定向特训 · 当前 / 个人上限</legend>
                {ABILITIES.map((key) => <label key={key} title={ABILITY_DETAILS[key]}>
                  <input type="radio" name="battle-ability" checked={key === ability} onChange={() => setAbility(key)} />
                  <span>{DRILL_NAMES[key]} · {ABILITY_LABELS[key]} <b data-training-ability={key}>{current[key]}</b> / {limits[key]}</span>
                </label>)}
              </fieldset>
              {!assigned && training.gain > 0 && <section className="training-forecast" aria-label="课程预报">
                <strong>{ABILITY_LABELS[ability]} {training.current} → {training.expected}</strong>
                <span> · {officer.quality == null ? '评级' : '能力'} {officer.rating.toFixed(1)} → {training.expectedRating.toFixed(1)}{officer.quality == null && `（${training.expectedStars} 星）`}</span>
                {training.expected < training.limit && training.expected === training.ceiling && trainingTier(training.expected) > training.tier && <span> · 结课后进入下一档课程</span>}
                {training.expected === training.limit && <span> · 个人上限</span>}
                <small>{ABILITY_DETAILS[ability]}
                  {projectedLevel && projectedLevel > (ironWall?.level ?? 0) && ` · 铁壁升至 ${projectedLevel} 级，减伤 ${ironWallReduction(projectedLevel)}%`}
                </small>
                <div className="training-gains">
                  <strong>预计归队</strong>
                  <TeamGain ability={ability} team={impact} />
                </div>
                {impact && <small>按{origin?.name}当前可调兵力与阵容估算，仅比较本次特训收益。留营期间暂不计入军力。</small>}
                {trainingConflict && !training.blocked && <small className="training-conflict">缺席 {trainingConflict}</small>}
              </section>}
              <div className="field-training-submit">
                <button className="gold" disabled={!!training.blocked} onClick={() => update(campaign.trainBattle(id, ability, origin))}>安排特训 · {training.cost} 银</button>
                <span>{!assigned && training.saved > 0 && campaign.dynasty?.lord + '省 ' + training.saved + ' 银 · '}{training.blocked ?? `${training.label} · 占 1 席 ${training.duration} 旬 · 第 ${training.dueTurn} 旬归队`}</span>
                {!training.blocked && <ReservationWarning g={campaign} cost={training.cost} />}
              </div>
            </>}
            <div className="field-training-submit training-recovery">
              <button className="sub" disabled={!!recoveryBlocked} onClick={() => update(campaign.recoverOfficer(id))}>安排康复 · {RECOVERY_COST} 银</button>
              <span>{recoveryBlocked ?? `预计第 ${recovery.returnTurn} 旬归队 · 体能 ${recovery.returnStamina}%`}</span>
              {!recoveryBlocked && <small>普通休整预计第 {campaign.turn + Math.max(1, officer.injured)} 旬归队 · 体能 {Math.min(100, officer.stamina + Math.max(1, officer.injured) * REST_STAMINA)}%</small>}
              {!recoveryBlocked && recoveryConflict && <small className="training-conflict">缺席 {recoveryConflict}</small>}
              {!recoveryBlocked && <ReservationWarning g={campaign} cost={RECOVERY_COST} />}
            </div>
            {ironWall && <p data-iron-wall={ironWall.kind === 'native' ? 'native' : ironWall.progress.learned ? 'learned' : 'training'}>
              <strong>铁壁死守</strong>{ironWall.level ? ` · ${ironWall.level} 级 · 兵力低于半数时短时减伤 ${ironWallReduction(ironWall.level)}%` :
                ironWall.kind === 'practice' &&
                ` · 防护 ${ironWall.protection} / ${goal.protection}。达标后累计护弓 ${ironWall.progress.coveredRounds} / ${goal.coveredRounds} 轮有效齐射，或承受冲击 ${ironWall.progress.impacts} / ${goal.impacts} 次。`}</p>}
            {nextWall && ironWall?.level && limits && limits.protection >= nextWall.protection &&
              <small>防护达到 {nextWall.protection} 时升至 {ironWall.level + 1} 级。</small>}
          </>}
          <div className="training-assignments" aria-live="polite">
            <strong>进行中的安排</strong>
            {campaign.campAssignments.length ? <ul>{campaign.campAssignments.map((entry) => {
              const hero = campaign.campOfficer(entry.officerId)!
              const outlook = entry.kind === 'recovery' ? recoveryOutlook(hero, entry.turn) : undefined
              const booked = entry.kind === 'training' && campaign.trainingOutlook(hero, entry.ability)
              const conflict = scheduleConflict(outlook?.returnTurn ?? entry.dueTurn)
              return <li key={entry.officerId}>{hero.name} · {entry.kind === 'training' ?
                <>{ABILITY_LABELS[entry.ability]}特训 · 已过 {campaign.turn - entry.turn}/{entry.dueTurn - entry.turn} 旬 · 第 {entry.dueTurn} 旬归队
                  {booked && ` · +${booked.gain} 至 ${booked.expected}` + (hero.quality == null ? ` · ${booked.expectedStars} 星` : '')} · 暂不计入军力</> :
                `康复 · 预计第 ${outlook!.returnTurn} 旬归队 · 体能 ${outlook!.returnStamina}%`}
                {' · 已付 ' + entry.cost + ' 银'}{conflict && <span className="training-conflict"> · 缺席 {conflict}</span>}</li>
            })}</ul> : <small> 训练与康复共用两席，留营期间无法出战。</small>}
          </div>
        </div>
      </section>
    </div>
  </main>
}
