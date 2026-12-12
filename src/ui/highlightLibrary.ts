import { useEffect, useState } from 'react'
import { archive, emptyShelf, readShelf, setLocked, ShelfCapacityError, type ClipShelf } from '../core/clipShelf'
import type { CareerClip } from '../core/highlights'

type Edit = (shelf: ClipShelf) => ClipShelf
function library(key: string) {
  return { key, memory: emptyShelf(), warning: '', volatile: false,
    queue: Promise.resolve(), listeners: new Set<() => void>() }
}
const classic = library('v1')
const dynasty = library('dynasty-v1')
type Library = ReturnType<typeof library>

// A separate IndexedDB transaction cannot consume the Web Storage quota of the
// campaign save. Read-modify-write in one transaction also preserves other tabs' locks.
function transaction(slot: Library, edit?: Edit) {
  return new Promise<ClipShelf>((resolve, reject) => {
    const request = indexedDB.open('sanguo-manager-highlights', 1)
    let abandoned = false
    const fail = () => { abandoned = true; reject(new Error('集锦仅在本次会话可用')) }
    request.onerror = request.onblocked = fail
    request.onupgradeneeded = () => request.result.createObjectStore('career')
    request.onsuccess = () => {
      const db = request.result
      if (abandoned) { db.close(); return }
      try {
        const tx = db.transaction('career', edit ? 'readwrite' : 'readonly')
        const store = tx.objectStore('career')
        const read = store.get(slot.key)
        let next: ClipShelf
        tx.onabort = fail
        tx.oncomplete = () => resolve(next)
        read.onsuccess = () => {
          try {
            const current = readShelf(read.result)
            slot.memory = current
            next = edit ? edit(current) : current
            if (edit) store.put(JSON.stringify(next), slot.key)
          } catch (error) {
            reject(error)
            tx.abort()
          }
        }
      } catch { fail() }
      finally { db.close() }
    }
  })
}

function sync(slot: Library, edit?: Edit) {
  slot.queue = slot.queue.then(async () => {
    try {
      if (!slot.volatile) {
        try { slot.memory = await transaction(slot, edit) }
        catch (error) {
          if (error instanceof ShelfCapacityError) throw error
          slot.volatile = true
        }
      }
      if (slot.volatile && edit) slot.memory = edit(slot.memory)
      slot.warning = slot.volatile ? '集锦库不可用，仅本次会话保留' : ''
    } catch (error) {
      slot.warning = error instanceof Error ? error.message : '集锦保存失败'
    }
    for (const notify of slot.listeners) notify()
  })
}

export const saveHighlights = (clips: CareerClip[], isDynasty: boolean) =>
  sync(isDynasty ? dynasty : classic, shelf => archive(shelf, clips))

export const resetDynastyHighlights = () => sync(dynasty, emptyShelf)

export function useClipShelf(isDynasty: boolean) {
  const slot = isDynasty ? dynasty : classic
  const [, redraw] = useState(0)
  useEffect(() => {
    const notify = () => redraw(n => n + 1)
    slot.listeners.add(notify)
    sync(slot)
    return () => { slot.listeners.delete(notify) }
  }, [slot])
  return { shelf: slot.memory, warning: slot.warning, lock: (clip: CareerClip, locked: boolean) => sync(slot, s => setLocked(s, clip, locked)) }
}
