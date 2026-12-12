import { useState, useRef } from 'react'
import { atlas, palette } from '../render/atlas'
import { factions, threshold, type City, type Faction } from '../core/model'
import type { Campaign } from '../core/campaign'
import { Icon, Emblem, Stars } from './Art'
import { firstWin, TERRITORIES, VISITS } from '../core/dynasty'
import { CampFace, CampName } from './CampFace'
import { Surface } from './Surface'
export function MapPanel({
  g,
  city,
  select,
  stamp = false,
}: {
  g: Campaign
  city: City
  select: (id: string) => void
  stamp?: boolean
}) {
  const [zoom, setZoom] = useState(1),
    start = useRef<number | null>(null)
  return (
    <section className="map-panel panel">
      <div className="panelhead">
        <h2>
          <Icon name="map" /> 荆襄舆图
        </h2>
        <small className="live">
          <i /> 沙盘推演中
        </small>
      </div>
      <div className="map-wrap">
        <Surface
          label="荆襄八城地形、军旗与行军路线"
          draw={(c, w, h, t) => {
            start.current ??= t
            atlas(c, w, h, g, city, t, zoom, stamp ? t - start.current : null)
          }}
        />
        {!stamp &&
          g.cities.map((v) => (
            <button
              key={v.id}
              aria-label={'察看' + v.name}
              aria-pressed={v.id === city.id}
              title={v.name + ' · ' + g.factionName(v.owner)}
              className="city-hit"
              data-city={v.id}
              data-owner={v.owner}
              data-soldiers={v.soldiers}
              style={{
                left: city.x + (v.x - city.x) * zoom + '%',
                top: city.y + (v.y - city.y) * zoom + '%',
              }}
              onClick={() => select(v.id)}
            />
          ))}
        <div className="compass">
          <span>北</span>
          <svg viewBox="0 0 34 48">
            <path d="M17 2l7 25-7-5-7 5z" fill="#e7d6ad" />
            <path d="M17 42l-6-15 6 3 6-3z" fill="#c7b386" />
            <path d="M3 24h28" stroke="#e7d6ad" />
          </svg>
        </div>
        {!stamp && (
          <div className="zoom">
            <button
              aria-label="放大地图"
              disabled={zoom >= 1.5}
              onClick={() => setZoom((v) => Math.min(1.5, v + 0.25))}
            >
              <Icon name="plus" size={15} />
            </button>
            <button
              aria-label="缩小地图"
              disabled={zoom <= 1}
              onClick={() => setZoom((v) => Math.max(1, v - 0.25))}
            >
              <Icon name="minus" size={15} />
            </button>
          </div>
        )}
        <div className="map-scale">
          <b />
          五十里
        </div>
      </div>
      <div className="legend">
        {(Object.keys(factions) as Faction[]).map((f) => (
          <span key={f}>
            <i style={{ background: palette[f] }} />
            {f === 'local' ? '群雄' : g.factionName(f).slice(0, -1)}
          </span>
        ))}
        <small>疆域 · 八城</small>
      </div>
    </section>
  )
}
export function Intel({
  g,
  c,
  start,
  manage,
}: {
  g: Campaign
  c: City
  start: () => void
  manage: () => void
}) {
  const claimed = g.dynasty?.conquered.includes(c.id)
  const reward = g.dynasty && TERRITORIES[c.id] && c.owner !== 'shu' && !claimed ? firstWin(c.id, g.dynasty.lord) : undefined
  const own = c.owner === 'shu',
    besieged = g.isBesieged(c),
    source = g.source(c),
    h = g.formation.starters.flatMap((id) => id ? g.campOfficer(id) ?? [] : [])[0] ?? g.active[0],
    available = g.canExpedition(c)
  return (
    <aside className="intel panel">
      <div className="panelhead">
        <h2>
          <Icon name="scroll" /> 城池军情
        </h2>
        <small>军机处</small>
      </div>
      <div className="city-art">
        <div className="city-seal">{c.kind}</div>
        <div className="city-title">
          <small>
            <i style={{ background: palette[c.owner] }} />
            {g.factionName(c.owner)}
          </small>
          <h3>{c.name}</h3>
        </div>
      </div>
      <div className="intel-body">
        <div className="stats">
          <div>
            <small>驻守兵力</small>
            <strong>{c.soldiers.toLocaleString()}</strong>
          </div>
          <div>
            <small>城池主将</small>
            <strong>{c.commander}</strong>
          </div>
        </div>
        <h4>
          <Icon name="target" size={15} /> {own ? '城防部署' : '守军情报'}
        </h4>
        <p>
          <Icon name="flag" size={15} />
          {besieged ? '城外北军 ' + g.siege.toLocaleString() + ' 人，可出营迎战' : own ? '本城驻军听候调遣' : '守军名册与军力详见大帐'}
        </p>
        <p>
          <Icon name="bolt" size={15} />
          {reward ? <span className="first-conquest"><b>首克 · {VISITS[reward.tier].label}令 ×{reward.count} · 声望 +{reward.fame}</b>
            <span>银 +{reward.silver} · 粮 +{reward.grain} · 兵 +{reward.troops}</span></span>
            : claimed ? <span className="first-conquest"><b>首克奖励已领取</b>
              {g.dynasty?.conquered.at(-1) === c.id && <span>{g.dynasty.lastReward}</span>}</span>
            : g.dynasty ? <span>{h.name} · 能力 {h.rating.toFixed(1)} / 潜力 {h.cap}</span> : <>{h.name}
          {h.rating >= 92 ? '已臻巅峰' : '距破境'}{' '}
          <b>
            {h.rating >= 92
              ? '七星'
              : (threshold(h.rating) - h.rating).toFixed(1) + ' 评级'}
          </b></>}
        </p>
        <button
          className="gold wide"
          disabled={!own && !available}
          onClick={own ? manage : start}
        >
          <Icon name={own ? 'army' : 'sword'} />
          {besieged ? '迎战守新野' : own
            ? '整备出阵武将'
            : !source ? '尚未与领地接壤' : '进入中军大帐'}
          <Icon name="arrow" />
        </button>
      </div>
    </aside>
  )
}
export function RosterStrip({
  g,
  manage,
  inspect,
}: {
  g: Campaign
  manage: () => void
  inspect: (id: string) => void
}) {
  return (
    <section className="roster-strip">
      <div className="sectionhead">
        <h2>
          <Icon name="army" /> 出阵武将 <small>三军列阵</small>
        </h2>
        <button className="textbtn" onClick={manage}>
          调兵遣将 <Icon name="next" size={13} />
        </button>
      </div>
      <div className="hero-grid">
        {g.formation.starters.flatMap((id) => id ? g.campOfficer(id) ?? [] : []).slice(0, 3).map((h) => (
          <button className="hero-card" key={h.id} onClick={() => inspect(h.id)}>
            {g.dynasty ? <CampFace officer={h} /> : <Emblem h={h} />}
            <div>
              <Stars h={h} />
              <h3><CampName officer={h} /></h3>
              <small>{g.fieldSpecialty(h)}</small>
            </div>
            <div className="fitness">
              <small>体能</small>
              <b>{h.stamina}</b>
              <i
                style={{
                  width: h.stamina * 0.42,
                  background: h.stamina >= 70 ? '#7dad87' : '#db9854',
                }}
              />
            </div>
          </button>
        ))}
      </div>
    </section>
  )
}
