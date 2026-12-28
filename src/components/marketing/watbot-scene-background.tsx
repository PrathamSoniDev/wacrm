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
import type { HeroRippleController } from '@/lib/motion/hero-ripple-webgl'
import type { WatBot3DController } from '@/lib/motion/watbot-robot-3d'

interface WatBotSceneBackgroundProps {
  modelUrl?: string
}

const SOFTWARE_RENDERER_RE =
  /swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen/i

/**
 * Detects whether the browser has a hardware-accelerated WebGL context.
 * Returns false on headless/software renderers (e.g. SwiftShader) so we
 * never stall the main thread compiling shaders or running 60fps CPU WebGL.
 */
function hasHardwareAcceleratedWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas')
    const opts: WebGLContextAttributes = { failIfMajorPerformanceCaveat: true }
    const gl =
      (canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl', opts) as WebGLRenderingContext | null)
    if (!gl) return false

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info')
    if (debugInfo) {
      const renderer = String(
        gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '',
      )
      if (SOFTWARE_RENDERER_RE.test(renderer)) {
        gl.getExtension('WEBGL_lose_context')?.loseContext()
        return false
      }
    }

    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/**
 * Fixed full-viewport atmospheric + WebGL + Three.js background stack
 * positioned cleanly at `z-index: 0` behind all WatBot page content.
 *
 * Scroll crossfades run immediately with zero WebGL/Three.js bundle cost.
 * Heavy 3D & WebGL ripple modules are dynamically imported only on
 * hardware-accelerated devices after first interaction or idle time.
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

    const canRunWebGL = !reducedMotion && hasHardwareAcceleratedWebGL()
    if (!canRunWebGL) {
      heroCanvas.style.display = 'none'
      robotCanvas.style.display = 'none'
    }

    let cancelled = false
    let webglStarted = false
    let rafId = 0
    let idleId: number | null = null
    let fallbackTimer: number | null = null
    let rippleCtrl: HeroRippleController | null = null
    let robotCtrl: WatBot3DController | null = null

    let lastScrollY = window.scrollY
    let lastScrollTs = performance.now()
    let latestInstantVel = 0
    let latestPauseHero = false

    const applyScrollState = () => {
      const y = window.scrollY
      const now = performance.now()
      const dtMs = Math.max(8, now - lastScrollTs)
      latestInstantVel = ((y - lastScrollY) / dtMs) * 1000
      lastScrollY = y
      lastScrollTs = now

      const h = Math.max(window.innerHeight, 1)
      const cf = computeCrossfades({
        scrollY: y,
        innerHeight: h,
        endTop: endTopRef.current,
      })
      latestPauseHero = cf.pauseHeroFx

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
        robotCtrl.setScrollVelocity(latestInstantVel)
        if (reducedMotion) {
          robotCtrl.step(0.016, 0)
        }
      }
    }

    syncScrollRef.current = applyScrollState

    measureSections()
    applyScrollState()

    const clearDeferredTriggers = () => {
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
        idleId = null
      }
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer)
        fallbackTimer = null
      }
      window.removeEventListener('pointermove', onFirstInteract)
      window.removeEventListener('scroll', onFirstInteract)
      window.removeEventListener('touchstart', onFirstInteract)
      window.removeEventListener('keydown', onFirstInteract)
    }

    const startWebGLScene = () => {
      if (cancelled || webglStarted || reducedMotion || !canRunWebGL) return
      webglStarted = true
      clearDeferredTriggers()

      Promise.all([
        import('@/lib/motion/hero-ripple-webgl'),
        import('@/lib/motion/watbot-robot-3d'),
      ])
        .then(([rippleMod, robotMod]) => {
          if (cancelled) return

          rippleCtrl = rippleMod.createHeroRippleLens(heroCanvas)
          if (!rippleCtrl) {
            heroCanvas.style.display = 'none'
          } else {
            heroCanvas.style.display = 'block'
            rippleCtrl.setPaused(latestPauseHero || reducedMotion)
          }

          robotCtrl = robotMod.createWatBotRobot3D(robotCanvas, {
            modelUrl,
            reducedMotion,
          })
          if (!robotCtrl) {
            robotCanvas.style.display = 'none'
          } else {
            robotCanvas.style.display = 'block'
          }

          applyScrollState()

          let lastFrameTime = performance.now()
          const startTime = lastFrameTime

          const tick = (now: number) => {
            if (cancelled) return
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
        })
        .catch(() => {
          heroCanvas.style.display = 'none'
          robotCanvas.style.display = 'none'
        })
    }

    function onFirstInteract() {
      startWebGLScene()
    }

    if (canRunWebGL) {
      window.addEventListener('pointermove', onFirstInteract, {
        once: true,
        passive: true,
      })
      window.addEventListener('scroll', onFirstInteract, {
        once: true,
        passive: true,
      })
      window.addEventListener('touchstart', onFirstInteract, {
        once: true,
        passive: true,
      })
      window.addEventListener('keydown', onFirstInteract, {
        once: true,
        passive: true,
      })

      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(startWebGLScene, { timeout: 2500 })
      } else {
        fallbackTimer = window.setTimeout(startWebGLScene, 1500)
      }
    }

    const onScroll = () => applyScrollState()
    const onResize = () => {
      measureSections()
      rippleCtrl?.resize()
      robotCtrl?.resize()
      applyScrollState()
    }

    const onPointerMove = (e: PointerEvent) => {
      if (reducedMotion || (!rippleCtrl && !robotCtrl)) return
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
      if (reducedMotion) {
        clearDeferredTriggers()
        heroCanvas.style.display = 'none'
        rippleCtrl?.setPaused(true)
      } else if (rippleCtrl) {
        heroCanvas.style.display = 'block'
        rippleCtrl.setPaused(latestPauseHero)
      }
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

    return () => {
      cancelled = true
      clearDeferredTriggers()
      if (rafId) window.cancelAnimationFrame(rafId)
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
