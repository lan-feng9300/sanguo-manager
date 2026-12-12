import type { CareerClip } from './highlights'

export type ShelfEntry = { clip: CareerClip; locked: boolean }
export type ClipShelf = { entries: ShelfEntry[]; overflow: CareerClip[] }
export const emptyShelf = (): ClipShelf => ({ entries: [], overflow: [] })
export class ShelfCapacityError extends Error {}
export const CLIP_LIMIT = 3
export const SHELF_BYTES = 8 * 1024 * 1024
export const CLIP_BYTES = 256 * 1024

// Upper bound on UTF-8 bytes for our JSON: ASCII occupies one byte, other UTF-16
// units at most three. Count a surrogate pair conservatively as six.
function bytes(value: unknown) {
  const text = JSON.stringify(value)
  return text.length + 2 * (text.match(/[^\x00-\x7f]/g)?.length ?? 0)
}

function validClip(clip: CareerClip) {
  return typeof clip.id === 'string' && typeof clip.owner === 'string' && typeof clip.actor === 'string' &&
    typeof clip.caption === 'string' && typeof clip.title === 'string' && typeof clip.city === 'string' &&
    ['top', 'mid', 'bot'].includes(clip.lane) && Number.isFinite(clip.time) && Number.isFinite(clip.tick) &&
    Array.isArray(clip.officers) && clip.officers.length <= 32 && clip.officers.some(o => o.id === clip.actor) &&
    clip.officers.every(o => typeof o.name === 'string' && typeof o.id === 'string') &&
    Array.isArray(clip.cues) && clip.cues.every(c => Number.isFinite(c.tick) && typeof c.event.kind === 'string') &&
    Array.isArray(clip.samples) && clip.samples.length > 1 && clip.samples.length < 400 &&
    clip.samples.every((frame, i) => Number.isFinite(frame.tick) && (!i || frame.tick > clip.samples[i - 1].tick) &&
      Array.isArray(frame.zones) && frame.poses.length === clip.officers.length &&
      frame.poses.every(p => Array.isArray(p) && p.length === 10 && p.slice(0, 5).every(Number.isFinite))) &&
    bytes(clip) <= CLIP_BYTES
}

export function readShelf(raw?: string): ClipShelf {
  if (!raw) return emptyShelf()
  if (typeof raw !== 'string' || raw.length > SHELF_BYTES) throw new Error('集锦库大小异常')
  const data: ClipShelf = JSON.parse(raw)
  if (!Array.isArray(data.entries) || !Array.isArray(data.overflow) || data.overflow.length > 2 ||
    !data.entries.every(e => typeof e.locked === 'boolean' && validClip(e.clip)) ||
    !data.overflow.every(validClip)) throw new Error('集锦库格式异常')
  return data
}

export function forOfficer(shelf: ClipShelf, owner: string) {
  return shelf.entries.filter(e => e.clip.owner === owner)
}

// Newest first. Keep the latest three per officer, never evict a locked entry.
// Overflow is only for reviewing the latest report when an officer has three locks.
export function archive(shelf: ClipShelf, clips: CareerClip[], budget = SHELF_BYTES): ClipShelf {
  const entries = [...shelf.entries]
  const overflow: CareerClip[] = []
  for (const clip of clips.slice(0, 2)) {
    if (entries.some(e => e.clip.id === clip.id)) continue
    if (!validClip(clip)) throw new ShelfCapacityError('片段异常或超过 256 KiB，仅本场可回看')
    const own = entries.filter(e => e.clip.owner === clip.owner)
    if (own.length >= CLIP_LIMIT) {
      const oldest = own.reverse().find(e => !e.locked)
      if (!oldest) { overflow.push(clip); continue }
      entries.splice(entries.indexOf(oldest), 1)
    }
    entries.unshift({ clip, locked: false })
  }
  const next = { entries, overflow }
  let used = bytes(next)
  for (let i = entries.length - 1; used > budget && i >= 0; i--) {
    if (entries[i].locked || clips.some(c => c.id === entries[i].clip.id)) continue
    used -= bytes(entries[i])
    entries.splice(i, 1)
  }
  if (used > budget) throw new ShelfCapacityError('集锦库已满，已收藏片段保留')
  return next
}

export function setLocked(shelf: ClipShelf, clip: CareerClip, locked: boolean): ClipShelf {
  if (!shelf.entries.some(e => e.clip.id === clip.id)) {
    if (!locked) return shelf
    const next = archive(shelf, [clip])
    if (next.overflow.length) throw new ShelfCapacityError('该将已收藏 3 段，请先在武将详情取消一段收藏')
    next.overflow = shelf.overflow.filter(c => c.id !== clip.id)
    if (bytes(next) > SHELF_BYTES) throw new ShelfCapacityError('集锦库已满')
    shelf = next
  }
  return { ...shelf, entries: shelf.entries.map(e => e.clip.id === clip.id ? { ...e, locked } : e) }
}
