import { useEffect, useId, useRef, useState } from 'react'
import type { Campaign } from '../core/campaign'
import { stars, type Hero } from '../core/model'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS } from '../core/officerAbilities'
import { ARM_LABELS, type ScoutOfficer } from '../core/opponentIntel'
import './opponentIntel.css'

type DossierOfficer = Pick<ScoutOfficer, 'id' | 'name' | 'stars' | 'arm' | 'abilities'> & {
  side: 'friendly' | 'enemy'
  condition?: string
}

export function friendlyDossierOfficer(campaign: Campaign, hero: Hero): DossierOfficer | undefined {
  if (!hero.army || hero.army.role === 'strategist') return
  const status = hero.captured ? '被俘' : hero.injured ? `重伤 ${hero.injured} 旬` : ''
  return {
    id: hero.id, name: hero.name, stars: stars(hero.rating), arm: hero.army.arm, side: 'friendly',
    abilities: campaign.combatAbilities(hero),
    condition: [status, `体能 ${hero.stamina}%`, `所部 ${hero.army.troops.toLocaleString('zh-CN')} 人`].filter(Boolean).join(' · '),
  }
}

function radarPoint(axis: number, value: number) {
  const angle = axis * 2 * Math.PI / ABILITIES.length - Math.PI / 2
  const radius = 70 * value / 100
  return { x: 122 + radius * Math.cos(angle), y: 101 + radius * Math.sin(angle) }
}

function radarShape(valueFor: (axis: (typeof ABILITIES)[number]) => number) {
  return ABILITIES.map((axis, index) => {
    const { x, y } = radarPoint(index, valueFor(axis))
    return `${x},${y}`
  }).join(' ')
}

const comparisonKey = ({ side, id }: DossierOfficer) => side + '/' + id

export function OfficerDossier({ officer, campaign, opponents = [], managed, close }: {
  officer: DossierOfficer; campaign: Campaign; opponents?: ScoutOfficer[]; managed: boolean; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [compareId, setCompareId] = useState('')
  const allies = campaign.roster.flatMap((hero) => {
    if (officer.side === 'friendly' && hero.id === officer.id) return []
    const entry = friendlyDossierOfficer(campaign, hero)
    return entry ? [entry] : []
  })
  const enemies = opponents.map((enemy) => ({ ...enemy, side: 'enemy' as const }))
  const comparison = [...allies, ...enemies].find((candidate) => comparisonKey(candidate) === compareId)
  const comparisonColor = comparison?.side === officer.side ? 'ally' : comparison?.side
  useEffect(() => { dialog.current?.showModal() }, [])

  return <dialog className="opponent-dossier" ref={dialog} aria-labelledby={title} onClose={close}>
    <div className="opponent-dossier-header">
      <div><h2 id={title}>{officer.name} · 五维雷达</h2>
        <p>{officer.stars} 星 · {ARM_LABELS[officer.arm]}{officer.condition && ' · ' + officer.condition}</p></div>
      <form method="dialog"><button type="submit">关闭</button></form>
    </div>
    {!managed && <p className="opponent-dossier-note">经典演武按兵种和星级计算战斗。五维供查看武将档案。</p>}
    <label className="opponent-friendly-select">叠图对照<select value={compareId}
      onChange={(event) => setCompareId(event.target.value)} aria-label={officer.side === 'enemy' ? '选择我将叠图' : '选择对照武将'}>
      <option value="">{officer.side === 'enemy' ? '选择我将' : '选择武将'}</option>
      <optgroup label="我方武将">{allies.map((hero) => <option key={hero.id} value={comparisonKey(hero)}>{hero.name}</option>)}</optgroup>
      {enemies.length > 0 && <optgroup label="守军将领">
        {enemies.map((enemy) => <option key={enemy.id} value={comparisonKey(enemy)}>{enemy.name}</option>)}
      </optgroup>}
    </select></label>
    <div className="opponent-dossier-body">
      <svg viewBox="0 0 244 202" className="opponent-radar" role="img"
        aria-label={officer.name + (comparison ? '与' + comparison.name + '五维叠图' : '五维雷达') + '，使用 0 至 100 刻度'}>
        {[25, 50, 75, 100].map((tick) => <polygon key={tick} className="opponent-radar-grid" points={radarShape(() => tick)} />)}
        {ABILITIES.map((axis, index) => {
          const tip = radarPoint(index, 100), label = radarPoint(index, 129)
          return <g key={axis}><line className="opponent-radar-grid" x1="122" y1="101" x2={tip.x} y2={tip.y} />
            <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="middle">{ABILITY_LABELS[axis]}</text></g>
        })}
        <polygon className="opponent-radar-shape" data-force={officer.side} points={radarShape((axis) => officer.abilities[axis])} />
        {comparison && <polygon className="opponent-radar-shape opponent-radar-overlay" data-force={comparisonColor}
          points={radarShape((axis) => comparison.abilities[axis])} />}
      </svg>
      <table className="opponent-abilities">
        <thead><tr><th scope="col">五维 / 100</th><th scope="col" data-force={officer.side}>{officer.name}</th>
          {comparison && <th scope="col" data-force={comparisonColor}>{comparison.name}</th>}</tr></thead>
        <tbody>{ABILITIES.map((axis) => <tr key={axis} title={ABILITY_DETAILS[axis]}>
          <th scope="row">{ABILITY_LABELS[axis]}</th><td data-force={officer.side}>{officer.abilities[axis]}</td>
          {comparison && <td data-force={comparisonColor}>{comparison.abilities[axis]}</td>}
        </tr>)}</tbody>
      </table>
    </div>
  </dialog>
}
