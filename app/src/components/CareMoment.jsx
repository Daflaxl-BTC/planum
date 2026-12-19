import { useCallback, useEffect, useRef, useState } from 'react'
import { MOMENTS } from '../lib/momentArt.js'
import { hapticSuccess } from '../lib/haptics.js'

// Kurzer Vollbild-Moment nach einer Pflegeaktion (Muster wie bei Kaffeekumpel): erscheint sofort,
// dauert unter zwei Sekunden und räumt sich selbst ab. Ein Tipp überspringt ihn. Mit
// "Bewegung reduzieren" bleibt nur die Textzeile.

const EVENT = 'planum:care-moment'

export function playCareMoment(action, name) {
  if (typeof window === 'undefined' || !MOMENTS[action]) return
  window.dispatchEvent(new CustomEvent(EVENT, {
    detail: { action, name: name || null, id: `${Date.now()}-${Math.random()}` },
  }))
}

export default function CareMomentLayer() {
  const [moment, setMoment] = useState(null)
  useEffect(() => {
    const onMoment = (e) => setMoment(e.detail)
    window.addEventListener(EVENT, onMoment)
    return () => window.removeEventListener(EVENT, onMoment)
  }, [])
  const done = useCallback(() => setMoment(null), [])
  if (!moment) return null
  return <MomentOverlay key={moment.id} moment={moment} onDone={done} />
}

function prefersReducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

function MomentOverlay({ moment, onDone }) {
  const spec = MOMENTS[moment.action]
  const canvasRef = useRef(null)
  const finished = useRef(false)
  const [reduce] = useState(prefersReducedMotion)
  const [visible, setVisible] = useState(false)
  const [captionOn, setCaptionOn] = useState(false)
  const title = spec.title
  const sub = moment.name ? spec.sub(moment.name) : null

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    setVisible(false)
    setTimeout(onDone, 210)
  }, [onDone])

  useEffect(() => {
    hapticSuccess()
    const show = requestAnimationFrame(() => setVisible(true))
    const caption = setTimeout(() => setCaptionOn(true), reduce ? 50 : spec.caption * 1000)
    const end = setTimeout(finish, (reduce ? 1.4 : spec.duration) * 1000)
    const onKey = (e) => { if (e.key === 'Escape') finish() }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(show)
      clearTimeout(caption)
      clearTimeout(end)
      window.removeEventListener('keydown', onKey)
    }
  }, [finish, reduce, spec])

  useEffect(() => {
    if (reduce) return undefined
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return undefined
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let w = 0, h = 0
    const size = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    size()
    let start = null
    let frame = 0
    const draw = (now) => {
      if (start === null) start = now
      const t = (now - start) / 1000
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      try { spec.draw(ctx, w, h, t) } catch { return }
      if (t < spec.duration + 0.3) frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', size)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', size)
    }
  }, [reduce, spec])

  return (
    <div
      onClick={finish}
      className={`fixed inset-0 z-[80] select-none transition-opacity ${visible ? 'opacity-100 duration-150 ease-out' : 'opacity-0 duration-200 ease-in'}`}
      style={{ background: 'rgba(251, 247, 238, 0.96)' }}
      data-testid="care-moment"
      data-action={moment.action}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />
      <div
        className="absolute inset-x-0 px-8 flex justify-center pointer-events-none"
        style={{ top: `max(calc(env(safe-area-inset-top) + 28px), ${Math.round(spec.top * 100)}%)` }}
      >
        <div
          className="relative text-center"
          style={{
            opacity: captionOn ? 1 : 0,
            transform: captionOn ? 'none' : 'scale(.92)',
            transition: 'opacity .25s ease-out, transform .35s cubic-bezier(.2, 1.4, .4, 1)',
          }}
        >
          <div className="absolute -inset-x-10 -inset-y-6 rounded-full bg-paper-100/90 blur-xl" aria-hidden="true" />
          <p className="relative font-display text-[40px] leading-tight text-forest-900">{title}</p>
          {sub && <p className="relative text-lg font-medium text-sage-700 mt-1.5 max-w-[19rem] mx-auto">{sub}</p>}
        </div>
      </div>
      <button type="button" onClick={finish} className="sr-only">Schließen</button>
      <p className="sr-only" role="status" aria-live="polite">{[title, sub].filter(Boolean).join(' ')}</p>
    </div>
  )
}
