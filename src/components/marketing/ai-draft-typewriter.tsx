'use client'

import { useEffect, useRef, useState } from 'react'

interface AiDraftTypewriterProps {
  text: string
}

/**
 * Smooth typewriter loop (22ms/char, 120ms/newline, 3.2s hold) triggered at 30%
 * visibility. Under reduced motion or SSR, renders the full text immediately.
 */
export function AiDraftTypewriter({ text }: AiDraftTypewriterProps) {
  const containerRef = useRef<HTMLSpanElement>(null)
  const [rendered, setRendered] = useState(text)
  const [active, setActive] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setActive(true)
          io.disconnect()
        }
      },
      { threshold: 0.3 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    let timer = 0
    let idx = 0

    const step = () => {
      if (cancelled) return
      idx += 1
      if (idx > text.length) {
        timer = window.setTimeout(() => {
          if (cancelled) return
          idx = 0
          setRendered('')
          timer = window.setTimeout(step, 260)
        }, 3200)
        return
      }
      setRendered(text.slice(0, idx))
      const ch = text[idx - 1]
      const delay = ch === '\n' ? 120 : 22
      timer = window.setTimeout(step, delay)
    }

    timer = window.setTimeout(() => {
      setRendered('')
      step()
    }, 500)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [active, text])

  return (
    <span ref={containerRef} className="whitespace-pre-line">
      {rendered}
    </span>
  )
}
