import { useState } from 'react'
import { fitForCamp, type Campaign } from '../core/campaign'
import { IRON_WALL_LEVELS, IRON_WALL_REQUIREMENTS, ironWallRank, ironWallReduction } from '../core/battleStats'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, type Ability } from '../core/officerAbilities'
import { stars } from '../core/model'
import { CAMP_SEATS, RECOVERY_COST, REST_STAMINA, recoveryOutlook, trainingTier } from '../core/trainingCamp'
import { CampFace, campDutyText, conditionText } from './Expedition'
import { playScaleTick, unlock } from '../audio/sfx'

export function BattleTraining({ campaign, changed, back }: { campaign: Campaign; changed: () => void; back: () => void }) {
  const roster = campaign.roster.filter((officer) => officer.army)
  const [id, setId] = useState(roster[0]?.id ?? '')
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
  const update = (assigned: boolean | undefined) => {
    if (!assigned) return
    playScaleTick(4)
    changed()
  }
  return <main className="battle-training" onPointerDownCapture={unlock} onKeyDownCapture={unlock}>
    <header className="heading"><div><h1>训练营</h1>
      <p>第 {campaign.turn} 旬 · {round ? `下轮第 ${round.turn} 旬 · ${round.name}对阵${round.city.commander}` : '当前无演武赛期'}</p></div>
      <button className="sub" onClick={back}>返回中军大帐</button>
    </header>
    <div className="training-grid">
      <section className="panel training-roster" aria-label="将领名册">
        <div className="panelhead"><h2>将领名册</h2><small>可出战 {roster.filter((hero) => fitForCamp(hero, campaign.turn)).length} 人</small></div>
        <ul>{roster.map((hero) => {
          return <li key={hero.id}><button aria-pressed={hero.id === id} onClick={() => setId(hero.id)}>
            <strong>{hero.name}</strong><span>{campDutyText(hero, campaign.turn) ?? conditionText(hero)}</span>
          </button></li>
        })}</ul>
      </section>
      <section className="panel field-training" aria-label="训练与康复安排">
        <div className="panelhead"><h2>训练与康复</h2><small>已用 {campaign.campSeatsUsed} / {CAMP_SEATS} 席 · 库银 {campaign.silver}</small></div>
        <div className="field-training-form">
          {officer && recovery && <>
            <div className="training-officer"><CampFace officer={officer} /><div><strong>{officer.name} · {officer.age} 岁</strong>
              <small>{stars(officer.rating)} 星 · 评级 {officer.rating.toFixed(1)} · 潜力 {stars(officer.cap)} 星 · 体能 {officer.stamina}%{officer.injured ? ` · 伤期 ${officer.injured} 旬` : ''}</small></div></div>
            {current && limits && training && <>
              <fieldset className="training-abilities">
                <legend>定向特训 · 当前 / 个人上限</legend>
                {ABILITIES.map((key) => <label key={key} title={ABILITY_DETAILS[key]}>
                  <input type="radio" name="battle-ability" checked={key === ability} onChange={() => setAbility(key)} />
                  <span>{ABILITY_LABELS[key]} <b data-training-ability={key}>{current[key]}</b> / {limits[key]}</span>
                </label>)}
              </fieldset>
              <div className="field-training-submit">
                <button className="gold" disabled={!!training.blocked} onClick={() => update(campaign.trainBattle(id, ability))}>安排特训 · {training.cost} 银</button>
                <span>{training.blocked ?? `${training.label} · 占 1 席 ${training.duration} 旬 · 第 ${training.dueTurn} 旬归队`}</span>
              </div>
              {!assigned && training.gain > 0 && <section className="training-forecast" aria-label="课程预报">
                <strong>{ABILITY_LABELS[ability]} {training.current} → {training.expected}</strong>
                {training.expected === training.ceiling && trainingTier(training.expected) > training.tier && <span> · 结课后进入下一档</span>}
                {training.expected === training.limit && <span> · 个人上限</span>}
                <small>{ABILITY_DETAILS[ability]}
                  {projectedLevel && projectedLevel > (ironWall?.level ?? 0) && ` · 铁壁升至 ${projectedLevel} 级，减伤 ${ironWallReduction(projectedLevel)}%`}
                </small>
                {trainingConflict && !training.blocked && <small className="training-conflict">缺席 {trainingConflict}</small>}
              </section>}
            </>}
            <div className="field-training-submit training-recovery">
              <button className="sub" disabled={!!recoveryBlocked} onClick={() => update(campaign.recoverOfficer(id))}>安排康复 · {RECOVERY_COST} 银</button>
              <span>{recoveryBlocked ?? `预计第 ${recovery.returnTurn} 旬归队 · 体能 ${recovery.returnStamina}%`}</span>
              {!recoveryBlocked && <small>普通休整预计第 {campaign.turn + Math.max(1, officer.injured)} 旬归队 · 体能 {Math.min(100, officer.stamina + Math.max(1, officer.injured) * REST_STAMINA)}%</small>}
              {!recoveryBlocked && recoveryConflict && <small className="training-conflict">缺席 {recoveryConflict}</small>}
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
              const conflict = scheduleConflict(outlook?.returnTurn ?? entry.dueTurn)
              return <li key={entry.officerId}>{hero.name} · {entry.kind === 'training' ?
                <>{ABILITY_LABELS[entry.ability]}特训 · 已过 {campaign.turn - entry.turn}/{entry.dueTurn - entry.turn} 旬 · 第 {entry.dueTurn} 旬归队
                  {entry.gain !== undefined && ` · +${entry.gain}`}</> :
                `康复 · 预计第 ${outlook!.returnTurn} 旬归队 · 体能 ${outlook!.returnStamina}%`}
                {' · 已付 ' + entry.cost + ' 银'}{conflict && <span className="training-conflict"> · 缺席 {conflict}</span>}</li>
            })}</ul> : <small> 训练与康复共用两席，留营期间无法出战。</small>}
          </div>
        </div>
      </section>
    </div>
  </main>
}
