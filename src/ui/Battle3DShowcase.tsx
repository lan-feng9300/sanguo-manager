import { useEffect, useReducer, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  BATTLE_STEP, LANES, LANE_INFO, ROSTER, STANCES, THREE_LANE_RULES, holdsLine, officerTier,
  type Arm, type Lane, type Side, type Spell, type Squad, type Stance, type ThreeLaneBattle,
} from '../core/threeLaneBattle'
import { unlock } from '../audio/sfx'
import { battleClock as clock, scoreLabels } from '../core/battleDecision'
import { BattleExplanation } from './BattleExplanation'
import type { BattleController, Command, SkillCall } from '../render3d/battle3dController'
import type { Stage } from '../render3d/stage'
import { loadArmyAssets, type ArmyAssets } from '../render3d/unitAssets'
import { officerPortrait } from '../render3d/officerPortraits'
import './battle3d.css'

const DESCRIPTIONS: Record<Stance, string> = {
  guard: '原地固守，减伤 25%，降低体能消耗',
  push: '均衡推进，稳步接战',
  attack: '伤害 +25%，移速 +15%，体能消耗翻倍',
}
const TERRAIN_DETAILS: Record<Lane, string> = {
  top: '步兵、重盾与长枪防御 +15%，骑兵移速与冲锋伤害 -20%',
  mid: '宽阔主道，标准正面交锋',
  bot: '轻骑移速 +20%，轻骑突击伤害与士气打击 +25%',
}
const INITIAL_RESERVES = ROSTER.filter((s) => s.reserve !== undefined)
const TOTAL_STRENGTH = Object.fromEntries((['shu', 'wei'] as const).map((side) =>
  [side, ROSTER.filter((s) => s.side === side).reduce((total, s) => total + s.maxTroops, 0)],
)) as Record<Side, number>
const initialOrders = { top: 'guard', mid: 'push', bot: 'attack' } as const
const pct = (value: number) => Math.max(0, Math.min(100, value)) + '%'
const fallbackArt = (assets: ArmyAssets | undefined, officer: Pick<Squad, 'id' | 'arm'>) =>
  assets?.sprite(officer.id === 'jiang-wei' ? 'spear' : officer.arm).image

function PortraitArt({ name, src, fallback }: { name: string; src?: string; fallback?: string }) {
  const [failed, setFailed] = useState<string[]>([])
  const image = [src, fallback].find((url) => url && !failed.includes(url))
  return image ? (
    <img
      className={'b3-art' + (image === fallback ? ' b3-art-unit' : '')}
      src={image}
      alt=""
      draggable={false}
      onError={() => setFailed((v) => [...v, image])}
    />
  ) : <span className="b3-art-crest" aria-hidden="true">{name[0]}</span>
}

