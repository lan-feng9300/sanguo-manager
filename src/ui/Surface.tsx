import { useEffect, useRef } from 'react'
export function Surface({
  draw,
  label,
}: {
  draw: (c: CanvasRenderingContext2D, w: number, h: number, t: number) => void
  label: string
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    fn = useRef(draw)
  fn.current = draw
  useEffect(() => {
    const cv = ref.current!,
      c = cv.getContext('2d')
    if (!c) return
    let id = 0,
      w = 1,
      h = 1
    const fit = () => {
      w = cv.clientWidth
      h = cv.clientHeight
      const d = Math.min(devicePixelRatio, 2)
      cv.width = Math.max(1, Math.round(w * d))
      cv.height = Math.max(1, Math.round(h * d))
      c.setTransform(cv.width / (w || 1), 0, 0, cv.height / (h || 1), 0, 0)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(cv)
    fit()
    const frame = (ms: number) => {
      if (w && h) fn.current(c, w, h, ms / 1000)
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(id)
      ro.disconnect()
    }
  }, [])
  return <canvas ref={ref} role="img" aria-label={label} />
}
