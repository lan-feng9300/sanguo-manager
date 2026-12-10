import { useState } from 'react'
import type { Campaign } from '../core/campaign'
import { battleOfficerId } from '../core/campFormation'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, type Ability } from '../core/officerAbilities'
import { stars } from '../core/model'
import { CampFace, conditionText } from './Expedition'
import { Icon } from './Art'
import { playScaleTick } from '../audio/sfx'

export function BattleTraining({ campaign, changed, back }: { campaign: Campaign; changed: () => void; back: () => void }) {
  const roster = campaign.roster.filter((h) => h.army && h.army.role !== 'strategist')
  const [id, setId] = useState(roster[0]?.id ?? '')
  const [ability, setAbility] = useState<Ability>('protection')
  const [notice, setNotice] = useState('')
  const officer = campaign.campOfficer(id)
  const current = officer && campaign.combatAbilities(officer)
  const stats = campaign.result?.statistics?.units.find((row) => officer && battleOfficerId(officer.id) === row.id && row.deployed)
  return <main className="battle-training">
    <header className="heading"><div><h1>武将特训</h1><p>每旬两席 · 每席 80 银 · 受训武将本旬留营</p></div>
      <button className="sub" onClick={back}>返回中军大帐</button>
    </header>
    <section className="panel field-training">
      <div className="panelhead"><h2>特训安排</h2><small>本旬已用 {campaign.trained.length} / 2 · 库银 {campaign.silver}</small></div>
      <div className="field-training-form">
        <label>将领 <select value={id} aria-label="特训将领" onChange={(event) => { setId(event.target.value); setNotice('') }}>
          {roster.map((h) => <option key={h.id} value={h.id}>{h.name} · {stars(h.rating)} 星</option>)}
        </select></label>
        {officer && current && <>
          <div className="training-officer"><CampFace officer={officer} /><span><strong>{officer.name}</strong>
            <small>{officer.trained === campaign.turn ? '本旬特训 · 下旬可出阵' : conditionText(officer)}</small></span></div>
          {stats && <p>上一战 · 杀伤 {Math.round(stats.numbers.damage)} · 承伤 {Math.round(stats.numbers.taken)} · 护弓 {stats.numbers.protected} 轮 · 贴阵干扰 {stats.numbers.disrupted} 轮 · 疲劳接战 {stats.numbers.fatigue.toFixed(1)} 秒</p>}
          <fieldset>
            <legend>特训方向</legend>
            {ABILITIES.map((key) => <label key={key}>
              <input type="radio" name="battle-ability" checked={key === ability} onChange={() => setAbility(key)} />
              <span><strong>{ABILITY_LABELS[key]} <b data-training-ability={key}>{current[key]}</b></strong><small>{ABILITY_DETAILS[key]}</small></span>
            </label>)}
          </fieldset>
          <div className="field-training-submit">
            <button className="gold" disabled={!campaign.canTrainBattle(officer, ability)} onClick={() => {
              const gain = campaign.trainBattle(id, ability)
              if (!gain) return
              setNotice(officer.name + '的' + ABILITY_LABELS[ability] + '增加 ' + gain.amount + '，下旬可归队')
              playScaleTick(4)
              changed()
            }}><Icon name="army" /> 特训 · 80 银</button>
            <span role="status">{notice || ABILITY_LABELS[ability] + ' ' + current[ability] + ' → ' + Math.min(100, current[ability] + 6)}</span>
          </div>
        </>}
      </div>
    </section>
  </main>
}
