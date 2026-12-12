import { battleOfficerId } from '../core/campFormation'
import type { Hero } from '../core/model'
import { officerPortrait } from '../render3d/officerPortraits'
import { Portrait } from './Portrait'

const atlasPortraits = new Set(['wei-yan', 'dian-wei', 'jiang-wei', 'chen-dao'])

type Face = Pick<Hero, 'id' | 'name' | 'portraitUrl' | 'army' | 'virtual'> & { identity?: string }
export function CampFace({ officer, illustrated }: { officer: Face; illustrated?: boolean }) {
  const identity = officer.identity ?? (officer.army?.role !== 'strategist' && officer.army?.identity || battleOfficerId(officer.id))
  const virtual = officer.virtual || officer.name.endsWith('（虚拟）')
  const atlas = !virtual && atlasPortraits.has(identity)
  const url = officer.portraitUrl ?? (!virtual && officerPortrait(identity))
  return <span className="camp-face" data-camp-avatar={atlas ? identity : undefined}>
    {!atlas && (url || illustrated ? <Portrait name={officer.name} url={url || undefined} /> :
      <span className="camp-monogram" aria-hidden="true" data-role={officer.army?.role}>{Array.from(officer.name)[0]}</span>)}
  </span>
}

export function CampName({ officer }: { officer: Pick<Hero, 'name'> }) {
  // Battle squads and replay officers carry the stored display name without a virtual field.
  if (!officer.name.endsWith('（虚拟）')) return <>{officer.name}</>
  return <span className="camp-virtual">{officer.name.slice(0, -4)}<span>{officer.name.slice(-4)}</span></span>
}
