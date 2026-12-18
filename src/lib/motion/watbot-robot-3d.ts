import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  clamp,
  computeRobotWorldScale,
  dampFactor,
  DESKTOP_POSES,
  MOBILE_BREAKPOINT_PX,
  MOBILE_POSES,
  type RobotPose,
} from './scene-math'

interface ProceduralRobotParts {
  root: THREE.Group
  headGroup: THREE.Group
  haloGroup: THREE.Group
  eyeGroup: THREE.Group
  accentMaterials: THREE.MeshPhysicalMaterial[]
  emissiveMaterials: THREE.MeshStandardMaterial[]
}

function readBrandColors(): { accent: THREE.Color; bg: THREE.Color } {
  // Sample computed CSS colors via a temporary canvas so oklch()/var() resolve accurately
  const resolveCss = (cssVar: string, fallbackHex: string): THREE.Color => {
    try {
      const probe = document.createElement('div')
      probe.style.color = `var(${cssVar}, ${fallbackHex})`
      probe.style.display = 'none'
      document.body.appendChild(probe)
      const computed = getComputedStyle(probe).color
      probe.remove()

      const c2d = document.createElement('canvas').getContext('2d')
      if (c2d && computed) {
        c2d.fillStyle = computed
        const normalized = c2d.fillStyle
        return new THREE.Color(normalized)
      }
    } catch {
      // Fallback safely
    }
    return new THREE.Color(fallbackHex)
  }

  return {
    accent: resolveCss('--wb-accent', '#10b981'),
    bg: resolveCss('--wb-bg', '#0d1117'),
  }
}

/**
 * Procedural 3D WatBot Robot Mascot matching the WatBot brand identity:
 *   - Glossy platinum/white rounded head + curved obsidian visor
 *   - Glowing LED brand-accent curved eyes with subtle blink
 *   - Sleek headset ear pods + glowing antenna
 *   - Signature circular WhatsApp-inspired orbital speech-bubble halo ring
 *   - Compact hovering lower thruster pod with emissive core
 */
