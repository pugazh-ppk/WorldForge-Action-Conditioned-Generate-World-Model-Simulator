import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Noise, smoothstep, clamp, nearestOnPath, smoothPath, damp } from '../../core/noise.js'
import { Sparks } from '../../particles/Emitters.jsx'
import { SmokePlume } from '../../particles/VolumetricSmoke.jsx'
import { useStore } from '../../state/store.js'

const N = new Noise(77)
const RIVER = smoothPath([[-150, -900], [-110, -620], [-40, -420], [-70, -270], [10, -150], [28, -40], [-14, 60], [6, 170], [70, 290], [60, 420], [140, 620], [160, 900]], 14)
const TRAIL = smoothPath([[150, 330], [118, 230], [92, 150], [70, 92], [58, 48], [47, 8], [29, -12], [6, -14], [-24, -8], [-62, -34], [-96, -92], [-128, -160]], 6)
const CABIN = [66, 34], FIRE = [54.5, 45]
const riverD = (x, z) => nearestOnPath(RIVER, x, z).d

function height(x, z) {
  const dr = riverD(x, z), warp = N.fbm(x * 0.002, z * 0.002, 3) * 150
  // ridged multifractal peaks, held back from the valley floor
  const m = N.ridged((x + warp) * 0.00125 + 5.2, (z - warp) * 0.00125 - 1.7, 7)
  let h = m ** 1.35 * 430 * smoothstep(90, 780, dr + N.fbm(x * 0.006, z * 0.006, 3) * 90)
  h += N.fbm(x * 0.007, z * 0.007, 5) * 20 * smoothstep(30, 180, dr) + 2.2 + dr * 0.018
  h += N.fbm(x * 0.045, z * 0.045, 4) * 1.1 * smoothstep(14, 40, dr)
  const width = 13 + N.fbm(z * 0.012, 3.3, 2) * 9
  h += (-3.1 + N.fbm(x * 0.08, z * 0.08, 3) * 1.1 - h) * (1 - smoothstep(width * 0.45, width + 13, dr))
  // clearing and trail are levelled
  const c = Math.hypot(x - 60, z - 40); h += (4.0 - h) * (1 - smoothstep(20, 46, c)) * smoothstep(20, 30, dr)
  return h
}
const trailD = (x, z) => nearestOnPath(TRAIL, x, z).d

const def = {
  id: 'nature', seed: 23, hdri: 'day_nature', spawn: [72, 76, 0.62], truck: [80, 88, 0.55], truckColor: 0x2c4434,
  dust: [0.34, 0.28, 0.19], wind: [0.55, 0.83], fog: { density: 0.00085, base: 0, falloff: 0.014, uniform: 0.3 },
  water: { level: 0, inside: (x, z) => riverD(x, z) < 45 },
  ground: { layers: ['grass', 'dirt', 'rock'], scale: [5.5, 4, 13], tint: [[0.62, 0.78, 0.5], [0.66, 0.6, 0.5], [0.92, 0.95, 1.0]], slope: [0.2, 0.42], snow: 172, strata: 0.35, puddles: 0.7 },
  grade: { shadows: [-0.006, 0.006, 0.012], highs: [0.02, 0.010, -0.012], contrast: 0.2, saturation: 1.05 },
  grass: { density: 1, height: 0.44, root: [0.06, 0.09, 0.028], tip: [0.24, 0.33, 0.09], dry: [0.40, 0.37, 0.15] },
  particles: { motes: 0.5, leaves: true }, rockMaterial: 'rockMoss',
  height,
  mask: (x, z, h, ny) => {
    const dr = riverD(x, z), t = trailD(x, z), bank = 1 - smoothstep(0.6, 2.2, h), n = N.fbm(x * 0.03, z * 0.03, 3)
    const path = 1 - smoothstep(1.2, 2.8, t), camp = 1 - smoothstep(2, 5.5, Math.hypot(x - FIRE[0], z - FIRE[1]))
    const dirt = clamp(Math.max(bank * 1.1, path, camp, dr > 60 ? n * 0.9 + 0.12 : 0.1))
    return [dirt, clamp((ny - 0.8) * 7) * (1 - Math.max(path, camp)) * smoothstep(0.8, 1.9, h) * smoothstep(135, 80, h) * clamp(0.85 + n)]
  },
  trees: w => {
    const out = { spruce: [], fir: [], oak: [], bush: [] }, cell = new Map()
    const free = (x, z, r) => { const i = Math.floor(x / 5), j = Math.floor(z / 5); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of cell.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < r) return false; (cell.get(`${i},${j}`) ?? cell.set(`${i},${j}`, []).get(`${i},${j}`)).push([x, z]); return true }
    for (let i = 0; i < 26000; i++) {
      const x = (w.rnd() - 0.5) * 1010, z = (w.rnd() - 0.5) * 1010, y = w.field.at(x, z), dr = riverD(x, z)
      if (y > 165 || y < 1.6 || dr < 17 || trailD(x, z) < 4.5 || Math.hypot(x - 60, z - 42) < 22 || Math.hypot(x - 74, z - 78) < 12) continue
      const ny = w.field.normal(x, z)[1], d = N.fbm(x * 0.008, z * 0.008, 4) + 0.22 - smoothstep(110, 165, y) * 0.5
      if (ny < 0.72 || w.rnd() > smoothstep(-0.12, 0.3, d)) continue
      const total = out.spruce.length + out.fir.length + out.oak.length
      const kind = w.rnd() < 0.14 ? 'bush' : y < 16 && dr < 75 && w.rnd() < 0.5 ? 'oak' : w.rnd() < 0.62 ? 'spruce' : 'fir'
      if (kind !== 'bush' && total > 3400) continue
      if (!free(x, z, kind === 'bush' ? 1.6 : 3.4)) continue
      out[kind].push({ x, z, y, s: 0.66 + w.rnd() * 0.66, w: 0.9 + w.rnd() * 0.3, r: w.rnd() * 6.3, c: w.rnd() })
    }
    return out
  },
  build,
  Dynamics,
}

