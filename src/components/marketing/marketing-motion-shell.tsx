'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'

const WatBotSceneBackground = dynamic(
  () => import('./watbot-scene-background').then((mod) => mod.WatBotSceneBackground),
  { ssr: false }
)

interface MarketingMotionShellProps {
  children: React.ReactNode
  modelUrl?: string
}

const HERO_STEPS: Array<{
  selector: string
  fromTransform: string
  fromOpacity: number
  delay: number
  duration: number
}> = [
  {
    selector: '[data-wb-hero-nav]',
    fromTransform: 'translateY(-8px)',
    fromOpacity: 1,
    delay: 0,
    duration: 380,
  },
  {
    selector: '[data-wb-hero-badge]',
    fromTransform: 'translateY(8px)',
    fromOpacity: 1,
    delay: 0,
    duration: 420,
  },
  {
    selector: '[data-wb-hero-title]',
    fromTransform: 'translateY(10px)',
    fromOpacity: 1,
    delay: 0,
    duration: 460,
  },
  {
    selector: '[data-wb-hero-sub]',
    fromTransform: 'translateY(8px)',
    fromOpacity: 1,
    delay: 40,
    duration: 420,
  },
  {
    selector: '[data-wb-hero-cta]',
    fromTransform: 'translateY(10px)',
    fromOpacity: 1,
    delay: 80,
    duration: 420,
  },
  {
    selector: '[data-wb-hero-preview]',
    fromTransform: 'translateY(16px) scale(0.985)',
    fromOpacity: 1,
    delay: 100,
    duration: 500,
  },
]

export function MarketingMotionShell({
  children,
  modelUrl,
}: MarketingMotionShellProps) {
  const pathname = usePathname()

  // One-shot hero entrance timeline via Web Animations API + 1500ms failsafe.
  // Starts at opacity: 1 so LCP/FCP text and above-the-fold preview paint immediately.
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const animations: Animation[] = []
    const touched: HTMLElement[] = []

    for (const step of HERO_STEPS) {
      const els = document.querySelectorAll<HTMLElement>(step.selector)
      els.forEach((el) => {
        if (typeof el.animate !== 'function') return
        touched.push(el)
        const anim = el.animate(
          [
            { opacity: step.fromOpacity, transform: step.fromTransform },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: step.duration,
            delay: step.delay,
            easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)',
            fill: 'backwards',
          },
        )
        animations.push(anim)
      })
    }

    const failsafe = window.setTimeout(() => {
      for (const anim of animations) {
        try {
          anim.finish()
        } catch {
          // Already finished or canceled
        }
      }
      for (const el of touched) {
        el.style.opacity = '1'
        el.style.transform = ''
      }
    }, 1500)

    return () => {
      window.clearTimeout(failsafe)
      for (const anim of animations) {
        anim.cancel()
      }
    }
  }, [pathname])

  // Scroll-driven reveal observer for `.wb-reveal` cards & section headers
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.wb-reveal'))
    if (nodes.length === 0) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('in'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in')
            observer.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.15 },
    )

    for (const node of nodes) {
      observer.observe(node)
    }

    return () => observer.disconnect()
  }, [pathname])

  return (
    <>
      <WatBotSceneBackground modelUrl={modelUrl} />
      <div className="wb-page-shell flex min-h-dvh-safe flex-col text-foreground">
        {children}
      </div>
    </>
  )
}
