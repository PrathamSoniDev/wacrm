import { clamp } from './scene-math'

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAGMENT_SHADER_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_resolution;
uniform vec2 u_texResolution;
uniform vec2 u_mouse;
uniform vec2 u_tilt;
uniform float u_time;
uniform float u_presence;
varying vec2 v_uv;

void main() {
  float viewAspect = u_resolution.x / max(u_resolution.y, 1.0);
  float texAspect = u_texResolution.x / max(u_texResolution.y, 1.0);

  vec2 coverScale = vec2(1.0);
  if (viewAspect > texAspect) {
    coverScale.y = texAspect / viewAspect;
  } else {
    coverScale.x = viewAspect / texAspect;
  }

  // Flip Y for HTML canvas upload and apply subtle z=0.975 headroom + tilt
  vec2 centered = (vec2(v_uv.x, 1.0 - v_uv.y) - 0.5) * coverScale * 0.975 + 0.5;
  vec2 baseUv = centered + u_tilt * 0.009 * coverScale;

  vec2 mouseUv = vec2(u_mouse.x, 1.0 - u_mouse.y);
  float dist = distance(baseUv, mouseUv);
  float ripple = sin(dist * 20.0 - u_time * 5.0) * 0.006;
  float strength = smoothstep(0.2, 0.0, dist) * u_presence;
  vec2 dir = normalize(baseUv - mouseUv + vec2(1e-5));
  vec2 offset = dir * ripple * strength;

  vec2 uvR = clamp(baseUv + offset + vec2(0.005, 0.0) * strength, 0.001, 0.999);
  vec2 uvG = clamp(baseUv + offset, 0.001, 0.999);
  vec2 uvB = clamp(baseUv + offset - vec2(0.005, 0.0) * strength, 0.001, 0.999);

  float r = texture2D(u_tex, uvR).r;
  float g = texture2D(u_tex, uvG).g;
  float b = texture2D(u_tex, uvB).b;

  gl_FragColor = vec4(r, g, b, 1.0);
}
`

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/**
 * Resolve an active CSS variable color from `document.documentElement` into an
 * opaque CSS color string using an offscreen 1x1 canvas normalization pass.
 */
function sampleThemeColor(varName: string, fallback: string): string {
  try {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue(varName)
      .trim()
    return raw || fallback
  } catch {
    return fallback
  }
}

/**
 * Paint a subtle, atmospheric WatBot hero canvas texture using ONLY the
 * active WatBot `--wb-bg`, `--wb-bg-mid`, and `--wb-accent` tokens.
 */
function paintHeroBackdropTexture(
  sourceCanvas: HTMLCanvasElement,
): void {
  const width = 1280
  const height = 720
  sourceCanvas.width = width
  sourceCanvas.height = height
  const ctx = sourceCanvas.getContext('2d')
  if (!ctx) return

  const bg = sampleThemeColor('--background', '#0d1117')
  const primary = sampleThemeColor('--primary', '#10b981')

  // Flat clean WatBot background wash
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Soft overhead primary light wash (strictly WatBot emerald/primary, subtle)
  const topGlow = ctx.createRadialGradient(
    width * 0.65,
    height * 0.25,
    10,
    width * 0.65,
    height * 0.25,
    width * 0.65,
  )
  topGlow.addColorStop(0, primary)
  topGlow.addColorStop(1, 'transparent')
  ctx.save()
  ctx.globalAlpha = 0.16
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  // Fine architectural grid lines for lens ripple refraction legibility
  ctx.save()
  ctx.strokeStyle = primary
  ctx.globalAlpha = 0.08
  ctx.lineWidth = 1
  const step = 48
  for (let x = 0; x <= width; x += step) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 0; y <= height; y += step) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
  ctx.restore()

  // Gentle geometric horizon waves tinted in active WatBot accent
  ctx.save()
  ctx.strokeStyle = primary
  ctx.globalAlpha = 0.14
  ctx.lineWidth = 1.5
  for (let ring = 1; ring <= 4; ring++) {
    ctx.beginPath()
    ctx.arc(width * 0.72, height * 0.48, 120 * ring, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

export interface HeroRippleController {
  setPointer: (normX: number, normY: number, inside: boolean) => void
  setPaused: (paused: boolean) => void
  refreshTheme: () => void
  resize: () => void
  step: (dt: number, elapsed: number) => void
  dispose: () => void
}

export function createHeroRippleLens(
  canvas: HTMLCanvasElement,
): HeroRippleController | null {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  if (!gl) return null

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }

  gl.useProgram(program)

  const quadBuffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  )

  const posLoc = gl.getAttribLocation(program, 'a_pos')
  gl.enableVertexAttribArray(posLoc)
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

  const backdropCanvas = document.createElement('canvas')
  paintHeroBackdropTexture(backdropCanvas)

  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    backdropCanvas,
  )

  const uTexLoc = gl.getUniformLocation(program, 'u_tex')
  const uResLoc = gl.getUniformLocation(program, 'u_resolution')
  const uTexResLoc = gl.getUniformLocation(program, 'u_texResolution')
  const uMouseLoc = gl.getUniformLocation(program, 'u_mouse')
  const uTiltLoc = gl.getUniformLocation(program, 'u_tilt')
  const uTimeLoc = gl.getUniformLocation(program, 'u_time')
  const uPresenceLoc = gl.getUniformLocation(program, 'u_presence')

  let targetMouseX = 0.5
  let targetMouseY = 0.5
  let mouseX = 0.5
  let mouseY = 0.5
  let targetTiltX = 0
  let targetTiltY = 0
  let tiltX = 0
  let tiltY = 0
  let targetPresence = 0
  let presence = 0
  let paused = false

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const w = Math.max(1, Math.floor(window.innerWidth * dpr))
    const h = Math.max(1, Math.floor(window.innerHeight * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
  }

  const refreshTheme = () => {
    paintHeroBackdropTexture(backdropCanvas)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      backdropCanvas,
    )
  }

  const renderFrame = (elapsed: number) => {
    gl.useProgram(program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(uTexLoc, 0)
    gl.uniform2f(uResLoc, canvas.width, canvas.height)
    gl.uniform2f(uTexResLoc, backdropCanvas.width, backdropCanvas.height)
    gl.uniform2f(uMouseLoc, mouseX, mouseY)
    gl.uniform2f(uTiltLoc, tiltX, tiltY)
    gl.uniform1f(uTimeLoc, elapsed)
    gl.uniform1f(uPresenceLoc, presence)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  resize()
  renderFrame(0)

  return {
    setPointer(normX: number, normY: number, inside: boolean) {
      targetMouseX = clamp((normX + 1) * 0.5, 0, 1)
      targetMouseY = clamp((normY + 1) * 0.5, 0, 1)
      targetTiltX = clamp(normX, -1, 1)
      targetTiltY = clamp(normY, -1, 1)
      targetPresence = inside ? 1 : 0
    },
    setPaused(nextPaused: boolean) {
      paused = nextPaused
    },
    refreshTheme,
    resize,
    step(dt: number, elapsed: number) {
      if (paused) return
      const safeDt = clamp(dt, 0, 0.05)
      const kPresence = 1 - Math.exp(-6 * safeDt)
      presence += (targetPresence - presence) * kPresence
      mouseX += (targetMouseX - mouseX) * kPresence
      mouseY += (targetMouseY - mouseY) * kPresence
      tiltX += (targetTiltX - tiltX) * kPresence
      tiltY += (targetTiltY - tiltY) * kPresence
      renderFrame(elapsed)
    },
    dispose() {
      gl.deleteBuffer(quadBuffer)
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
    },
  }
}