function build(w) {
  const { kit: k, field, rnd } = w, G = (x, z) => field.at(x, z)
  // log cabin
  const cy = G(...CABIN); w.blocks.push([CABIN[0], CABIN[1], 5.2, 6])
  k.at(CABIN[0], cy, CABIN[1], -0.5, q => {
    q.box('concrete', 0, -0.8, 0, 7.6, 1.05, 6.4, { color: 0xa9a296, c: true })
    const L = 11, r = 0.135
    for (let i = 0; i < L; i++) {
      const y = 0.38 + i * 0.262
      for (const s of [-1, 1]) {
        const cuts = s > 0 ? [[-3.75, -2.5], [-1.1, 0.4], [1.5, 3.75]] : [[-3.75, -0.8], [0.8, 3.75]], open = i > 2 && i < 8
        const door = s > 0 && i < 8
        for (const [a, b] of open ? cuts : door ? [[-3.75, 0.4], [1.5, 3.75]] : [[-3.75, 3.75]]) q.pipe('wood', [a, y, s * 2.9], [b, y, s * 2.9], r, { color: 0xb08a5e })
        q.pipe('wood', [s * 3.5, y + 0.13, -3.15], [s * 3.5, y + 0.13, 3.15], r, { color: 0xb08a5e })
      }
    }
    q.box('glass', -1.8, 1.1, 2.86, 1.4, 1.35, 0.05); q.box('glass', 0, 1.1, -2.86, 1.6, 1.35, 0.05); q.box('light', -1.8, 1.2, 2.6, 1.2, 1.1, 0.04, { color: [1, 0.55, 0.24] })
    for (const [x, z, W] of [[-1.8, 2.96, 1.5], [0, -2.96, 1.7]]) { for (const e of [-1, 1]) { q.box('wood', x + e * W / 2, 1.0, z, 0.12, 1.55, 0.12, { color: 0x7d5a3a }); q.box('wood', x, e < 0 ? 0.98 : 2.44, z, W + 0.2, 0.12, 0.14, { color: 0x7d5a3a }) } q.box('wood', x, 1.1, z, 0.06, 1.4, 0.06, { color: 0x7d5a3a, d: 1 }); q.box('wood', x, 1.74, z, W, 0.06, 0.06, { color: 0x7d5a3a, d: 1 }) }
    q.box('wood', 0.95, 0.26, 2.9, 1.06, 2.15, 0.1, { color: 0x8a5f3c }); q.sphere('steel', 0.6, 1.3, 3.0, 0.045, { d: 1 })
    const a = 0.62, H = 3.3, hw = 4.5
    for (const s of [-1, 1]) { q.box('wood', 0, H + 1.05 - 0.02, s * 1.95, 8.8, 0.12, hw * 1.05, { rx: s * a, color: 0x6d6258 }); for (let i = 0; i < 9; i++) q.box('wood', 0, H + 2.32 - i * 0.30, s * (0.25 + i * 0.42), 8.86, 0.05, 0.5, { rx: s * (a - 0.08), color: [0x75685c, 0x675c52, 0x7c7064][i % 3], d: 1 }) }
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const W = 5.8 * (1 - i / 9); q.pipe('wood', [s * 3.5, H + i * 0.255, -W / 2], [s * 3.5, H + i * 0.255, W / 2], r, { color: 0xa88459 }) }
    q.box('stone', -2.6, 0, -3.3, 1.2, 6.6, 0.9, { color: 0xa8a49a, c: true }); q.box('stone', -2.6, 6.6, -3.3, 1.4, 0.2, 1.1, { color: 0xa8a49a })
    // porch
    q.box('wood', 0, -0.02, 4.4, 7.6, 0.14, 2.6, { color: 0xa68a68, c: true }); for (const x of [-3.6, -1.2, 1.9, 3.6]) q.box('wood', x, 0.1, 5.5, 0.17, 2.6, 0.17, { color: 0x8c6a48, c: true }); q.box('wood', 0, 2.72, 4.5, 8.2, 0.1, 3, { rx: 0.14, color: 0x6d6258 }); q.box('wood', 0.7, -0.35, 6.1, 1.8, 0.2, 0.6, { color: 0x9a7c58 })
    q.solid(0, 0, -0.1, 7.2, 5, 5.9)
    q.box('wood', -2.4, 0.1, 4.2, 1.8, 0.42, 0.45, { color: 0x9a7c58, c: true }); const lp = q.world(0.2, 2.3, 4.6); q.box('light', 0.2, 2.3, 4.6, 0.14, 0.2, 0.14, { color: [1, 0.6, 0.28] }); w.lamps.push({ pos: lp.toArray(), color: 0xff9d4d, power: 26, range: 16 })
  })
  w.plumes.push({ pos: chimneyTop(cy), radius: 0.32, height: 20, spread: 0.13, density: 0.55, color: [0.8, 0.82, 0.86], rise: 1.3, needsPower: false })

  // campfire with log seats
  const fy = G(...FIRE)
  for (let i = 0; i < 11; i++) { const a = i * 0.571; w.rocks.push({ x: FIRE[0] + Math.cos(a) * 0.78, z: FIRE[1] + Math.sin(a) * 0.78, y: fy, s: 0.17 }) }
  for (let i = 0; i < 6; i++) { const a = i * 1.047; k.pipe('wood', [FIRE[0] + Math.cos(a) * 0.5, fy + 0.06, FIRE[1] + Math.sin(a) * 0.5], [FIRE[0] - Math.cos(a) * 0.05, fy + 0.5, FIRE[1] - Math.sin(a) * 0.05], 0.055, { color: 0x4a3a2c }) }
  for (const a of [0.5, 2.6, 4.5]) { const x = FIRE[0] + Math.cos(a) * 2.5, z = FIRE[1] + Math.sin(a) * 2.5, s = Math.sin(a), c = Math.cos(a); k.pipe('wood', [x - s * 0.95, G(x, z) + 0.2, z + c * 0.95], [x + s * 0.95, G(x, z) + 0.2, z - c * 0.95], 0.23, { color: 0x86694a, c: true }) }
  w.lamps.push({ pos: [FIRE[0], fy + 0.7, FIRE[1]], color: 0xff7a2a, power: 95, range: 22, always: true })
  w.switches.push({ pos: [FIRE[0], fy + 0.8, FIRE[1]], label: on => (on ? 'Put out the campfire' : 'Light the campfire'), done: on => (on ? 'Campfire lit' : 'Campfire out') })
  w.sparks.push([FIRE[0], fy + 0.4, FIRE[1]])

  // timber footbridge where the trail meets the river
  const A = [32, -11.5], B = [-15, -11.8], ya = Math.max(G(...A), 1.7) + 0.1, yb = Math.max(G(...B), 1.7) + 0.1, n = 78
  const yy = t => ya + (yb - ya) * t + Math.sin(t * Math.PI) * 0.7, X = t => A[0] + (B[0] - A[0]) * t, Z = t => A[1] + (B[1] - A[1]) * t
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box('wood', X(t), yy(t), Z(t), 0.53, 0.08, 2.5 + (rnd() - 0.5) * 0.1, { color: [0xa89478, 0x98866c, 0xb5a188][i % 3], ry: (rnd() - 0.5) * 0.03 }) }
  for (let i = 0; i < 12; i++) {
    const t = i / 12, u = (i + 1) / 12
    for (const s of [-1, 1]) {
      k.beam('wood', [X(t), yy(t) - 0.16, Z(t) + s * 0.95], [X(u), yy(u) - 0.16, Z(u) + s * 0.95], 0.2, 0.3, { color: 0x86705a }); k.beam('wood', [X(t), yy(t) + 1.05, Z(t) + s * 1.2], [X(u), yy(u) + 1.05, Z(u) + s * 1.2], 0.1, 0.12, { color: 0x9a866c }); k.beam('wood', [X(t), yy(t) + 0.55, Z(t) + s * 1.2], [X(u), yy(u) + 0.55, Z(u) + s * 1.2], 0.05, 0.1, { color: 0x9a866c })
      k.box('wood', X(t), yy(t) - 0.2, Z(t) + s * 1.2, 0.13, 1.4, 0.13, { color: 0x86705a }); const g = G(X(t), Z(t)); if (i % 3 === 0 && g < yy(t) - 0.6) k.pipe('wood', [X(t), g - 0.6, Z(t) + s * 0.95], [X(t), yy(t) - 0.1, Z(t) + s * 0.95], 0.17, { color: 0x5f5244 })
    }
    const m = (t + u) / 2, L = Math.hypot(X(u) - X(t), yy(u) - yy(t)); k.at(X(m), yy(m), Z(m), 0, q => { q.solid(0, -0.22, 0, L + 0.1, 0.3, 2.5); for (const s of [-1, 1]) q.solid(0, 0, s * 1.2, L, 1.1, 0.12) })
  }

  // boulders: gravel bars, river stones, scree under the cliffs
  for (let i = 0; i < 1500; i++) {
    const p = RIVER[(rnd() * RIVER.length) | 0], x = p[0] + (rnd() - 0.5) * 64, z = p[1] + (rnd() - 0.5) * 30; if (Math.abs(x) > 495 || Math.abs(z) > 495) continue
    const y = G(x, z), dr = riverD(x, z); if (y > 3.4 || y < -3 || (x < 34 && x > -18 && Math.abs(z + 11.6) < 3)) continue
    w.rocks.push({ x, z, y: y - 0.05, s: 0.14 + rnd() ** 5 * (dr < 13 ? 2.4 : 1.5) })
  }
  for (let i = 0; i < 1300; i++) {
    const x = (rnd() - 0.5) * 980, z = (rnd() - 0.5) * 980, y = G(x, z), ny = field.normal(x, z)[1]; if (y < 2 || trailD(x, z) < 4 || Math.hypot(x - 62, z - 42) < 18) continue
    if (ny > 0.86 && rnd() > 0.22) continue
    w.rocks.push({ x, z, y: y - 0.1, s: 0.3 + rnd() ** 3 * (ny < 0.86 ? 4.5 : 2) })
  }

  // fallen trunks
  // Firewood logs beside the forest starting point
  for (const [x, z] of [[69, 71], [67.6, 71.4], [68.4, 69.6]]) w.props.push({ kind: 'log', p: [x, G(x, z), z], yaw: rnd() * 3, size: [0.95, 0.26, 0.26], mass: 12 })  // Stones around the firewood logs near the forest start
  for (const [x, z] of [[70.2, 69.4], [66.4, 70], [66.8, 72.8]]) w.rocks.push({ x, z, y: G(x, z) - 0.05, s: 0.4 })  // Wooden crates beside the firewood logs
  for (const [x, z] of [[70.4, 67.6], [71.4, 67.9]]) w.props.push({ kind: 'crate', p: [x, G(x, z), z], yaw: 0.4, size: [0.7, 0.6, 0.7], mass: 15 })  // Stacked firewood pile beside the wooden crates
  for (let i = 0; i < 6; i++) w.props.push({ kind: 'log', p: [72.8, G(72.8, 69) + ((i / 3) | 0) * 0.3, 69 + (i % 3) * 0.32], yaw: 0, size: [0.95, 0.26, 0.26], mass: 12 })
  // Ring of stones for a fire pit beside the firewood
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, x = 70.6 + Math.cos(a) * 0.9, z = 72 + Math.sin(a) * 0.9; w.props.push({ kind: 'stone', p: [x, G(x, z), z], yaw: a, size: [0.32, 0.26, 0.32], mass: 9 }) }
  for (let i = 0; i < 46; i++) { const x = (rnd() - 0.5) * 420, z = (rnd() - 0.5) * 420, a = rnd() * 6.3, l = 3 + rnd() * 6; if (G(x, z) < 2 || trailD(x, z) < 6 || Math.hypot(x - 62, z - 42) < 20) continue; const e = [x + Math.cos(a) * l, z + Math.sin(a) * l]; k.pipe('wood', [x, G(x, z) + 0.16, z], [e[0], G(...e) + 0.14, e[1]], 0.17 + rnd() * 0.14, { color: 0x6f5a44, c: true }) }
  for (let i = 0; i < 9; i++) w.props.push({ kind: 'log', p: [61 + (i % 5) * 0.03, G(61, 42) + ((i / 3) | 0) * 0.3, 40.4 + (i % 3) * 0.32], yaw: 0, size: [0.95, 0.26, 0.26], mass: 12 })
  for (const [x, z] of [[70.5, 41], [71.5, 41.4], [59, 48]]) w.props.push({ kind: 'crate', p: [x, G(x, z), z], yaw: rnd(), size: [0.7, 0.6, 0.7], mass: 15 })
  for (let i = 0; i < 8; i++) { const x = 40 + rnd() * 12, z = -2 + rnd() * 26; w.props.push({ kind: 'stone', p: [x, G(x, z), z], yaw: 0, size: [0.32, 0.26, 0.32], mass: 9 }) }
}
const chimneyTop = y => { const c = Math.cos(-0.5), s = Math.sin(-0.5), x = -2.6, z = -3.3; return [CABIN[0] + x * c + z * s, y + 6.8, CABIN[1] - x * s + z * c] }

