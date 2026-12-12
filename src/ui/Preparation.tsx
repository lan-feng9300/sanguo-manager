import { useState } from 'react'
import { type Campaign } from '../core/campaign'
import { quoteScenario } from '../core/economy'
import { ABILITIES, ABILITY_LABELS, BEHAVIOR_LABELS } from '../core/officerAbilities'
import { ARM_LABELS } from '../core/opponentIntel'
import { RECRUIT_FOCUS, type RecruitFocus } from '../core/recruiting'
import { stars, type Attribute } from '../core/model'
import { technique } from '../core/battle'
import { playScaleTick } from '../audio/sfx'
import { Emblem, Icon, Stars } from './Art'
export function Recruitment({
  g,
  refresh,
  manage,
}: {
  g: Campaign
  refresh: () => void
  manage: () => void
}) {
  return (
    <section className="panel prep">
      <div className="panelhead">
        <h2>
          <Icon name="scroll" /> 求贤台
        </h2>
        <small>每三旬换榜</small>
      </div>
      <div className="prep-intro">
        <h3>揭榜求贤</h3>
        <p>揭榜后可签入合适的将领。每十简必得一位六星潜力以上的人才。</p>
        {g.threeLaneExpedition && <label className="prep-focus">本旬求贤方向 <select aria-label="本旬求贤方向"
          value={g.recruitFocus} disabled={g.recruitFocusTurn === g.turn}
          onChange={(e) => { if (g.chooseRecruitFocus(e.target.value as RecruitFocus)) refresh() }}>
          {Object.entries(RECRUIT_FOCUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select><small>{g.recruitFocusTurn === g.turn ? '本旬方向已定' : '揭开第一简后确定本旬方向'}</small></label>}
      </div>
      <div className="slips">
        {g.board.map((h, i) => {
          if (h) {
            const signed = g.roster.some(({ id }) => id === h.id)
            const behavior = g.fieldBehavior(h)
            const profile = h.army && h.army.role !== 'strategist' ? h.army : undefined
            const ability = profile && g.combatAbilities(h)
            const limits = profile && g.combatPotential(h)
            return (
            <div
              key={g.issue + '-' + i}
              className={'slip opened ' + (stars(h.cap) >= 6 ? 'rare' : '')}
              data-recruit={h.id} data-recruit-arm={profile?.arm} data-recruit-signed={signed}
            >
              <Stars h={h} />
              <Emblem h={h} />
              <h3>{h.name}</h3>
              <p>
                {h.age} 岁 · 潜力 {stars(h.cap)} 星
              </p>
              {g.threeLaneExpedition && <small>{profile ? ARM_LABELS[profile.arm] + ' · ' + (behavior && BEHAVIOR_LABELS[behavior]) + ' · 辖 ' + profile.troops + ' 兵' : '军师 · 谋略 ' + h.attrs.谋略}</small>}
              {profile && <small>{g.fieldSpecialty(h)} · 当前 / 上限</small>}
              {ability && limits && <div className="prep-abilities">{ABILITIES.map((key) => <span key={key}>{ABILITY_LABELS[key]} <b>{ability[key]}</b>/{limits[key]}</span>)}</div>}
              {signed ? <small>已入武将营</small> : <button type="button" className="sub" aria-label={'签入 ' + h.name}
                onClick={() => { if (g.signRecruit(i)) { playScaleTick(4); refresh() } }}>签入</button>}
            </div>
            )
          }
          return (
            <button
              key={g.issue + '-' + i}
              className="slip sealed"
              onClick={() => {
                const found = g.recruit(i)
                if (found && stars(found.cap) >= 6) {
                  ;[3, 4, 5, 7, 9].forEach((step, index) =>
                    playScaleTick(step, index * 0.07),
                  )
                } else playScaleTick(3)
                refresh()
              }}
            >
              <span>求 賢 令</span>
              <b>{['壹', '贰', '叁'][i]}</b>
              <small>轻触揭榜</small>
            </button>
          )
        })}
      </div>
      <div className="prep-actions">
        <button
          className="sub"
          disabled={!g.opened.every(Boolean) || g.silver < 240}
          onClick={() => {
            g.renew()
            refresh()
          }}
        >
          重开榜单 · 240 银
        </button>
        <button className="gold" onClick={manage}>
          前往武将营 <Icon name="arrow" />
        </button>
      </div>
    </section>
  )
}
export function Barracks({
  g,
  refresh,
  back,
}: {
  g: Campaign
  refresh: () => void
  back: () => void
}) {
  const trainingCost = quoteScenario('legacyTraining')
  const [slot, setSlot] = useState(0),
    [attr, setAttribute] = useState<Attribute>('武勇'),
    [notice, setNotice] = useState('')
  return (
    <section className="panel prep">
      <div className="panelhead">
        <h2>
          <Icon name="army" /> 武将营
        </h2>
        <small>本旬特训 {g.trained.length} / 2</small>
      </div>
      <div className="prep-intro">
        <h3>点将整军</h3>
        <p>
          选中出阵席位，再从候补中换将。休战一旬恢复 30 体能，特训武将本旬留营。
        </p>
      </div>
      <div className="slot-list">
        {g.active.map((h, i) => (
          <button
            key={i}
            className={'hero-card ' + (slot === i ? 'chosen' : '')}
            onClick={() => setSlot(i)}
          >
            <Emblem h={h} />
            <div>
              <small>
                第{'一二三'[i]}阵 ·{' '}
                {h.captured ? '被俘' : h.injured
                  ? (h.injured === 3 ? '重伤' : '养伤')
                  : h.stamina < 40
                    ? '透支'
                    : h.stamina < 70
                      ? '疲惫'
                      : '充沛'}
              </small>
              <h3>{h.name}</h3>
              <small>
                {technique(h)} · 体能 {h.stamina}
              </small>
            </div>
          </button>
        ))}
      </div>
      <div className="sectionhead">
        <h2>候补将领</h2>
        <label>
          特训方向{' '}
          <select
            value={attr}
            onChange={(e) => setAttribute(e.target.value as Attribute)}
          >
            {['武勇', '统御', '谋略', '治政'].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      </div>
      {g.roster
        .filter((h) => !g.lineup.includes(h.id))
        .map((h) => (
          <div className="bench" key={h.id}>
            <Emblem h={h} />
            <div>
              <Stars h={h} />
              <h3>{h.name}</h3>
              <small>
                {h.age} 岁 · 潜力 {stars(h.cap)} 星 · 体能 {h.stamina}
              </small>
            </div>
            <span>
              {attr} {h.attrs[attr].toFixed(1)}
            </span>
            <button
              className="sub"
              disabled={
                h.trained === g.turn ||
                !!h.captured ||
                !!h.injured ||
                g.trained.length >= 2 ||
                g.silver < trainingCost ||
                h.attrs[attr] >= h.cap
              }
              onClick={() => {
                g.train(h.id, attr)
                setNotice(
                  h.name +
                    '特训完成，' +
                    attr +
                    '达到 ' +
                    h.attrs[attr].toFixed(1),
                )
                playScaleTick(4)
                refresh()
              }}
            >
              {h.trained === g.turn ? '已特训' : '特训 · ' + trainingCost + ' 银'}
            </button>
            <button
              className="sub"
              disabled={!!h.injured || !!h.captured || h.trained === g.turn}
              onClick={() => {
                g.swap(slot, h.id)
                setNotice(h.name + '已领第' + '一二三'[slot] + '阵')
                refresh()
              }}
            >
              {h.captured ? '被俘' : h.injured
                ? '养伤 ' + h.injured + ' 旬'
                : '换入第' + '一二三'[slot] + '阵'}
            </button>
          </div>
        ))}
      <div className="prep-actions">
        <span role="status">{notice}</span>
        <button className="gold" onClick={back}>
          返回沙盘 <Icon name="arrow" />
        </button>
      </div>
    </section>
  )
}