function Strength({ game, revealEnemy }: { game?: ThreeLaneBattle; revealEnemy: boolean }) {
  const pursuit = game?.winner ? null : game?.pursuit
  const warning = game?.takingOrders && game.ambush && game.tick < game.ambush.endTick ? game.ambush : null
  const forces = game && { shu: game.forceBalance('shu'), wei: game.forceBalance('wei') }
  const relief = game?.reliefWindow
  const limit = THREE_LANE_RULES.duration.limit
  const lateScores = forces && game?.takingOrders && game.elapsed >= limit - 8 && scoreLabels(forces.shu.score, forces.wei.score)
  const recent = game?.takingOrders ? game.facts.filter((fact) => game.elapsed - fact.time <= 4.5) : []
  const actions = recent.filter(({ kind }) => kind === 'flank' || kind === 'hold' || kind === 'halt')
  const signals: { fact: (typeof recent)[number]; actors: string[] }[] = []
  for (const fact of actions) {
    const sameOrder = fact.kind === 'halt' && signals.find(({ fact: first }) =>
      first.kind === 'halt' && first.time === fact.time && first.lane === fact.lane)
    if (sameOrder) sameOrder.actors.push(fact.actor)
    else if (signals.length < 2) signals.push({ fact, actors: [fact.actor] })
  }
  const condition = recent.filter((fact) => !actions.includes(fact)).at(-1)
  if (condition && signals.length < 2) signals.push({ fact: condition, actors: [condition.actor] })
  return (
    <div className="b3-score" data-battle-hud>
      <div className="b3-tug">
        <strong className="b3-shu">蜀军</strong>
        <div className="b3-tug-track">
          {(['shu', 'wei'] as const).map((side) => {
            const full = game?.initialStrength[side] ?? TOTAL_STRENGTH[side]
            const troops = forces?.[side].troops ?? full
            const count = side === 'shu' || revealEnemy ? forces?.[side].fieldCount : undefined
            const limit = side === 'shu' ? THREE_LANE_RULES.frontlineLimit : game?.enemyFrontlineLimit
            const fielded = count === undefined ? '' : '在阵 ' + (limit === undefined ? count : `${count}/${limit}`) + ' 队'
            const strength = '总余兵 ' + troops + (fielded ? '，' + fielded : '')
            return (
              <div key={side} className={'b3-tug-half ' + side}
                role="meter" aria-label={(game?.sideName(side) ?? (side === 'shu' ? '蜀' : '魏')) + '军兵力'} aria-valuemin={0} aria-valuemax={full} aria-valuenow={troops}
                aria-valuetext={strength}
                title={'总余兵 ' + troops.toLocaleString() + ' / 开战 ' + full.toLocaleString() + '（含后营）'}>
                <i style={{ width: pct(full ? troops / full * 100 : 0) }} />
                <span>余兵 {troops.toLocaleString()}{fielded && ' · ' + fielded}</span>
              </div>
            )
          })}
          <i className="b3-divider" />
        </div>
        <strong className="b3-wei">{game?.enemyName ?? '魏'}军</strong>
      </div>
      <div className="b3-overview">
        {!pursuit && <time aria-label="战斗计时" data-elapsed={game?.elapsed ?? 0}>{clock(game?.elapsed ?? 0)}</time>}
        {warning && game && <p className="b3-ambush-status" role="status" data-enemy-warning>
          敌营急报 · 敌骑将袭{LANE_INFO[warning.lane].label}<span>{Math.ceil((warning.endTick - game.tick) * BATTLE_STEP)} 秒</span>
        </p>}
        {relief && <p className="b3-relief-status" role="status">前线无人 · 还可下令 {relief.seconds} 秒<br />可派{relief.names.join('、')}接应</p>}
        {lateScores && game && <p className="b3-limit-status">距时限 {Math.ceil(limit - game.elapsed)} 秒 · 当前裁决分<br />
          蜀 {lateScores.shu} ／ {game.enemyName} {lateScores.wei}</p>}
        {pursuit && game && <p className="b3-pursuit-status" role="timer" data-pursuer={pursuit.side}>
          {pursuit.side === 'shu' ? '胜局已定，追击争取俘将' : '我军退败，' + game.enemyName + '军正在追击'} · 剩余 {Math.ceil((pursuit.endTick - game.tick) * BATTLE_STEP)} 秒
        </p>}
        {revealEnemy && <div className="b3-advantages" aria-label="三路战线优势">
          {LANES.map((lane) => {
            const situation = game?.laneSituation(lane)
            const score = (situation?.advantage ?? 0.5) * 100
            const label = LANE_INFO[lane].label
            const status = !situation?.occupied ? '无人交锋' : situation.transfer ? '援' + LANE_INFO[situation.transfer].label : ''
            const edge = score > 57 ? '占优' : score < 43 ? '吃紧' : '均势'
            return (
              <div key={lane} title={label + ' · ' + (status || '蜀军优势 ' + Math.round(score) + '%')}>
                <span>{label}</span>
                {status ? <small>{status}</small> : <>
                  {game?.managed && <small data-lane-edge={lane} data-edge={edge}><i aria-hidden="true" />{edge}</small>}
                  <div role="meter" aria-label={label + '蜀军优势'} aria-valuenow={Math.round(score)}><i style={{ width: pct(score) }} /></div>
                </>}
              </div>
            )
          })}
        </div>}
      </div>
      {signals.map(({ fact, actors }) => <p key={fact.time + '/' + fact.kind + '/' + fact.actor + '/' + fact.target}
        className="b3-field-fact" data-field-signal={fact.kind} data-signal-actor={fact.actor} data-signal-actors={actors.join(' ')}>
        {actors.length === 1 ? fact.text : LANE_INFO[fact.lane].label + actors.map((id) => game?.unit(id)?.name).join('、') + '奉固守令，压住追击'}
      </p>)}
    </div>
  )
}

