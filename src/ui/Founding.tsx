import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { playScaleTick, unlock } from '../audio/sfx'
import { Campaign } from '../core/campaign'
import { LORDS, openingDraw, type Lord } from '../core/dynasty'
import { REHEARSAL_CAMP_URL } from '../core/rehearsalOpponents'
import { Icon } from './Art'
import { readDraft, saveDraft, type OpeningDraft } from './campaignSaves'
import { TalentCard } from './TalentCard'
import './founding.css'

export function Founding({ previous, classic, resume, original, start }: {
  previous?: Campaign; classic?: Campaign; resume: () => void; original: () => void; start: (g: Campaign) => void
}) {
  const [draft, setDraft] = useState(readDraft)
  const [saved, setSaved] = useState(true)
  const confirm = useRef<HTMLDialogElement>(null)
  const { seed, lord, choice } = draft
  const candidates = useMemo(() => openingDraw(seed), [seed])
  // Derive the preview and the actual starting party from the same rules.
  const party = useMemo(() => Campaign.found(seed, lord, choice), [seed, lord, choice])
  const home = party.cities.find(city => city.id === 'xin')!
  const profile = LORDS[lord]
  const selected = candidates.find(h => h.id === choice)!
  useLayoutEffect(() => { setSaved(saveDraft(draft)) }, [draft])
  function choose(change: Partial<Pick<OpeningDraft, 'lord' | 'choice'>>) {
    setDraft({ ...draft, ...change })
    playScaleTick(3)
  }
  return <div className="founding" onPointerDownCapture={unlock} onKeyDownCapture={unlock} data-campaign-page="opening">
    <main>
      <header className="founding-title">
        <div>
          <div className="chapter"><i />三国霸业 <span>·</span> 武将生涯</div>
          <h1>群雄初起<span aria-hidden="true">新野</span></h1>
        </div>
        <nav aria-label="战役选择">
          {previous && <button className="sub" onClick={resume}>继续新生涯 · {previous.dynasty!.lord} · 第 {previous.turn} 旬</button>}
          <button className="sub" onClick={original}><Icon name="map" size={16} />{classic ? '继续原版战役' : '原版战役'}</button>
          <a className="sub" href={REHEARSAL_CAMP_URL}><Icon name="target" size={16} />自由演武</a>
        </nav>
      </header>
      <div className="founding-grid">
        <section className="founding-lords" aria-labelledby="choose-lord">
          <h2 id="choose-lord"><span>壹</span>选择诸侯<small>主公专理内政</small></h2>
          <div className="lord-options">
            {(Object.keys(LORDS) as Lord[]).map(name => <button key={name} type="button" data-lord={name}
              title={LORDS[name].opening + ' · ' + LORDS[name].effect}
              aria-pressed={lord === name} onClick={() => choose({ lord: name })}>
              <span aria-hidden="true">{LORDS[name].seal}</span>
              <strong>{name}</strong><small>{LORDS[name].title}</small>
            </button>)}
          </div>
          <div className="lord-profile" aria-live="polite">
            <h3>{lord}<span>{profile.title}</span></h3>
            <p><b>起兵</b>{profile.opening}</p>
            <p><b>长期</b>{profile.effect}</p>
          </div>
        </section>
        <section className="founding-officers" aria-labelledby="choose-legend">
          <h2 id="choose-legend"><span>贰</span>七星择将<small>随机三选一 · 免费入营</small></h2>
          <div className="legend-options">
            {candidates.map(h => <button key={h.id} type="button" data-legend={h.id}
              aria-pressed={choice === h.id} onClick={() => choose({ choice: h.id })}>
              <TalentCard g={party} hero={h} tag={choice === h.id ? '核心' : undefined} />
            </button>)}
          </div>
        </section>
      </div>
      <footer className="founding-orders">
        <div className="founding-supplies" aria-live="polite">
          <h3><Icon name="city" size={22} />{home.name}起兵</h3>
          <span><Icon name="army" size={16} />驻军 <b>{home.soldiers.toLocaleString('zh-CN')}</b></span>
          <span><Icon name="coin" size={16} />库银 <b>{party.silver.toLocaleString('zh-CN')}</b></span>
          <span><Icon name="grain" size={16} />军粮 <b>{party.grain.toLocaleString('zh-CN')}</b></span>
          <span><Icon name="scroll" size={16} />青年令 <b>×{party.dynasty!.tickets.youth}</b></span>
        </div>
        <p aria-live="polite"><b>{lord}</b> 携 <b>{selected.name}</b> 为核心，北有{party.northLord}，东有{party.factionName('wu').slice(0, -1)}。</p>
        <button className="gold" type="button" onClick={() => previous ? confirm.current?.showModal() : start(party)}>
          {previous ? '重开新生涯' : '开启新生涯'} <Icon name="arrow" />
        </button>
      </footer>
      <small className="founding-note" role="status">{saved ? '新生涯与原版战役分别存档，未选的名将仍可在寻访时遇见。' : '本机存储不可用，刷新可能丢失进度。'}</small>
    </main>
    {previous && <dialog className="dynasty-dialog" aria-labelledby="overwrite-title" ref={confirm}>
      <h2 id="overwrite-title">确认重开新生涯？</h2>
      <p>将覆盖{previous.dynasty!.lord}第 {previous.turn} 旬的生涯进度与集锦，重开后无法恢复。原版战役保留。</p>
      <p>新主公 <b>{lord}</b>　开局核心 <b>{selected.name}</b></p>
      <footer>
        <button type="button" className="sub" autoFocus onClick={() => confirm.current?.close()}>取消</button>
        <button type="button" className="gold" onClick={() => { confirm.current?.close(); start(party) }}>确认覆盖并重开</button>
      </footer>
    </dialog>}
  </div>
}
