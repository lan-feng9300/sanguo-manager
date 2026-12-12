import {
  BATTLE_STEP, LANE_INFO, ThreeLaneBattle, signatureName, type BattleEvent, type BattleSpeed,
  type Lane, type Officer, type SpellZone, type Squad, type SquadState, type Stance,
} from './threeLaneBattle'

export type Highlight = {
  actor: string; target?: string; lane: Lane; tick: number; time: number; title: string; caption: string; rank: number
}
export type Pose = [x: number, z: number, heading: number, troops: number, morale: number,
  state: SquadState, movement: number, lane: Lane, order: Stance, shield: number]
export type FieldSample = {
  tick: number; poses: Pose[]; zones: SpellZone[]
  // Signed top / mid / bottom progression. Absent in older recordings.
  progress?: number[]
}
export type Cue = { tick: number; event: BattleEvent }
export type CareerClip = Highlight & {
  id: string; owner: string; city: string; turn: number; won: boolean
  friendlyName?: string; enemyName?: string
  officers: Officer[]; samples: FieldSample[]; cues: Cue[]
}

export function careerKey(id: string, name: string) {
  return id + '/' + name
}

const round = (n: number) => Math.round(n * 100) / 100
const sampleInterval = 3
const length = Math.round(8 / BATTLE_STEP)
const visibleEvents = new Set(['signature', 'clash', 'charge', 'flank', 'volley', 'rally', 'seal',
  'capture', 'enemy-warning', 'enemy-strike', 'objective', 'rout'])

function officerData({ id, name, stars, side, role, arm, maxTroops, lane, offset, x, age, potentialStars, identity }: Squad): Officer {
  return { id, name, stars, side, role, arm, maxTroops, lane, offset, x, age, potentialStars, identity }
}

function sample(game: ThreeLaneBattle): FieldSample {
  return {
    progress: game.objective ? (game.decision?.objective?.lanes ?? game.objectiveLines()).map(line => Math.trunc(line.progress)) : undefined,
    tick: game.tick, zones: game.zones.map(zone => ({ ...zone })),
    poses: game.squads.map(s => [
      round(s.x), round(s.z), round(Math.atan2(s.heading.z, s.heading.x)), Math.round(s.troops), round(s.morale),
      s.state, Number(s.moving) + 2 * Number(s.fighting), s.lane, game.order(s), round(s.shieldUntil),
    ]),
  }
}

export function selectHighlights(candidates: readonly Highlight[]) {
  const selected: Highlight[] = []
  for (const c of [...candidates].sort((a, b) => b.rank - a.rank || b.tick - a.tick)) {
    if (selected.some(other => other.actor === c.actor ||
      (other.lane === c.lane && Math.abs(other.time - c.time) < 6))) continue
    selected.push(c)
    if (selected.length === 2) break
  }
  return selected
}

// Only real expeditions instantiate this class. The recorder observes one fixed step at a
// time before the renderer drains events, including multiple steps in one animation frame.
export class RecordedBattle extends ThreeLaneBattle {
  private readonly officers = this.squads.map(officerData)
  private readonly frames = [sample(this)]
  private readonly cues: Cue[] = []
  private readonly candidates: Highlight[] = []
  private readonly lastHit = new Map<string, { id: string; tick: number }>()
  private readonly arrivals = new Map<string, { tick: number; pressure: number; lane: Lane }>()
  private readonly shields = new Map<string, { tick: number; saved: number; lane: Lane }>()
  private recording = true

  override step(speed: BattleSpeed = 1) {
    const start = this.events.length
    const record = this.recording && !this.winner
    super.step(speed)
    if (!record) return
    try {
      for (let i = start; i < this.events.length; ++i) {
        const event = this.events[i]
        if (visibleEvents.has(event.kind)) this.cues.push({ tick: this.tick, event })
        this.observe(event)
      }
      if (this.tick % sampleInterval === 0 || this.winner || this.candidates.at(-1)?.tick === this.tick) {
        this.frames.push(sample(this))
      }
    } catch {
      this.recording = false
    }
  }

  private nominate(actor: Squad | undefined, rank: number, title: string, caption: string,
    target?: Squad, lane = actor?.lane, tick = this.tick, time = tick * BATTLE_STEP) {
    if (actor?.side !== 'shu' || !lane) return
    const quality = actor.stars >= 6 ? 45 + actor.stars : actor.stars
    this.candidates.push({ actor: actor.id, target: target?.id, lane, tick, time, title, caption, rank: rank + quality })
  }