const shieldGlyph = 'M12 3 20 6v5c0 4.5-3.5 7.7-8 10-4.5-2.3-8-5.5-8-10V6z M12 6v11 M7 9l5-2 5 2'
const horseGlyph = 'M5 20h14c-1.5-2-2-4.2-1.5-7.6.5-3.8-1.3-6.4-4.6-7.6L10.7 2l-.5 3-2 .9L4 12.5l1.9 2.2 5.2-2.1c-.6 3.3-3.3 5-6.1 7.4z M9.2 8.5l1-.5'
const armGlyphs: Record<Arm, string> = {
  shield: shieldGlyph, infantry: shieldGlyph, spear: 'M5 20 16 7 M13.4 7.8 20 3l-3.2 7.3z M5 16.5l3 2.5',
  archer: 'M5 4c10 0 15 6 15 15L5 4zm0 15L17 7m-4 .3 4.6-.9-.9 4.7',
  lightCavalry: horseGlyph, spearCavalry: horseGlyph,
}

function UnitPlate({ squad, fallback, active, aimingSpell, aimed, open, call, select, retreat, attach }: {
  squad: Squad
  fallback?: string
  active: boolean
  aimingSpell: boolean
  aimed: boolean
  open: boolean
  call?: SkillCall
  select: () => void
  retreat: () => void
  attach: (element: HTMLDivElement | null) => void
}) {
  const canRecall = active && squad.side === 'shu' && (holdsLine(squad) || squad.state === 'raiding')
  const tier = officerTier(squad)
  const small = tier === 'line' || tier === 'prospect'
  const danger = canRecall && squad.dangerUntil !== undefined
  const retreating = squad.state === 'retreating' || squad.state === 'routed'
  const stamina = Math.floor(squad.stamina)
  const troops = Math.ceil(squad.troops)
  const morale = Math.floor(squad.morale)
  const grade = '★' + squad.stars + (tier === 'prospect' ? '→' + squad.potentialStars + ' · ' + squad.age + '岁' : '')
  const details = squad.name + ' ' + grade + '｜兵力 ' + troops + '｜士气 ' + morale + '｜体能 ' + stamina
  const style = {
    '--troops': pct(100 * squad.troops / squad.maxTroops),
    '--morale': pct(squad.morale),
    '--stamina': pct(squad.stamina),
  } as CSSProperties
  const vitals = <span className="b3-vitals" aria-hidden="true">
    <i className="b3-troops" />{!small && <i className="b3-morale" />}<i className={stamina < 30 ? 'b3-stamina b3-fatigue' : 'b3-stamina'} />
  </span>
  const insignia = small ? <>
    <span className="b3-arm-badge" aria-hidden="true"><svg viewBox="0 0 24 24">
      <path d={armGlyphs[squad.arm]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg></span>
    {vitals}
  </> : (
    <>
      <span className="b3-portrait" data-officer-art={squad.identity ?? squad.id}>
        {['dian-wei', 'wei-yan', 'chen-dao', 'jiang-wei'].includes(squad.identity ?? squad.id)
          ? <span className="b3-officer-atlas" aria-hidden="true" />
          : <PortraitArt name={squad.name} src={officerPortrait(squad.identity ?? squad.id)} fallback={fallback} />}
        <small className="b3-grade">{grade}</small>
      </span>
      <span className="b3-unit-details">
        <strong>{squad.name}{danger && <small className="b3-danger-label">危殆</small>}{squad.state === 'marching' && <small>驰援</small>}{squad.state === 'raiding' && <small>密道</small>}{retreating && <small>{squad.state === 'routed' ? '溃退' : '归营'}</small>}</strong>
        {vitals}
      </span>
    </>
  )
  return (
    <div className={'b3-unit ' + squad.side + (aimed || open ? ' b3-unit-open' : '') + (aimed ? ' b3-unit-aimed' : '') +
      (retreating ? ' b3-unit-returning' : '') + (squad.state === 'marching' ? ' b3-unit-marching' : '') +
      (squad.flank ? ' b3-unit-flanking' : '') + (danger ? ' b3-unit-danger' : '')}
      ref={attach} style={style} data-frontline={canRecall ? squad.id : undefined} data-unit={squad.id} data-unit-state={squad.state}
      data-stars={squad.stars} data-tier={tier} data-core={tier === 'legend' || undefined}
      data-unit-action={squad.flank ? 'flank' : squad.holdingFor ? 'cover' : undefined} data-unit-danger={danger || undefined}>
      <div className="b3-unit-anchor">
        {call && tier === 'legend' && <span key={call.key} className="b3-skill-call" data-skill={call.skill}>{call.title}！</span>}
        {canRecall || aimingSpell
          ? <button className="b3-unit-badge" type="button" title={details} aria-label={details} aria-expanded={canRecall && !aimingSpell ? open : undefined} onClick={select}>{insignia}</button>
          : <span className="b3-unit-badge" title={details}>{insignia}</span>}
        {canRecall && (
          <button className="b3-recall" type="button" aria-label={'鸣金撤防 ' + squad.name} title="鸣金撤防"
            onClick={retreat}>
            <i aria-hidden="true" />
          </button>
        )}
      </div>
      <i className="b3-leader" aria-hidden="true" hidden />
    </div>
  )
}

export function Battle3DShowcase({ initialBattle, autoOpening = false, onComplete, onExit, onReplay }: {
  initialBattle?: ThreeLaneBattle
  autoOpening?: boolean
  onComplete?: () => void
  onExit?: () => void
  onReplay?: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const controller = useRef<BattleController | null>(null)
  const pictorial = useRef<ArmyAssets | undefined>(undefined)
  const plates = useRef(new Map<string, HTMLDivElement>())
  const terrainLabels = useRef(new Map<Lane, HTMLButtonElement>())
  const raidEntrances = useRef(new Map<'top' | 'bot', HTMLButtonElement>())
  const [, refresh] = useReducer((v) => v + 1, 0)
  const [error, setError] = useState('')
  const [openUnit, setOpenUnit] = useState<string | null>(null)

  useEffect(() => {
    let closed = false
    let stage: Stage | undefined
    let assets: ArmyAssets | undefined
    const title = document.title
    document.title = (initialBattle?.city ?? '宛城') + '之战 · 阵前会战'
    async function init() {
      try {
        const [{ Stage }, { BattleController }] = await Promise.all([
          import('../render3d/stage'), import('../render3d/battle3dController'),
        ])
        if (closed) return
        assets = await loadArmyAssets()
        if (closed) {
          assets.dispose()
          return
        }
        stage = new Stage(host.current!, assets.terrain, assets.woodland)
        pictorial.current = assets
        controller.current = new BattleController(stage, assets, refresh, plates.current, terrainLabels.current, initialBattle, autoOpening, raidEntrances.current)
        refresh()
      } catch (failure) {
        if (!closed) {
          stage?.dispose()
          assets?.dispose()
          stage = assets = undefined
          setError('战场加载失败 · ' + (failure instanceof Error ? failure.message : String(failure)))
        }
      }
    }
    void init()
    return () => {
      closed = true
      controller.current?.dispose()
      controller.current = null
      stage?.dispose()
      assets?.dispose()
      pictorial.current = undefined
      document.title = title
    }
  }, [initialBattle, autoOpening])

  const ctrl = controller.current
  const game = ctrl?.game
  const active = !!ctrl?.started && !!game?.takingOrders
  const strategy = Math.floor(game?.strategy ?? THREE_LANE_RULES.strategy.initial)
  const selection = ctrl?.selected
  const orders = game?.orders ?? initialOrders
  const start = (e: PointerEvent<HTMLButtonElement>, command: Command) => {
    if (e.button !== 0) return
    ctrl?.begin(e.nativeEvent, command)
  }
  const reset = () => {
    setOpenUnit(null)
    ctrl?.reset()
  }
  const recall = (id: string) => {
    setOpenUnit(null)
    ctrl?.withdraw(id)
  }

  const phase = !ctrl?.started ? (ctrl && autoOpening ? 'opening' : 'ready') : game?.winner ? 'finished' : game?.pursuit ? 'pursuit' : 'battle'
  const revealEnemy = !initialBattle || !!ctrl?.started
  const eye = ctrl?.eye
  const eyeOfficer = game?.unit(eye?.unitId)
  const eyePortrait = eyeOfficer ? officerPortrait(eyeOfficer.identity ?? eyeOfficer.id) : undefined
  const advisor = game?.advisor ?? initialBattle?.advisor ?? { id: 'liang', name: '诸葛亮' }
  return (
    <main className={'b3-shell' + (selection ? ' b3-is-aiming' : '')} data-battle-ready={!!game}
      data-aiming-spell={selection?.kind === 'spell' ? selection.spell : undefined}
      data-battle-phase={phase}
      onPointerDownCapture={() => ctrl ? ctrl.wake() : unlock()}
      onKeyDownCapture={() => ctrl ? ctrl.wake() : unlock()}>
      <div ref={host} className="b3-world" aria-label="三路战场" />
      <div className="b3-light" aria-hidden="true" />

      <div className="b3-terrain-labels">
        {LANES.map((lane) => (
          <button key={lane} type="button" data-terrain-lane={lane}
            ref={(element) => { if (element) terrainLabels.current.set(lane, element); else terrainLabels.current.delete(lane) }}
            className="b3-terrain-label" tabIndex={selection?.kind === 'reserve' ? 0 : -1}
            aria-disabled={selection?.kind !== 'reserve'} title={TERRAIN_DETAILS[lane]}
            onClick={() => ctrl?.settleLane(lane)}>
            {LANE_INFO[lane].label}<small>{LANE_INFO[lane].terrain}</small>
          </button>
        ))}
        {ctrl?.canChooseRaid && (['top', 'bot'] as const).map((lane) => (
          <button key={lane} type="button" data-raid-entrance={lane}
            ref={(element) => { if (element) raidEntrances.current.set(lane, element); else raidEntrances.current.delete(lane) }}
            className="b3-terrain-label b3-raid-entrance" aria-label={LANE_INFO[lane].label + '密道入口'}
            onClick={() => ctrl.settleRaid(lane)}>
            {LANE_INFO[lane].label}密道<small>奇袭</small>
          </button>
        ))}
      </div>

      <div className="b3-plates">
        {game?.squads.filter((s) => (s.side === 'shu' || revealEnemy) &&
          (holdsLine(s) || s.state === 'raiding' || s.state === 'marching' || s.state === 'retreating' || s.state === 'routed')).map((s) => (
          <UnitPlate key={s.id} squad={s} active={active} aimingSpell={selection?.kind === 'spell'} fallback={fallbackArt(pictorial.current, s)}
            call={ctrl?.calls.find((c) => c.unitId === s.id)}
            aimed={s.id === ctrl?.targetId} open={s.id === openUnit && active}
            select={() => {
              if (!ctrl?.castOnUnit(s) && s.side === 'shu') setOpenUnit((id) => id === s.id ? null : s.id)
            }}
            retreat={() => recall(s.id)}
            attach={(element) => { if (element) plates.current.set(s.id, element); else plates.current.delete(s.id) }} />
        ))}
      </div>

      <aside className="b3-eyes" aria-label="七星名将绝活">
        {eye && (
          <div className={'b3-eye ' + eye.side} key={eye.key} data-hero={eye.unitId} data-skill={eye.skill}>
            <span className="b3-eye-crop">{eyePortrait ? <img src={eyePortrait} alt="" /> : <PortraitArt name={eye.name}
              fallback={eyeOfficer && fallbackArt(pictorial.current, eyeOfficer)} />}</span>
            <span className="b3-eye-legend"><small>★7 {eye.name}</small><strong>{eye.title}</strong></span>
          </div>
        )}
      </aside>
      {ctrl?.stamp && <div key={ctrl.stamp.key} className="b3-capture-stamp" role="status">
        阵前生擒 <span>·</span> {ctrl.stamp.names.join('、')}
      </div>}

      <header className="b3-header">
        <div className="b3-heading" data-battle-hud>
          <h1>{game?.city ?? initialBattle?.city ?? '宛城'}之战<span> · </span>阵前会战</h1>
          {ctrl && !ctrl.started && !autoOpening && onExit && <button className="b3-edit-formation" type="button" onClick={onExit}>调整阵型</button>}
          {!initialBattle && <details className="b3-debug">
            <summary aria-label="演武调试" title="演武调试">⋯</summary>
            <div>
              <button type="button" disabled={!game} onClick={reset}>重开演武</button>
              <button type="button" disabled={!active} onClick={() => ctrl?.fillStrategy()}>补满计谋</button>
              <button type="button" disabled={!active} aria-pressed={game?.fatigueTest ?? false} onClick={() => ctrl?.toggleFatigue()}>加速体能测试</button>
              {onExit ? <button type="button" onClick={onExit}>返回沙盘</button> : <a href="/">返回沙盘</a>}
            </div>
          </details>}
        </div>
        <Strength game={game ?? initialBattle} revealEnemy={revealEnemy} />
        <div className="b3-speed" data-battle-hud role="group" aria-label="战斗倍速">
          {ctrl && !ctrl.started ? (
            autoOpening ? <span className="b3-opening" role="timer" data-opening-routes={game?.openingRoutes.length}>战前布阵 · {ctrl.openingRemaining.toFixed(1)} 秒</span>
              : <button type="button" className="b3-start" onClick={() => ctrl.start()}>鸣鼓开战</button>
          ) : ([1, 1.5] as const).map((speed) => (
            <button type="button" key={speed} disabled={!game} aria-pressed={(ctrl?.speed ?? 1) === speed}
              onClick={() => ctrl?.setSpeed(speed)}>{speed}×</button>
          ))}
        </div>
      </header>

      {error || !game ? <div className="b3-center-status" role={error ? 'alert' : 'status'}>
        {error || '三军正在列阵'}{error && onExit && <button type="button" onClick={onExit}>返回中军大帐</button>}
      </div> : null}
      {game?.winner && (
        <section className="b3-result" role="status" data-battle-hud>
          <div>
            <strong>{game.sideName(game.winner)}军得胜</strong>
            {game.decision && <BattleExplanation decision={game.decision} captures={game.pursuit?.captures} />}
          </div>
          <div className="b3-result-actions">
            <button type="button" onClick={onComplete ?? reset}>{onComplete ? '战后论功' : '再演一局'}</button>
            {onReplay && <button type="button" onClick={onReplay}>再选对手</button>}
          </div>
        </section>
      )}
      {ctrl?.hint && <div className="b3-hint" role="status">{ctrl.hint}</div>}
      <ol className="b3-reports" aria-label="实时军情" aria-live="polite" aria-relevant="additions">
        {revealEnemy && game?.reports.slice(-3).map((report) => (
          <li key={report.id}><time>[{clock(report.time)}]</time><span>{report.text}</span></li>
        ))}
      </ol>

      <footer className="b3-deck" data-battle-hud>
        <section className="b3-panel b3-orders" aria-label="三路军令">
          <h2><span>三路军令</span></h2>
          <div className="b3-order-grid">
            {LANES.map((lane) => (
              <div className="b3-order-row" key={lane} role="group" aria-label={LANE_INFO[lane].label}>
                <span title={TERRAIN_DETAILS[lane]}>{LANE_INFO[lane].label}</span>
                {(Object.keys(STANCES) as Stance[]).map((order) => (
                  <button type="button" key={order} data-order={order} disabled={!active}
                    title={DESCRIPTIONS[order]} aria-pressed={orders[lane] === order}
                    onClick={() => ctrl?.setOrder(lane, order)}>{STANCES[order].label}</button>
                ))}
              </div>
            ))}
          </div>
        </section>

        <section className="b3-rear" aria-label="后营预备队">
          <h2>后营预备队</h2>
          <div className="b3-reserve-cards">
            {INITIAL_RESERVES.map((fallback, i) => {
              const initial = game?.unit(game.formation.reserves[i]) ?? initialBattle?.unit(initialBattle.formation.reserves[i]) ?? fallback
              const seat = game?.seats[i]
              const assigned = (game ?? initialBattle)?.reserveInSeat(i)
              const returning = assigned?.state === 'retreating' || assigned?.state === 'routed'
              const occupant = returning && seat?.sentId && !assigned.casualty ? undefined : assigned
              const s = occupant ?? game?.unit(seat?.sentId) ?? initial
              const stamina = Math.floor(occupant?.stamina ?? 100)
              const ready = !!active && occupant?.state === 'reserve' && stamina === 100
              const selected = selection?.kind === 'reserve' && selection.seat === i && selection.unitId === s.id
              const resting = occupant?.state === 'resting'
              const status = assigned?.casualty ? (assigned.casualty === 'injured' ? '重伤' : '被俘') : !seat || ready ? '满体能 · 待命 100%' :
                resting ? '休整中 · 体能 ' + stamina + '%' :
                  occupant?.state === 'retreating' || occupant?.state === 'routed' ? '归营中 · 体能 ' + stamina + '%' :
                    occupant?.state === 'captured' ? '被俘' : occupant?.state === 'reserve' ? '满体能 · 待命 100%' : '已出战'
              return (
                <button key={i} type="button" className={'b3-reserve-card' + (status === '已出战' ? ' b3-sent' : '')}
                  aria-label={s.name + ' ' + status} aria-pressed={selected} disabled={!ready} data-reserve-seat={i} data-reserve-officer={s.id}
                  onPointerDown={(event) => start(event, { kind: 'reserve', seat: i, unitId: s.id })}
                  onClick={(event) => { if (!event.detail) ctrl?.toggle({ kind: 'reserve', seat: i, unitId: s.id }) }}>
                  <span className="b3-card-art" data-officer={s.id}>
                    <PortraitArt key={s.id} name={s.name} src={officerPortrait('identity' in s ? s.identity ?? s.id : s.id)} fallback={fallbackArt(pictorial.current, s)} />
                  </span>
                  <span className="b3-card-corner" aria-hidden="true" />
                  {s.role === 'assassin' && <span className="b3-raider">奇兵</span>}
                  <span className="b3-reserve-text"><strong>{s.name}</strong><small>{status.includes('%') ? status :
                    status + ' · ' + Math.floor(game?.unit(s.id)?.stamina ?? 100) + '%'}</small></span>
                  {resting && <span className="b3-recovery" aria-hidden="true"><i style={{ width: pct(stamina) }} /></span>}
                </button>
              )
            })}
          </div>
        </section>

        <section className="b3-panel b3-strategy" aria-label="军师锦囊">
          <h2><span>军师锦囊</span></h2>
          <div className="b3-strategy-grid">
            <div className="b3-advisor">
              <div className="b3-advisor-face"><PortraitArt name={advisor.name} src={officerPortrait(advisor.id)} /></div>
              <strong>{advisor.name}</strong>
              <div className="b3-strategy-meter" role="meter" aria-label="计谋值" aria-valuemin={0} aria-valuemax={100} aria-valuenow={strategy}>
                <i style={{ width: pct(strategy) }} />
              </div>
              <small>计谋值 {strategy} / 100</small>
            </div>
            {(['fire', 'fog'] as const).map((spell: Spell) => {
              const cost = THREE_LANE_RULES.strategy[spell].cost
              const title = spell === 'fire' ? '火墙' : '迷雾'
              const selected = selection?.kind === 'spell' && selection.spell === spell
              return (
                <button key={spell} type="button" className={'b3-tactic ' + spell} aria-label={title + ' 消耗 ' + cost}
                  aria-pressed={selected} disabled={!ctrl?.started || !game?.canCast(spell)}
                  title={'点选后点击落点，或拖至战场 · ' + (spell === 'fire' ? '1.2 秒后起火，灼烧 7 秒' : '1 秒后起雾，降低敌军箭矢命中并削弱冲锋')}
                  onPointerDown={(event) => start(event, { kind: 'spell', spell })}
                  onClick={(event) => { if (!event.detail) ctrl?.toggle({ kind: 'spell', spell }) }}>
                  <span className="b3-tactic-art" aria-hidden="true"><i /><i /><i /></span>
                  <span className="b3-tactic-label"><strong>{title}</strong><small>{selected ? '请选择落点' : '消耗 ' + cost}</small></span>
                </button>
              )
            })}
          </div>
        </section>
      </footer>
    </main>
  )
}