function buildProceduralWatBotRobot(
  accentColor: THREE.Color,
): ProceduralRobotParts {
  const root = new THREE.Group()
  const headGroup = new THREE.Group()
  const haloGroup = new THREE.Group()
  const eyeGroup = new THREE.Group()

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f4f7f5'),
    roughness: 0.18,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    iridescence: 0.45,
  })

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#07130f'),
    roughness: 0.12,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 0.35,
  })

  const haloMat = new THREE.MeshPhysicalMaterial({
    color: accentColor.clone(),
    emissive: accentColor.clone(),
    emissiveIntensity: 0.32,
    roughness: 0.18,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    iridescence: 0.45,
  })

  const ledMat = new THREE.MeshStandardMaterial({
    color: accentColor.clone().lerp(new THREE.Color('#ffffff'), 0.35),
    emissive: accentColor.clone(),
    emissiveIntensity: 2.1,
    roughness: 0.2,
    metalness: 0.1,
  })

  // --- Head assembly ---
  const headShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 36, 28),
    shellMat,
  )
  headShell.scale.set(1.18, 0.94, 0.92)
  headGroup.add(headShell)

  // Obsidian visor plate recessed on the front (+Z)
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), visorMat)
  visor.scale.set(1.06, 0.72, 0.48)
  visor.position.set(0, -0.01, 0.24)
  headGroup.add(visor)

  // Expressive curved LED eyes
  const eyeGeo = new THREE.TorusGeometry(0.072, 0.022, 14, 24, Math.PI)
  const leftEye = new THREE.Mesh(eyeGeo, ledMat)
  leftEye.position.set(-0.14, 0.01, 0.435)
  const rightEye = new THREE.Mesh(eyeGeo, ledMat)
  rightEye.position.set(0.14, 0.01, 0.435)
  eyeGroup.add(leftEye, rightEye)
  headGroup.add(eyeGroup)

  // Side headset ear pods + accent rings
  const earGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.11, 24)
  const earRingGeo = new THREE.TorusGeometry(0.12, 0.018, 12, 24)

  const leftEar = new THREE.Mesh(earGeo, shellMat)
  leftEar.rotation.z = Math.PI / 2
  leftEar.position.set(-0.56, 0, 0)
  const leftEarRing = new THREE.Mesh(earRingGeo, ledMat)
  leftEarRing.rotation.y = Math.PI / 2
  leftEarRing.position.set(-0.615, 0, 0)

  const rightEar = new THREE.Mesh(earGeo, shellMat)
  rightEar.rotation.z = Math.PI / 2
  rightEar.position.set(0.56, 0, 0)
  const rightEarRing = new THREE.Mesh(earRingGeo, ledMat)
  rightEarRing.rotation.y = Math.PI / 2
  rightEarRing.position.set(0.615, 0, 0)

  headGroup.add(leftEar, leftEarRing, rightEar, rightEarRing)

  // Antenna stem + glowing orb
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.032, 0.22, 16),
    shellMat,
  )
  stem.position.set(0, 0.51, 0)
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 20, 16), ledMat)
  tip.position.set(0, 0.63, 0)
  headGroup.add(stem, tip)

  headGroup.position.set(0, 0.18, 0)
  root.add(headGroup)

  // --- Lower compact hovering torso & thruster core ---
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.2, 0.12, 24),
    visorMat,
  )
  neck.position.set(0, -0.28, 0)
  root.add(neck)

  const torso = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 30, 22),
    shellMat,
  )
  torso.scale.set(1.02, 0.92, 0.85)
  torso.position.set(0, -0.52, 0)
  root.add(torso)

  const coreBadge = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.024, 14, 28),
    ledMat,
  )
  coreBadge.position.set(0, -0.49, 0.265)
  root.add(coreBadge)

  const thrusterRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.17, 0.022, 12, 28),
    ledMat,
  )
  thrusterRing.rotation.x = Math.PI / 2
  thrusterRing.position.set(0, -0.81, 0)
  root.add(thrusterRing)

  // --- Signature WatBot speech-bubble / orbital halo framing ring ---
  const outerHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.048, 20, 72),
    haloMat,
  )
  haloGroup.add(outerHalo)

  // Subtle chat-bubble tail accent at bottom-left of halo (WatBot icon motif)
  const bubbleTail = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.24, 18),
    haloMat,
  )
  bubbleTail.position.set(-0.74, -0.72, 0)
  bubbleTail.rotation.z = (3 * Math.PI) / 4
  haloGroup.add(bubbleTail)

  // Thin tilted orbital accent ring
  const innerOrbit = new THREE.Mesh(
    new THREE.TorusGeometry(0.84, 0.016, 12, 64),
    ledMat,
  )
  innerOrbit.rotation.x = 0.55
  innerOrbit.rotation.y = -0.35
  haloGroup.add(innerOrbit)

  haloGroup.position.set(0, -0.05, -0.08)
  root.add(haloGroup)

  return {
    root,
    headGroup,
    haloGroup,
    eyeGroup,
    accentMaterials: [haloMat],
    emissiveMaterials: [ledMat],
  }
}

/** Center geometry at (0,0,0) and normalize overall height to 1.0 unit. */
function normalizeRobotToUnitHeight(object: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group()
  wrapper.add(object)

  const box = new THREE.Box3().setFromObject(object)
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()
  box.getSize(size)
  box.getCenter(center)

  const maxDim = Math.max(size.y, size.x, size.z, 0.001)
  const scale = 1.0 / maxDim

  object.position.sub(center)
  wrapper.scale.setScalar(scale)
  return wrapper
}

export interface WatBot3DController {
  setTargetPose: (pose: RobotPose) => void
  setPointer: (normX: number, normY: number) => void
  setScrollVelocity: (velPxPerSec: number) => void
  setReducedMotion: (reduced: boolean) => void
  refreshTheme: () => void
  resize: () => void
  step: (dt: number, elapsed: number) => void
  dispose: () => void
}