  private observe(e: BattleEvent) {
    if (e.kind === 'objective' && e.phase === 'flag' && e.side === 'shu') {
      const lead = this.decision?.objective?.gates?.find(g => g.lane === e.lane)?.leadId
      const actor = this.unit(lead)
      if (actor) this.nominate(actor, 1000, '破营夺旗', actor.name + '抵达敌营，' + LANE_INFO[e.lane].label +
        '推进至 100' + (this.decision?.objective?.defenderTie ? '，同刻夺旗守方胜' : '，先夺军旗'), undefined, e.lane, this.tick, e.time)
      return
    }
    if (e.kind === 'rout' && e.side === 'wei') {
      const foe = this.unit(e.unitId)
      if (!foe?.hasRouted) return // A general withdrawal after the ruling is not a battlefield rout.
      const last = this.lastHit.get(e.unitId)
      const source = this.unit(e.sourceId ?? (last && this.tick - last.tick <= 45 ? last.id : undefined))
      if (source?.side !== 'shu') return
      const result = foe.state === 'captured' ? '被俘' : '阵溃'
      this.nominate(source, e.sourceId ? 820 : 620, e.sourceId ? '破敌阵线' : '交锋转折',
        source.name + (e.sourceId ? '击破' + foe.name + '所部，' : '与' + foe.name + '交锋，随后') +
        foe.name + result, foe, foe.lane)
      return
    }
    if (!('unitId' in e) || !('side' in e) || e.side !== 'shu') return
    const actor = this.unit(e.unitId)
    if (!actor) return
    if (e.kind === 'rally') {
      const line = this.objectiveLines().find(row => row.lane === actor.lane)
      if (line && line.progress <= -70) {
        this.arrivals.set(actor.id, { tick: this.tick, pressure: -line.progress, lane: actor.lane })
      }
    }
    if (e.kind === 'clash' || e.kind === 'charge' || e.kind === 'flank') {
      const foe = this.unit(e.targetId)
      if (!foe) return
      this.lastHit.set(foe.id, { id: actor.id, tick: this.tick })
      if (e.kind === 'clash' && e.piercingTick && e.damage && e.damage >= 18) {
        this.nominate(actor, 260 + Math.min(e.damage, 100), '百步穿杨',
          actor.name + '穿杨一击命中' + foe.name + '，杀伤 ' + Math.round(e.damage) + ' 人', foe, foe.lane)
      }
      if (e.kind === 'flank' && e.moraleBefore - e.moraleAfter >= 18) {
        this.nominate(actor, 560 + (e.moraleAfter < 15 ? 95 : 0), '侧击动摇敌阵',
          actor.name + '侧击' + foe.name + '，敌军士气 ' + Math.round(e.moraleBefore) + ' → ' + Math.round(e.moraleAfter), foe, e.to)
      }
    }
    if (e.kind !== 'signature') return
    const title = signatureName(e.skill, actor.identity ?? actor.id)
    if (e.skill === 'command' || e.skill === 'glaive') {
      const inspired = e.targets.filter(t => (t.moraleGain ?? 0) >= 1).sort((a, b) => b.moraleGain! - a.moraleGain!)
      const best = inspired[0]
      const ally = this.unit(best?.id)
      if (ally && best && (e.skill === 'glaive' || inspired.length > 1 || ally.morale <= 50)) {
        this.nominate(actor, (e.skill === 'glaive' ? 680 : 430) + best.moraleGain! + inspired.length * 5,
          title, actor.name + '振奋' + ally.name + '所部，士气 +' + round(best.moraleGain!), ally)
      }
    } else if (e.skill === 'shield') {
      this.shields.set(actor.id, { tick: this.tick, saved: actor.numbers.shieldSaved ?? 0, lane: actor.lane })
    } else if (e.skill === 'pierce' && (e.damage ?? 0) >= 40) {
      const foe = this.unit(e.targets[0]?.id)
      const arrival = this.arrivals.get(actor.id)
      const urgent = arrival && arrival.lane === actor.lane && this.tick - arrival.tick <= 90
      const lead = urgent ? '敌军推进至 ' + round(arrival.pressure) + '，' + actor.name + '驰援' : actor.name
      if (foe) this.nominate(actor, (urgent ? 710 : 495) + Math.min(100, e.damage!), title,
        lead + '冲击' + foe.name + '，杀伤 ' + e.damage + ' 人', foe)
    } else if (e.skill === 'roar' && e.targets.length >= 2) {
      this.nominate(actor, 450, title, actor.name + '断喝，' + e.targets.map(t => this.unit(t.id)?.name).join('、') +
        '受挫减速', this.unit(e.targets[0].id))
    }
  }

  clips(turn: number, cityId: string): CareerClip[] {
    if (!this.recording || !this.winner) return []
    // Identical matches across wall clocks, playback speeds and reloads share one key.
    const content = JSON.stringify([this.officers, this.frames, this.cues, this.commands, this.decision])
    let a = 2166136261, b = 0x9e3779b9
    for (let i = 0; i < content.length; i++) {
      const code = content.charCodeAt(i)
      a = Math.imul(a ^ code, 16777619)
      b = Math.imul(b ^ code, 0x85ebca6b)
    }
    const matchId = [cityId, turn, (a >>> 0).toString(36), (b >>> 0).toString(36)].join('-')
    const candidates = [...this.candidates]
    for (const [actor, wall] of this.shields) {
      const unit = this.unit(actor)!
      const saved = Math.round((unit.numbers.shieldSaved ?? 0) - wall.saved)
      if (saved < 15) continue
      candidates.push({ actor, title: '铁壁死守', caption: unit.name + '开启铁壁，本次累计抵消 ' + saved + ' 人兵损',
        lane: wall.lane, rank: 350 + Math.min(saved, 120) + unit.stars * 6, tick: wall.tick, time: wall.tick * BATTLE_STEP })
    }
    return selectHighlights(candidates).map((c, i) => {
      const actor = this.unit(c.actor)!
      const start = Math.max(0, Math.min(c.tick - 138, this.tick - length))
      const end = Math.min(this.tick, start + length)
      const first = Math.max(0, this.frames.findIndex(f => f.tick > start) - 1)
      const last = this.frames.findIndex(f => f.tick >= end)
      return { ...c, id: matchId + '-' + i, owner: careerKey(actor.id, actor.name), turn, city: this.city,
        friendlyName: this.friendlyName, enemyName: this.enemyName,
        won: this.winner === 'shu', officers: this.officers, samples: this.frames.slice(first, last + 1),
        cues: this.cues.filter(cue => cue.tick >= start && cue.tick <= end) }
    })
  }
}
