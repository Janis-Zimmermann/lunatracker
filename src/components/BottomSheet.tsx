import { useEffect, useRef } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import { X } from 'lucide-react'

type Props = {
  title: string
  eyebrow?: string
  open: boolean
  onClose: () => void
  children: ReactNode
  className?: string
}

export default function BottomSheet({ title, eyebrow, open, onClose, children, className = '' }: Props) {
  const touchStart = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  function onTouchEnd(event: TouchEvent<HTMLElement>) {
    if (touchStart.current === null) return
    const delta = event.changedTouches[0].clientY - touchStart.current
    touchStart.current = null
    if (delta > 80) onClose()
  }

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        className={`native-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onTouchStart={(event) => { touchStart.current = event.touches[0].clientY }}
        onTouchEnd={onTouchEnd}
      >
        <div className="sheet-handle" />
        <div className="native-sheet-heading">
          <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Schliessen"><X size={20} /></button>
        </div>
        <div className="native-sheet-content">{children}</div>
      </section>
    </div>
  )
}
