import { useEffect, useRef, useState } from 'react'
import type { OverlayEventPayload } from '@shared/api'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

function normalize(x1: number, y1: number, x2: number, y2: number): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1)
  }
}

/**
 * Full-screen frozen-screenshot selection overlay. Drag to select, Esc or
 * right click to cancel. Sends the rect (CSS px = DIP) back to the main process.
 */
export default function RegionSelectView(): React.JSX.Element {
  const [image, setImage] = useState<string | null>(null)
  const [rect, setRect] = useState<Rect | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const draggingRef = useRef(false)

  useEffect(() => {
    const off = window.radar.dual.onEvent((e: OverlayEventPayload) => {
      if (e.type === 'region-image') setImage(e.image)
    })
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') void window.radar.dual.action('region-cancel')
    }
    window.addEventListener('keydown', onKey)
    return () => {
      off()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div
      className="region-root"
      style={{
        height: '100vh',
        cursor: 'crosshair',
        background: image ? `url(${image}) center / 100% 100% no-repeat` : '#101418'
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        startRef.current = { x: e.clientX, y: e.clientY }
        draggingRef.current = true
        setRect({ x: e.clientX, y: e.clientY, width: 0, height: 0 })
      }}
      onMouseMove={(e) => {
        if (!draggingRef.current || !startRef.current) return
        setRect(normalize(startRef.current.x, startRef.current.y, e.clientX, e.clientY))
      }}
      onMouseUp={(e) => {
        if (!draggingRef.current || !startRef.current) return
        draggingRef.current = false
        const r = normalize(startRef.current.x, startRef.current.y, e.clientX, e.clientY)
        if (r.width > 4 && r.height > 4) void window.radar.dual.action('region-selected', r)
        else setRect(null)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        void window.radar.dual.action('region-cancel')
      }}
    >
      {!image && <div className="region-hint">Preparing screenshot…</div>}
      {rect && (
        <>
          <div
            className="region-box"
            style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
          />
          <div
            className="region-size"
            style={{ left: rect.x + rect.width + 6, top: rect.y + rect.height + 6 }}
          >
            {rect.width} × {rect.height}
          </div>
        </>
      )}
      <div className="region-hint bottom">Drag to select · Esc or right-click to cancel</div>
    </div>
  )
}
