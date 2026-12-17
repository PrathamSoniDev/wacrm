import { describe, expect, it } from 'vitest'
import {
  buildSectionAnchors,
  computeCrossfades,
  dampFactor,
  DESKTOP_POSES,
  easeInOutCubic,
  interpolateRobotPose,
  MOBILE_POSES,
  smoothstep,
} from './scene-math'

describe('WatBot 3D & WebGL scene math', () => {
  it('computes smoothstep and easeInOutCubic boundaries accurately', () => {
    expect(smoothstep(10, 20, 5)).toBe(0)
    expect(smoothstep(10, 20, 15)).toBe(0.5)
    expect(smoothstep(10, 20, 25)).toBe(1)

    expect(easeInOutCubic(0)).toBe(0)
    expect(easeInOutCubic(0.5)).toBe(0.5)
    expect(easeInOutCubic(1)).toBe(1)
  })

  it('computes hero -> mid -> footer crossfades and nav scroll states', () => {
    const top = computeCrossfades({
      scrollY: 0,
      innerHeight: 1000,
      endTop: 4000,
    })
    expect(top.heroOpacity).toBe(1)
    expect(top.midOpacity).toBe(0)
    expect(top.endOpacity).toBe(0)
    expect(top.navScrolled).toBe(false)
    expect(top.pauseHeroFx).toBe(false)

    const mid = computeCrossfades({
      scrollY: 1600,
      innerHeight: 1000,
      endTop: 4000,
    })
    expect(mid.heroOpacity).toBe(0)
    expect(mid.midOpacity).toBe(1)
    expect(mid.endOpacity).toBe(0)
    expect(mid.navScrolled).toBe(true)
    expect(mid.pauseHeroFx).toBe(true)

    const footer = computeCrossfades({
      scrollY: 4000,
      innerHeight: 1000,
      endTop: 4000,
    })
    expect(footer.midOpacity).toBe(0)
    expect(footer.endOpacity).toBe(1)
  })

  it('builds monotonic section anchors for both long and short pages', () => {
    const longAnchors = buildSectionAnchors({
      sectionTops: [0, 900, 1800, 2700, 3600, 4500],
      sectionCenters: [450, 1350, 2250, 3150, 4050, 4950],
      lastSectionTop: 4500,
      innerHeight: 900,
      maxScroll: 4800,
    })
    expect(longAnchors).toHaveLength(6)
    for (let i = 1; i < longAnchors.length; i++) {
      expect(longAnchors[i]).toBeGreaterThanOrEqual(longAnchors[i - 1])
    }

    const shortAnchors = buildSectionAnchors({
      sectionTops: [0, 500],
      sectionCenters: [250, 750],
      lastSectionTop: 600,
      innerHeight: 900,
      maxScroll: 1000,
    })
    expect(shortAnchors).toEqual([0, 200, 400, 600, 800, 1000])
  })

  it('interpolates poses between adjacent anchors on desktop and mobile', () => {
    const anchors = [0, 1000, 2000, 3000, 4000, 5000]
    const pose0 = interpolateRobotPose(anchors, DESKTOP_POSES, 0)
    expect(pose0).toEqual(DESKTOP_POSES[0])

    const poseMid = interpolateRobotPose(anchors, DESKTOP_POSES, 500)
    expect(poseMid.x).toBeCloseTo(
      (DESKTOP_POSES[0].x + DESKTOP_POSES[1].x) / 2,
      5,
    )

    const mobileLast = interpolateRobotPose(anchors, MOBILE_POSES, 9999)
    expect(mobileLast).toEqual(MOBILE_POSES[5])
  })

  it('snaps dampFactor to 1 when prefers-reduced-motion is active', () => {
    expect(dampFactor(3.2, 0.016, true)).toBe(1)
    const normal = dampFactor(3.2, 0.016, false)
    expect(normal).toBeGreaterThan(0)
    expect(normal).toBeLessThan(1)
  })
})