export function createWatBotRobot3D(
  canvas: HTMLCanvasElement,
  opts?: { modelUrl?: string; reducedMotion?: boolean },
): WatBot3DController | null {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
  } catch {
    return null
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(
    30,
    window.innerWidth / Math.max(window.innerHeight, 1),
    0.1,
    100,
  )
  camera.position.set(0, 0, 10)
  camera.lookAt(0, 0, 0)

  // PMREM studio environment lighting
  const pmrem = new THREE.PMREMGenerator(renderer)
  const roomEnv = new RoomEnvironment()
  const envTarget = pmrem.fromScene(roomEnv, 0.04)
  scene.environment = envTarget.texture
  roomEnv.dispose()

  const { accent, bg } = readBrandColors()

  const hemiLight = new THREE.HemisphereLight(0xffffff, bg.getHex(), 0.75)
  scene.add(hemiLight)

  const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.6)
  keyLight.position.set(3, 5, 6)
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(accent.getHex(), 2.6)
  rimLight.position.set(-5, -1, -4)
  scene.add(rimLight)

  const rig = new THREE.Group()
  const body = new THREE.Group()
  rig.add(body)
  scene.add(rig)

  const procedural = buildProceduralWatBotRobot(accent)
  let normalizedModel = normalizeRobotToUnitHeight(procedural.root)
  body.add(normalizedModel)
  let headGroup: THREE.Group | null = procedural.headGroup
  let haloGroup: THREE.Group | null = procedural.haloGroup
  let eyeGroup: THREE.Group | null = procedural.eyeGroup
  let disposed = false

  // Optional Mode A: swap in GLB if a valid modelUrl is passed and loads cleanly
  if (opts?.modelUrl) {
    const loader = new GLTFLoader()
    loader.load(
      opts.modelUrl,
      (gltf) => {
        if (disposed) return
        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material) {
            const mat = child.material
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.roughness = 0.18
              mat.metalness = 0.18
            }
          }
        })
        body.remove(normalizedModel)
        normalizedModel = normalizeRobotToUnitHeight(gltf.scene)
        body.add(normalizedModel)
        headGroup = null
        haloGroup = null
        eyeGroup = null
      },
      undefined,
      () => {
        // Keep procedural WatBot Robot on 404/failure
      },
    )
  }

  let reducedMotion = Boolean(opts?.reducedMotion)
  const initialPose =
    window.innerWidth <= MOBILE_BREAKPOINT_PX
      ? MOBILE_POSES[0]
      : DESKTOP_POSES[0]
  let targetPose: RobotPose = { ...initialPose }
  const currentPose: RobotPose = { ...targetPose }
  let pointerX = 0
  let pointerY = 0
  let scrollVel = 0
  let smoothVel = 0
  let nextBlinkAt = 3.8
  let blinkElapsed = -1
  let dirty = true

  const getFrustum = () => {
    const fh = 2 * Math.tan((15 * Math.PI) / 180) * 10
    const fw = fh * camera.aspect
    return { fw, fh }
  }

  const applyTransform = (elapsed: number) => {
    const { fw, fh } = getFrustum()
    const bob = reducedMotion ? 0 : Math.sin(0.9 * elapsed) * 0.018
    const velTilt = reducedMotion ? 0 : clamp(smoothVel * 0.00018, -0.22, 0.22)

    rig.position.set(
      (currentPose.x * fw) / 2,
      ((currentPose.y + bob) * fh) / 2,
      0,
    )
    body.scale.setScalar(computeRobotWorldScale(currentPose.s, fw, fh))
    body.rotation.set(
      currentPose.pitch + velTilt,
      currentPose.yaw,
      currentPose.roll,
    )

    if (headGroup) {
      const lookYaw = reducedMotion ? 0 : clamp(pointerX * 0.14, -0.14, 0.14)
      const lookPitch = reducedMotion ? 0 : clamp(pointerY * 0.08, -0.08, 0.08)
      headGroup.rotation.set(lookPitch, lookYaw, 0)
    }

    renderer.render(scene, camera)
  }

  applyTransform(0)

  return {
    setTargetPose(pose: RobotPose) {
      targetPose = pose
      dirty = true
    },
    setPointer(normX: number, normY: number) {
      pointerX = clamp(normX, -1, 1)
      pointerY = clamp(normY, -1, 1)
    },
    setScrollVelocity(velPxPerSec: number) {
      scrollVel = velPxPerSec
    },
    setReducedMotion(reduced: boolean) {
      reducedMotion = reduced
      dirty = true
    },
    refreshTheme() {
      const refreshed = readBrandColors()
      hemiLight.groundColor.copy(refreshed.bg)
      rimLight.color.copy(refreshed.accent)
      for (const m of procedural.accentMaterials) {
        m.color.copy(refreshed.accent)
        m.emissive.copy(refreshed.accent)
      }
      const bright = refreshed.accent.clone().lerp(new THREE.Color('#ffffff'), 0.35)
      for (const m of procedural.emissiveMaterials) {
        m.color.copy(bright)
        m.emissive.copy(refreshed.accent)
      }
      dirty = true
    },
    resize() {
      const width = window.innerWidth
      const height = Math.max(window.innerHeight, 1)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(width, height, false)
      dirty = true
      if (reducedMotion) {
        Object.assign(currentPose, targetPose)
        applyTransform(0)
      }
    },
    step(dt: number, elapsed: number) {
      if (disposed) return

      if (reducedMotion) {
        if (!dirty) return
        Object.assign(currentPose, targetPose)
        camera.rotation.set(0, 0, 0)
        applyTransform(elapsed)
        dirty = false
        return
      }

      const safeDt = clamp(dt, 0, 0.05)
      smoothVel += (scrollVel - smoothVel) * 0.1
      scrollVel *= Math.max(0, 1 - safeDt * 6)
      const speedUp = Math.min(Math.abs(smoothVel) / 1800, 1.4)

      const kPose = dampFactor(3.2, safeDt, false)
      currentPose.x += (targetPose.x - currentPose.x) * kPose
      currentPose.y += (targetPose.y - currentPose.y) * kPose
      currentPose.s += (targetPose.s - currentPose.s) * kPose
      currentPose.yaw += (targetPose.yaw - currentPose.yaw) * kPose
      currentPose.pitch += (targetPose.pitch - currentPose.pitch) * kPose
      currentPose.roll += (targetPose.roll - currentPose.roll) * kPose

      // Pointer camera tilt (up to 1° = 0.01745 rad)
      const kCam = 1 - Math.exp(-safeDt / 0.1)
      camera.rotation.y += (-pointerX * 0.01745 - camera.rotation.y) * kCam
      camera.rotation.x += (pointerY * 0.01745 - camera.rotation.x) * kCam

      // Halo orbital spin proportional to scroll speed
      if (haloGroup) {
        haloGroup.rotation.z += safeDt * 0.45 * (1 + speedUp)
      }

      // LED eyes blink cycle every 3.5–5.5 s over 140 ms
      if (eyeGroup) {
        if (elapsed >= nextBlinkAt && blinkElapsed < 0) {
          blinkElapsed = 0
        }
        if (blinkElapsed >= 0) {
          blinkElapsed += safeDt
          const dur = 0.14
          if (blinkElapsed >= dur) {
            eyeGroup.scale.y = 1
            blinkElapsed = -1
            nextBlinkAt = elapsed + 3.5 + Math.random() * 2.0
          } else {
            const half = dur / 2
            const frac =
              blinkElapsed < half
                ? 1 - blinkElapsed / half
                : (blinkElapsed - half) / half
            eyeGroup.scale.y = 0.1 + 0.9 * frac
          }
        }
      }

      applyTransform(elapsed)
    },
    dispose() {
      disposed = true
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose()
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material]
          for (const m of mats) {
            m?.dispose()
          }
        }
      })
      envTarget.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
}
