import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BATTLE_STEP, LANE_INFO } from '../core/threeLaneBattle'
import { CLIP_LIMIT, forOfficer } from '../core/clipShelf'
import type { CareerClip } from '../core/highlights'
import type { HighlightPlayer } from '../render3d/highlightPlayer'
import type { ArmyAssets } from '../render3d/unitAssets'
import { useClipShelf } from './highlightLibrary'
import { CampFace } from './CampFace'
import './careerHighlights.css'

function Playback({ clip, close, locked, toggle, warning }: {
  clip: CareerClip; close: () => void; locked: boolean; toggle: () => void; warning: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const player = useRef<HighlightPlayer | undefined>(undefined)
  const start = clip.samples[0].tick, end = clip.samples.at(-1)!.tick
  const [tick, setTick] = useState(start)
  const [state, setState] = useState<'loading' | 'playing' | 'paused' | 'ended' | 'error'>('loading')
  const who = clip.officers.find(o => o.id === clip.actor)!
  const other = clip.officers.find(o => o.id === clip.target)
  useEffect(() => {
    dialog.current?.showModal()
    let closed = false
    let assets: ArmyAssets | undefined
    const fail = () => { if (!closed) setState('error') }
    async function load() {
      const [{ HighlightPlayer }, { loadArmyAssets }] = await Promise.all([
        import('../render3d/highlightPlayer'), import('../render3d/unitAssets'),
      ])
      if (closed) return
      assets = await loadArmyAssets()
      if (closed) { assets.dispose(); return }
      player.current = new HighlightPlayer(host.current!, assets, clip, [...labels.current!.querySelectorAll('span')],
        (time, ended) => {
          setTick(time)
          if (ended) setState('ended')
        }, fail)
      setState('playing')
    }
    void load().catch(fail)
    return () => {
      closed = true
      player.current?.dispose()
      player.current = undefined
      assets?.dispose()
    }
  }, [clip])
  const replay = () => {
    player.current?.replay()
    setTick(start)
    setState('playing')
  }
  const pause = () => {
    if (state === 'playing') { player.current?.pause(); setState('paused') }
    else if (state === 'paused') { player.current?.play(); setState('playing') }
  }
  const moment = tick >= clip.tick
  const duration = (end - start) * BATTLE_STEP
  return createPortal(<dialog className="clip-dialog" ref={dialog} aria-label={who.name + '战场回放'} data-playback={state}
    onCancel={e => { e.preventDefault(); close() }} onKeyDown={e => {
      if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); pause() }
    }}>
    <header>
      <CampFace officer={who} />
      <div><strong>{who.name} · {clip.title}</strong>
        <small>第 {clip.turn} 旬 · {clip.city}之战 · {clip.won ? '胜' : '负'} · {LANE_INFO[clip.lane].label} · {clip.time.toFixed(2)} 秒</small></div>
      <button type="button" aria-pressed={locked} onClick={toggle}>{locked ? '★ 取消收藏' : '☆ 收藏'}</button>
      <button type="button" onClick={close}>退出回放</button>
    </header>
    <div className="clip-scene" ref={host}>
      {warning && <small role="status">{warning}</small>}
      <div ref={labels} className="clip-banners">
        {[who, other].map(unit => unit && <span hidden key={unit.id} data-side={unit.side}>{unit.name}</span>)}
      </div>
      {state === 'loading' ? <p>正在重现战场…</p> : state === 'error' ? <p>无法载入战场，请退出后重试</p> : <>
        <time>回放　{(tick * BATTLE_STEP).toFixed(2)} 秒</time>
        <p className={moment ? 'clip-impact' : ''}>{moment ? clip.caption :
          LANE_INFO[clip.lane].label + ' · ' + who.name + (other ? ' 与 ' + other.name : clip.title === '破营夺旗' ? ' · 逼近营门' : ' · ' + clip.title)}</p>
      </>}
    </div>
    <footer>
      <button type="button" onClick={pause} disabled={state !== 'playing' && state !== 'paused'}>
        {state === 'paused' ? '继续' : state === 'ended' ? '已播完' : '暂停'}</button>
      <button type="button" onClick={replay} disabled={state === 'loading' || state === 'error'}>重播</button>
      <div className="clip-timeline">
        <progress aria-label="回放进度" max={end - start} value={tick - start} />
        <i style={{ left: ((clip.tick - start) / (end - start) * 100) + '%' }} title={clip.title} />
      </div>
      <span>{((tick - start) * BATTLE_STEP).toFixed(1)} / {duration.toFixed(1)} 秒</span>
    </footer>
  </dialog>, document.body)
}

export function CareerHighlights({ owner, ids, recent = [], dynasty }: {
  owner?: string; ids?: string[]; recent?: CareerClip[]; dynasty: boolean
}) {
  const { shelf, warning, lock } = useClipShelf(dynasty)
  const [active, setActive] = useState<CareerClip>()
  const available = [...recent, ...shelf.entries.map(e => e.clip), ...shelf.overflow]
  const clips = owner ? forOfficer(shelf, owner).map(e => e.clip) :
    (ids ?? []).flatMap(id => available.find(c => c.id === id) ?? [])
  const locked = (clip: CareerClip) => !!shelf.entries.find(e => e.clip.id === clip.id)?.locked
  const toggle = (clip: CareerClip) => lock(clip, !locked(clip))
  return <section className={'film-list ' + (owner ? 'career-films' : 'battle-films')} aria-label={owner ? '生涯集锦' : '本场集锦'}>
    <div><strong>{owner ? '生涯集锦' : '本场集锦'}</strong>
      <small>{owner ? `${clips.length} / ${CLIP_LIMIT} · 收藏锁定，其余按最近出战保留` : '战场回放'}</small></div>
    {!clips.length && <small>{owner ? '尚无入选片段' : ids?.length ? '本机未找到回放' : '本场无入选片段'}</small>}
    {clips.map(clip => {
      const hero = clip.officers.find(o => o.id === clip.actor)!
      const full = shelf.overflow.some(c => c.id === clip.id) && forOfficer(shelf, clip.owner).every(e => e.locked)
      return <div key={clip.id} className="film-card" data-clip-id={clip.id}>
        <button type="button" className="film-open" aria-label={'回看' + hero.name + ' · ' + clip.title} title={clip.caption}
          onClick={() => setActive(clip)}>
          <CampFace officer={hero} />
          <span><b>▶ {owner ? clip.title : hero.name + ' · ' + clip.title}</b>
            <small>{owner && `第${clip.turn}旬 · ${clip.city} · ${clip.won ? '胜' : '负'} · `}
              {LANE_INFO[clip.lane].label} · {clip.time.toFixed(2)} 秒{full && ' · 收藏已满'}</small></span>
        </button>
        <button type="button" className="film-lock" aria-pressed={locked(clip)} title={locked(clip) ? '取消收藏' : '收藏'}
          aria-label={(locked(clip) ? '取消收藏' : '收藏') + hero.name + ' · ' + clip.title} onClick={() => toggle(clip)}>
          {locked(clip) ? '★' : '☆'}<small>{locked(clip) ? '已收藏' : '收藏'}</small></button>
      </div>
    })}
    {warning && <small role="status">{warning}</small>}
    {active && <Playback clip={active} close={() => setActive(undefined)} locked={locked(active)}
      toggle={() => toggle(active)} warning={warning} />}
  </section>
}
