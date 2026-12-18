export interface RobotPose {
  /** Horizontal offset in half-viewport-width units (-1 = left edge, +1 = right edge). */
  x: number
  /** Vertical offset in half-viewport-height units (-1 = bottom, +1 = top). */
  y: number
  /** Robot height share relative to visible frustum height (`fh`). */
  s: number
  /** Y-axis rotation in radians. */
  yaw: number
  /** X-axis rotation in radians. */
  pitch: number
  /** Z-axis rotation in radians. */
  roll: number
}

export interface CrossfadeState {
  toMid: number
  toEnd: number
  heroOpacity: number
  heroScale: number
  heroTranslateY: number
  midOpacity: number
  endOpacity: number
  navScrolled: boolean
  pauseHeroFx: boolean
}

export const MOBILE_BREAKPOINT_PX = 820

export const DESKTOP_POSES: readonly RobotPose[] = [
  // 1. Hero — framed in right margin so centered hero typography stays crisp
  { x: 0.62, y: 0.08, s: 0.54, yaw: -0.35, pitch: 0.04, roll: 0.04 },
  // 2. Features / Intro
  { x: -0.64, y: -0.48, s: 0.38, yaw: 0.48, pitch: 0.1, roll: -0.08 },
  // 3. How It Works / Product Demo
  { x: 0.54, y: -0.42, s: 0.42, yaw: -0.42, pitch: 0.14, roll: 0.08 },
  // 4. Solutions / Pricing
  { x: 0.44, y: -0.62, s: 0.44, yaw: -0.3, pitch: -0.04, roll: 0.06 },
  // 5. AI & Security / Use Cases
  { x: -0.48, y: -0.36, s: 0.5, yaw: 0.45, pitch: 0.08, roll: -0.05 },
  // 6. CTA / Footer
  { x: -0.66, y: 0.42, s: 0.42, yaw: 0.32, pitch: -0.1, roll: 0.04 },
]

export const MOBILE_POSES: readonly RobotPose[] = [
  { x: 0.52, y: 0.44, s: 0.18, yaw: -0.32, pitch: 0.04, roll: 0.03 },
  { x: -0.52, y: -0.58, s: 0.15, yaw: 0.42, pitch: 0.08, roll: -0.05 },
  { x: 0.5, y: -0.54, s: 0.16, yaw: -0.38, pitch: 0.1, roll: 0.05 },
  { x: 0.46, y: -0.6, s: 0.16, yaw: -0.28, pitch: -0.03, roll: 0.04 },
  { x: -0.48, y: -0.5, s: 0.17, yaw: 0.38, pitch: 0.06, roll: -0.04 },
  { x: -0.52, y: 0.4, s: 0.16, yaw: 0.28, pitch: -0.08, roll: 0.03 },
]

export function computeRobotWorldScale(s: number, fw: number, fh: number): number {
  if (fw >= fh) return s * fh
  return Math.min(s * fh, s * fw * 1.65)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 === edge0) return value >= edge1 ? 1 : 0
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

export function dampFactor(
  rate: number,
  dt: number,
  reducedMotion: boolean,
): number {
  if (reducedMotion) return 1
  const safeDt = clamp(dt, 0, 0.05)
  return 1 - Math.exp(-rate * safeDt)
}

export function computeCrossfades(args: {
  scrollY: number
  innerHeight: number
  endTop: number
}): CrossfadeState {
  const h = Math.max(1, args.innerHeight)
  const y = Math.max(0, args.scrollY)
  const endTop = Math.max(h * 1.4, args.endTop)

  const toMid = smoothstep(0.15 * h, 1.05 * h, y)
  const toEnd = smoothstep(endTop - 1.1 * h, endTop - 0.1 * h, y)

  return {
    toMid,
    toEnd,
    heroOpacity: 1 - toMid,
    heroScale: 1 + 0.08 * toMid,
    heroTranslateY: -0.06 * y,
    midOpacity: toMid * (1 - toEnd),
    endOpacity: toEnd,
    navScrolled: y > 0.5 * h,
    pauseHeroFx: toMid >= 0.999,
  }
}

/**
 * Compute up to 6 monotonic scroll anchors from measured page section tops,
 * falling back proportionally across `0..maxScroll` on shorter secondary pages.
 */
export function buildSectionAnchors(args: {
  sectionTops: number[]
  sectionCenters: number[]
  lastSectionTop: number
  innerHeight: number
  maxScroll: number
}): number[] {
  const h = Math.max(1, args.innerHeight)
  const maxScroll = Math.max(1, args.maxScroll)
  const tops = args.sectionTops
  const centers = args.sectionCenters

  const raw =
    tops.length >= 4
      ? [
          0,
          (tops[1] ?? h * 0.8) + 0.2 * h,
          (centers[2] ?? h * 1.8) - 0.5 * h,
          (tops[3] ?? h * 2.6) + 0.3 * h,
          (tops[4] ?? tops[tops.length - 1] ?? maxScroll * 0.8) + 0.3 * h,
          Math.min(Math.max(0, args.lastSectionTop), maxScroll),
        ]
      : [
          0,
          maxScroll * 0.2,
          maxScroll * 0.4,
          maxScroll * 0.6,
          maxScroll * 0.8,
          maxScroll,
        ]

  // Guarantee strictly non-decreasing anchors bounded within [0, maxScroll]
  const anchors: number[] = []
  let prev = 0
  for (let i = 0; i < raw.length; i++) {
    const clamped = i === 0 ? 0 : clamp(raw[i], prev, maxScroll)
    anchors.push(clamped)
    prev = clamped
  }
  return anchors
}

export function interpolateRobotPose(
  anchors: readonly number[],
  poses: readonly RobotPose[],
  scrollY: number,
): RobotPose {
  if (poses.length === 0) {
    return { x: 0, y: 0, s: 0.4, yaw: 0, pitch: 0, roll: 0 }
  }
  if (anchors.length === 0 || scrollY <= anchors[0]) {
    return { ...poses[0] }
  }
  const lastIdx = Math.min(anchors.length, poses.length) - 1
  if (scrollY >= anchors[lastIdx]) {
    return { ...poses[lastIdx] }
  }

  for (let i = 0; i < lastIdx; i++) {
    const a = anchors[i]
    const b = anchors[i + 1]
    if (scrollY <= b) {
      const span = b - a
      const t = span <= 1e-3 ? 1 : easeInOutCubic((scrollY - a) / span)
      const p0 = poses[i]
      const p1 = poses[i + 1]
      return {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        s: p0.s + (p1.s - p0.s) * t,
        yaw: p0.yaw + (p1.yaw - p0.yaw) * t,
        pitch: p0.pitch + (p1.pitch - p0.pitch) * t,
        roll: p0.roll + (p1.roll - p0.roll) * t,
      }
    }
  }

  return { ...poses[lastIdx] }
}