function Dynamics({ world }) {
  return <><Campfire world={world} /><Sparks points={world.sparks} count={70} embers /></>
}

const FLAME = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec3 r = vec3( viewMatrix[0][0], 0., viewMatrix[2][0] ); vec4 c = modelMatrix * vec4( 0., 0., 0., 1. ); gl_Position = projectionMatrix * viewMatrix * vec4( c.xyz + normalize( r ) * position.x + vec3( 0., position.y, 0. ), 1. ); }',
  fragmentShader: /* glsl */`varying vec2 vUv; uniform float t, on; float h( vec2 p ) { return fract( sin( dot( p, vec2( 12.99, 78.23 ) ) ) * 43758.5 ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
    void main() { vec2 q = vec2( vUv.x - .5, vUv.y ); float w = n( vec2( q.x * 5., q.y * 3. - t * 3.2 ) ) * .6 + n( vec2( q.x * 11., q.y * 7. - t * 5.5 ) ) * .4; q.x += ( w - .5 ) * .32 * q.y;
      float s = .34 * ( 1. - q.y ) * smoothstep( 0., .12, q.y ) + .02; float d = abs( q.x ) / s; float f = clamp( 1. - d, 0., 1. ) * smoothstep( 1., .15, q.y + ( w - .5 ) * .9 ); f *= on; if ( f < .01 ) discard;
      gl_FragColor = vec4( mix( vec3( 2.2, .28, .03 ), vec3( 9., 4.6, 1.2 ), f * f ) * f * 1.7, f ); }`,
}
function Campfire({ world }) {
  const u = useMemo(() => ({ t: { value: 0 }, on: { value: 1 } }), []), y = world.field.at(...FIRE), g = useRef()
  useFrame((_, dt) => { u.t.value += dt; u.on.value = damp(u.on.value, useStore.getState().power ? 1 : 0, 3, dt); g.current.visible = u.on.value > 0.02 })
  return <group>
    <mesh ref={g} position={[FIRE[0], y + 0.6, FIRE[1]]} renderOrder={1002} frustumCulled={false}><planeGeometry args={[1.05, 1.35]} /><shaderMaterial args={[{ ...FLAME, uniforms: u }]} transparent depthWrite={false} blending={2} toneMapped={false} fog={false} /></mesh>
    <SmokePlume pos={[FIRE[0], y + 1.1, FIRE[1]]} radius={0.3} height={11} spread={0.16} density={0.16} color={[0.5, 0.5, 0.54]} rise={1.4} />
  </group>
}
export default def
