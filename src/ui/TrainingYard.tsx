import { useEffect, useRef, useState } from 'react'
import type { Campaign } from '../core/campaign'
import { DRILL_NAMES, yardDrills, type Drill } from '../render3d/drillMotion'
import type { DrillYard } from '../render3d/drillYard'
import { ABILITY_LABELS } from '../core/officerAbilities'
import { CAMP_SEATS, recoveryOutlook } from '../core/trainingCamp'
import { yardAudio } from '../audio/yardAudio'
import { CampFace } from './CampFace'
import { Icon } from './Art'
import './trainingYard.css'

export function TrainingYard({ g, arrange, audio, order }: { g: Campaign; arrange: (id?: string, seat?: number) => void; audio: boolean; order: ReadonlyMap<string, number> }) {
  const [watch, setWatch] = useState<number | null>(null)
  const [paused, pause] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [failed, fail] = useState(false)
  const [visible, show] = useState(true)
  const [ready, start] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const yard = useRef<DrillYard | null>(null)
  const seats = Array.from({ length: CAMP_SEATS }, (_, i) =>
    g.campAssignments.find((entry, index) => (order.get(entry.officerId) ?? index) === i))
  const active: Drill[] = []
  seats.forEach((a, i) => {
    if (!a) return
    const hero = g.campOfficer(a.officerId)
    if (!hero) return
    active[i] = { name: hero.name, exercise: a.kind === 'training' ? a.ability : 'recovery',
      archer: hero.army?.role !== 'strategist' && hero.army?.arm === 'archer' }
  })
  const drills = yardDrills(active, null)
  const participants = seats.map(a => a?.officerId ?? '').join('/')
  useEffect(() => setWatch(null), [participants])
  const focus = watch !== null && watch < drills.length ? watch : null
  useEffect(() => {
    const el = host.current!
    let closed = false
    const lost = () => { fail(true); yard.current?.dispose(); yard.current = null }
    const check = () => show(!document.hidden && el.getBoundingClientRect().bottom > 0)
    const observer = new IntersectionObserver(([e]) => show(!document.hidden && e.isIntersecting))
    observer.observe(el)
    document.addEventListener('visibilitychange', check)
    el.addEventListener('webglcontextlost', lost, true)
    void import('../render3d/drillYard').then(({ DrillYard }) => {
      if (closed) return
      yard.current = new DrillYard(el, Array.from(el.querySelectorAll('.drill-tag')))
      start(true)
    }).catch(() => { if (!closed) lost() })
    return () => {
      closed = true
      observer.disconnect()
      el.removeEventListener('webglcontextlost', lost, true)
      document.removeEventListener('visibilitychange', check)
      yard.current?.dispose()
      yard.current = null
    }
  }, [])
  useEffect(() => {
    if (!yard.current) return
    yard.current.focus = focus
    yard.current.paused = paused
    yard.current.hidden = !visible
    yard.current.setDrills(drills)
  })
  const riding = (focus === null ? drills : [drills[focus]]).some(d => d.exercise === 'mobility')
  const quiet = focus !== null && drills[focus].exercise === 'recovery'
  useEffect(() => {
    if (ready && !failed && visible && audio && !paused) return yardAudio(riding, quiet)
  }, [ready, failed, visible, audio, paused, riding, quiet])
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setWatch(null) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  const observe = (i: number) => setWatch(focus === i ? null : i)
  return <section className="drill-view" aria-label="校场全景">
    <div className="drill-land" ref={host}>
      {drills.map((d, i) => <button key={i} type="button" className="drill-tag" data-seat={i} data-virtual={d.name?.endsWith('（虚拟）') || undefined}
        hidden={failed || focus !== null && focus !== i}
        aria-label={'观摩' + (d.name ?? '日常操练') + ' · ' + DRILL_NAMES[d.exercise]}
        onClick={() => observe(i)}>
        {d.name ? d.name + ' · ' + (d.exercise === 'recovery' ? '康复' : ABILITY_LABELS[d.exercise]) : '日常 · ' + DRILL_NAMES[d.exercise]}
      </button>)}
      <div className="drill-tool">
        {!failed && <button type="button" onClick={() => pause(!paused)}>{paused ? '继续操练' : '暂停画面'}</button>}
        {focus !== null && <button type="button" onClick={() => setWatch(null)}>返回全景</button>}
        {failed && <span>当前设备使用静态校场</span>}
      </div>
    </div>
    <div className="yard-seats">
      {Array.from({ length: CAMP_SEATS }, (_, i) => {
        const entry = seats[i], drill = drills[i]
        const hero = entry && g.campOfficer(entry.officerId)
        if (!entry || !hero) return <button key={i} className="yard-seat yard-open" onClick={() => arrange(undefined, i)}>
          <span className="yard-add"><Icon name="plus" size={24} /></span><span><strong>第 {i + 1} 席 · 空闲</strong>
          <small>当前为日常操练，不消耗库银</small></span><b>安排训练 <Icon name="next" size={14} /></b></button>
        const due = entry.kind === 'training' ? entry.dueTurn : recoveryOutlook(hero, entry.turn).returnTurn
        const booked = entry.kind === 'training' ? g.trainingOutlook(hero, entry.ability) : undefined
        const missed = g.remainingTournamentRounds.filter(r => r.turn >= g.turn && r.turn < due).map(r => r.name)
        return <div key={i} className="yard-seat" data-watching={focus === i}>
          <button className="yard-info" onClick={() => arrange(hero.id)}>
            <CampFace officer={hero} />
            <span><strong>{hero.name}　{DRILL_NAMES[drill.exercise]}</strong>
              {hero.quality != null && <small>品质 ★{hero.quality}　能力 {hero.rating.toFixed(1)} / 潜力 {hero.cap}</small>}
              <small>已过 {g.turn - entry.turn}/{entry.dueTurn - entry.turn} 旬　预计第 {due} 旬归队</small>
              <small>{booked && entry.kind === 'training' ? ABILITY_LABELS[entry.ability] + ' ' + booked.current + ' → ' + booked.expected : '康复休养'}
                {!!missed.length && <em>　缺席{missed.join('、')}</em>}</small></span>
          </button>
          <button className="yard-watch" onClick={() => failed ? arrange(hero.id) : observe(i)}>
            {failed ? '详情' : focus === i ? '全景' : '观摩'}</button>
        </div>
      })}
    </div>
  </section>
}
