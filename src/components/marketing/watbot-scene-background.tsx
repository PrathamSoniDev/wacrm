'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import {
  buildSectionAnchors,
  computeCrossfades,
  DESKTOP_POSES,
  interpolateRobotPose,
  MOBILE_BREAKPOINT_PX,
  MOBILE_POSES,
} from '@/lib/motion/scene-math'
import {
  createHeroRippleLens,
  type HeroRippleController,
} from '@/lib/motion/hero-ripple-webgl'
import {
  createWatBotRobot3D,
  type WatBot3DController,
} from '@/lib/motion/watbot-robot-3d'

interface WatBotSceneBackgroundProps {
  modelUrl?: string
}

/**
 * Fixed full-viewport atmospheric + WebGL + Three.js background stack
 * positioned cleanly at `z-index: 0` behind all WatBot page content.
 */
export function WatBotSceneBackground({
  modelUrl,
}: WatBotSceneBackgroundProps) {
  const pathname = usePathname()
  const heroLayerRef = useRef<HTMLDivElement>(null)
  const midLayerRef = useRef<HTMLDivElement>(null)
  const endLayerRef = useRef<HTMLDivElement>(null)
  const heroCanvasRef = useRef<HTMLCanvasElement>(null)
  const robotCanvasRef = useRef<HTMLCanvasElement>(null)

  const anchorsRef = useRef<number[]>([0, 400, 800, 1200, 1600, 2000])
  const endTopRef = useRef<number>(2000)
  const syncScrollRef = useRef<(() => void) | null>(null)

  const measureSections = () => {
    const h = Math.max(window.innerHeight, 1)
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - h,
    )
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('[data-wb-section]'),
    )
    const sectionTops: number[] = []
    const sectionCenters: number[] = []
    for (const el of sections) {
      const rect = el.getBoundingClientRect()
      const top = rect.top + window.scrollY
      sectionTops.push(top)
      sectionCenters.push(top + rect.height / 2)
    }

    const endEl = document.querySelector<HTMLElement>('[data-wb-end]')
    const lastSectionTop = endEl
      ? endEl.getBoundingClientRect().top + window.scrollY
      : (sectionTops.at(-1) ?? maxScroll)

    endTopRef.current = Math.max(h * 1.4, lastSectionTop)
    anchorsRef.current = buildSectionAnchors({
      sectionTops,
      sectionCenters,
      lastSectionTop,
      innerHeight: h,
      maxScroll,
    })
  }

  // Re-measure scroll anchors when route changes
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      measureSections()
      syncScrollRef.current?.()
    })
    return () => window.cancelAnimationFrame(raf)
  }, [pathname])

  useEffect(() => {
    const heroCanvas = heroCanvasRef.current
    const robotCanvas = robotCanvasRef.current
    if (!heroCanvas || !robotCanvas) return

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reducedMotion = motionQuery.matches

    let rippleCtrl: HeroRippleController | null = null
    if (!reducedMotion) {
      rippleCtrl = createHeroRippleLens(heroCanvas)
      if (!rippleCtrl) {
        heroCanvas.style.display = 'none'
      }
    } else {
      heroCanvas.style.display = 'none'
    }

    const robotCtrl: WatBot3DController | null = createWatBotRobot3D(
      robotCanvas,
      { modelUrl, reducedMotion },
    )

    let lastScrollY = window.scrollY
    let lastScrollTs = performance.now()

    const applyScrollState = () => {
      const y = window.scrollY
      const now = performance.now()
      const dtMs = Math.max(8, now - lastScrollTs)
      const instantVel = ((y - lastScrollY) / dtMs) * 1000
      lastScrollY = y
      lastScrollTs = now

      const h = Math.max(window.innerHeight, 1)
      const cf = computeCrossfades({
        scrollY: y,
        innerHeight: h,
        endTop: endTopRef.current,
      })

      if (heroLayerRef.current) {
        heroLayerRef.current.style.opacity = String(cf.heroOpacity)
        heroLayerRef.current.style.transform = reducedMotion
          ? 'none'
          : `scale(${cf.heroScale}) translate3d(0, ${cf.heroTranslateY}px, 0)`
      }
      if (midLayerRef.current) {
        midLayerRef.current.style.opacity = String(cf.midOpacity)
      }
      if (endLayerRef.current) {
        endLayerRef.current.style.opacity = String(cf.endOpacity)
      }

      const nav = document.querySelector<HTMLElement>('[data-wb-navbar]')
      if (nav) {
        nav.classList.toggle('scrolled', cf.navScrolled)
      }

      rippleCtrl?.setPaused(cf.pauseHeroFx || reducedMotion)

      if (robotCtrl) {
        const poses =
          window.innerWidth <= MOBILE_BREAKPOINT_PX
            ? MOBILE_POSES
            : DESKTOP_POSES
        const pose = interpolateRobotPose(anchorsRef.current, poses, y)
        robotCtrl.setTargetPose(pose)
        robotCtrl.setScrollVelocity(instantVel)
        if (reducedMotion) {
          robotCtrl.step(0.016, 0)
        }
      }
    }

    syncScrollRef.current = applyScrollState

    measureSections()
    applyScrollState()

    const onScroll = () => applyScrollState()
    const onResize = () => {
      measureSections()
      rippleCtrl?.resize()
      robotCtrl?.resize()
      applyScrollState()
    }

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion) return
      const w = Math.max(window.innerWidth, 1)
      const h = Math.max(window.innerHeight, 1)
      const nx = (e.clientX / w) * 2 - 1
      const ny = (e.clientY / h) * 2 - 1
      rippleCtrl?.setPointer(nx, ny, true)
      robotCtrl?.setPointer(nx, ny)
    }

    const onPointerLeave = () => {
      rippleCtrl?.setPointer(0, 0, false)
      robotCtrl?.setPointer(0, 0)
    }

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches
      if (heroCanvas) {
        heroCanvas.style.display = reducedMotion || !rippleCtrl ? 'none' : 'block'
      }
      rippleCtrl?.setPaused(reducedMotion)
      robotCtrl?.setReducedMotion(reducedMotion)
      applyScrollState()
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onPointerLeave)
    motionQuery.addEventListener('change', onMotionChange)

    const resizeObserver = new ResizeObserver(() => {
      measureSections()
      applyScrollState()
    })
    resizeObserver.observe(document.body)

    const themeObserver = new MutationObserver(() => {
      rippleCtrl?.refreshTheme()
      robotCtrl?.refreshTheme()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-mode', 'data-theme'],
    })

    let rafId = 0
    let lastFrameTime = performance.now()
    const startTime = lastFrameTime

    const tick = (now: number) => {
      const dt = (now - lastFrameTime) / 1000
      const elapsed = (now - startTime) / 1000
      lastFrameTime = now

      if (!reducedMotion) {
        rippleCtrl?.step(dt, elapsed)
      }
      robotCtrl?.step(dt, elapsed)

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointerMove)
      document.documentElement.removeEventListener('pointerleave', onPointerLeave)
      motionQuery.removeEventListener('change', onMotionChange)
      resizeObserver.disconnect()
      themeObserver.disconnect()
      rippleCtrl?.dispose()
      robotCtrl?.dispose()
      syncScrollRef.current = null
    }
  }, [modelUrl])

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ backgroundColor: 'var(--wb-bg)' }}
    >
      {/* Layer 1: Hero Atmospheric Backdrop + WebGL 1 Hover Ripple Lens */}
      <div
        ref={heroLayerRef}
        className="absolute inset-0 will-change-[opacity,transform]"
        style={{
          background:
            'radial-gradient(ellipse 80% 55% at 65% 25%, var(--wb-accent-soft), transparent 70%), var(--wb-bg)',
        }}
      >
        <canvas
          ref={heroCanvasRef}
          id="watbot-hero-fx"
          className="h-full w-full block"
        />
      </div>

      {/* Layer 2: Clean Flat Mid-Page Vertical Gradient */}
      <div
        ref={midLayerRef}
        className="absolute inset-0 opacity-0 will-change-[opacity]"
        style={{
          background:
            'linear-gradient(180deg, var(--wb-bg) 0%, var(--wb-bg-mid) 52%, var(--wb-bg) 100%)',
        }}
      />

      {/* Layer 3: Deeper Footer / CTA Atmospheric Backdrop */}
      <div
        ref={endLayerRef}
        className="absolute inset-0 opacity-0 will-change-[opacity]"
        style={{
          background:
            'linear-gradient(180deg, var(--wb-bg-mid) 0%, var(--wb-bg-deep) 65%, var(--wb-bg-deep) 100%)',
        }}
      >
        <div
          className="absolute inset-x-0 bottom-0 h-56"
          style={{
            background:
              'linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.28) 100%)',
          }}
        />
      </div>

      {/* Layer 4: 3D WatBot Robot (Three.js Transparent Canvas) */}
      <canvas
        ref={robotCanvasRef}
        id="watbot-3d-canvas"
        className="absolute inset-0 h-full w-full block"
      />
    </div>
  )
}
