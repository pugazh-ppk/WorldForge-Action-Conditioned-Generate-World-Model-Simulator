import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { Noise, smoothstep, clamp, nearestOnPath, smoothPath, damp } from '../../core/noise.js'
import { hall, processTower, conveyor, silo, tank, chimney, container, pipeRack, floodMast, streetLamp, haulTruck, towerCrane, COLORS as C } from '../parts/industrial.js'
import { BeltLoad, useKitPart, switchBox } from '../parts/moving.jsx'
import { Sparks } from '../../particles/Emitters.jsx'
import { runtime } from '../../core/runtime.js'
import { useStore } from '../../state/store.js'

const N = new Noise(2024)
const PIT = [265, -235]
const pit = (x, z) => Math.hypot((x - PIT[0]) / 1.12, z - PIT[1]) + N.fbm(x * 0.012, z * 0.012, 3) * 16
// haul ramp that spirals down through the benches
const RAMP = smoothPath([[96, -70, 0], [128, -105, 0], [140, -165, -3], [150, -235, -11], [185, -300, -20], [255, -325, -29], [322, -290, -37], [335, -225, -45], [290, -190, -52], [255, -215, -56]], 8)
const HAUL = [[96, -70], [70, -38], [30, -36]]

function height(x, z) {
  const r = Math.hypot(x, z), dp = pit(x, z)
  let h = N.ridged(x * 0.0017 + 3.1, z * 0.0017) ** 1.25 * 210 * smoothstep(230, 760, r) * smoothstep(175, 420, dp)
  h += N.fbm(x * 0.009, z * 0.009, 5) * 7 * smoothstep(140, 300, r) + N.fbm(x * 0.05, z * 0.05, 3) * 0.22 * smoothstep(60, 160, r)
  const d = clamp((192 - dp) / 132) * 60                              // terraced benches: flat floor, steep face
  if (d > 0) { const b = d / 12, i = Math.floor(b); h -= Math.min(56, (i + smoothstep(0.62, 0.98, b - i)) * 12); h += N.fbm(x * 0.06, z * 0.06, 3) * 1.2 * clamp(d / 10) }
  const p = nearestOnPath(RAMP, x, z)
  return h + (p.y - h) * (1 - smoothstep(6.5, 15, p.d))
}

const def = {
  id: 'industrial', seed: 11, hdri: 'day_industrial', spawn: [8, 92, 0.12], truck: [15, 74, 0.2], truckColor: 0xb9bcb8,
  dust: [0.40, 0.33, 0.26], wind: [0.83, 0.55], fog: { density: 0.00135, base: 0, falloff: 0.012, uniform: 0.3 },
  ground: { layers: ['dirt', 'gravel', 'rock'], scale: [4.5, 3.2, 9], tint: [[0.86, 0.80, 0.74], [0.95, 0.9, 0.84], [1.0, 0.92, 0.84]], slope: [0.16, 0.34], strata: 0.75 },
  grade: { shadows: [-0.012, 0.004, 0.012], highs: [0.018, 0.006, -0.016], contrast: 0.22, saturation: 0.98 },
  grass: { density: 0.5, height: 0.32, root: [0.10, 0.085, 0.04], tip: [0.30, 0.27, 0.12], dry: [0.42, 0.34, 0.18] },
  particles: { motes: 1 },
  height,
  mask: (x, z, h, ny) => {
    const r = Math.hypot(x, z), dp = pit(x, z)
    return [clamp(0.8 - r / 420 + N.fbm(x * 0.02, z * 0.02, 3) * 0.7) + (dp < 190 ? 0.4 : 0), (ny > 0.9 ? 1 : 0) * smoothstep(95, 170, r) * smoothstep(185, 215, dp) * 0.75 + (ny > 0.95 && r < 150 ? smoothstep(0.12, 0.4, N.fbm(x * 0.05, z * 0.05, 3)) * 0.4 : 0)]
  },
  trees: w => {                                                        // scrub on the hills
    const bush = []
    for (let i = 0; i < 2600 && bush.length < 420; i++) {
      const x = (w.rnd() - 0.5) * 960, z = (w.rnd() - 0.5) * 960, r = Math.hypot(x, z)
      if (r < 175 || pit(x, z) < 200 || N.fbm(x * 0.01, z * 0.01, 3) < 0.02 || w.field.normal(x, z)[1] < 0.86) continue
      bush.push({ x, z, y: w.field.at(x, z), s: 0.8 + w.rnd() * 1.3, w: 1.1, r: w.rnd() * 6.3, c: w.rnd() })
    }
    return { scrub: bush }
  },
  build,
  Dynamics,
}

function build(w) {
  const { kit: k, field, rnd, lamps } = w, G = (x, z) => field.at(x, z)
  w.roads.push(
    { pts: [[4, 330], [2, 250], [0, 170], [0, 90], [0, 30], [-4, -10]], width: 8.5, type: 'asphalt', marks: true },
    { pts: [[0, 30], [-40, 27], [-90, 30], [-128, 44]], width: 7.5, type: 'asphalt', marks: true },
    { pts: [[0, 30], [38, 30], [84, 26], [120, 40]], width: 7.5, type: 'asphalt', marks: true },
    { pts: [...HAUL.slice().reverse().map(p => [...p, 0]), ...RAMP], width: 12, type: 'gravel' },
  )
  k.at(-52, 0, -48, 0, q => hall(q, { w: 66, d: 28, h: 17, color: 0xa7adab, trim: C.blue, doors: 3, vents: 6 }))
  k.at(-52, 0, -80, 0, q => hall(q, { w: 42, d: 20, h: 24, color: 0x8b979b, trim: C.dark, doors: 1, vents: 3 }))
  k.at(22, 0, -88, 0.0, q => processTower(q, { w: 15, d: 13, floors: 5, fh: 6 }))
  k.at(-6, 0, -62, 0, q => processTower(q, { w: 11, d: 10, floors: 3, fh: 6, clad: 0x9a8f78 }))

  // material flow: pit -> crusher -> screen house -> stockpiles -> plant
  const y0 = G(118, -112)
  w.belts.push(conveyor(k, [122, y0 + 3.2, -116], [30, 31.5, -90], G, { every: 21 }))
  w.belts.push(conveyor(k, [16, 25, -84], [-3, 19.6, -65], G, { every: 14 }))
  w.belts.push(conveyor(k, [24, 14, -81], [62, 22.5, -8], G, { every: 25, color: C.yellow, cover: false }))
  w.belts.push(conveyor(k, [-8, 7.5, -57], [-20, 19.2, -47], G, { every: 9 }))
  k.box('concrete', 124, y0 - 1, -118, 9, 4.6, 7, { c: true }); k.at(124, y0 + 8, -118, 0, q => q.cyl('rust', 0, -3.4, 0, 4.2, 4, { shape: 'cone', rx: Math.PI, color: 0xb0a59a }))
  for (const s of [-1, 1]) for (const e of [-1, 1]) k.box('steel', 124 + s * 3.4, y0 + 2, -118 + e * 2.8, 0.4, 6, 0.4)
  w.piles.push({ x: 64, z: -4, r: 24, h: 16, mat: 'coal' }, { x: 99, z: 2, r: 15, h: 9, mat: 'ore' }, { x: 92, z: -32, r: 11, h: 6.5, mat: 'ore' })
  k.at(-24, 0, -18, 0, q => { for (let i = 0; i < 4; i++) silo(q, -i * 11, 0, 4.6, 22); q.box('corrugated', -16.5, 28, 0, 42, 4, 4.4, { color: 0x99a2a2 }); q.box('glass', -16.5, 29.4, 0, 40, 1, 4.5); q.box('paint', -16.5, 32, 0, 43, 0.2, 5, { color: C.dark }) })
  chimney(k, -104, -72, 3.1, 66); chimney(k, -92, -92, 2.7, 58)
  w.plumes.push({ pos: [-104, 66, -72], radius: 2.6, height: 92, spread: 0.2, density: 0.62, color: [0.82, 0.82, 0.84] }, { pos: [-92, 58, -92], radius: 2.2, height: 80, spread: 0.2, density: 0.5, color: [0.7, 0.7, 0.72] }, { pos: [22, 27, -88], radius: 2.4, height: 26, spread: 0.32, density: 0.16, color: [0.62, 0.52, 0.42], rise: 2 })
  k.beam('steel', [-85, 14, -78], [-101, 12, -73], 2.4, 2.4); k.beam('steel', [-73, 18, -84], [-90, 14, -91], 2, 2)
  k.at(-128, 0, -8, 0, q => { tank(q, 0, 0, 8.5, 11); tank(q, 0, 23, 8.5, 11); tank(q, -21, 11, 7, 9, 0xb7b3a4); for (const [x, z, sx, sz] of [[-9, -12, 44, 0.4], [-9, 35, 44, 0.4], [13, 11.5, 0.4, 47], [-31, 11.5, 0.4, 47]]) q.box('concrete', x, -0.4, z, sx, 1.5, sz, { c: true }) })
  pipeRack(k, [[-112, -4], [-112, -36], [-88, -36]], G, 5); pipeRack(k, [[-108, 16], [-76, 16], [-76, -4]], G, 4)

  // warehouse yard
  k.at(74, 0, 62, 0, q => hall(q, { w: 44, d: 22, h: 9.5, color: 0xb3a68c, trim: 0x6a4a34, doors: 3, vents: 4 }))
  const cols = [0x8d3524, 0x2d5875, 0x4f6b4a, 0xb9822a, 0x8c8f8d, 0x74361f]
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const n = 1 + ((rnd() * 3) | 0); for (let s = 0; s < n; s++) container(k, 112 + j * 7, s * 2.62, 48 + i * 2.75, Math.PI / 2, cols[(rnd() * 6) | 0]) }
  container(k, 36, 0, 47, 0.3, cols[1])
  k.at(20, 0, 48, -0.05, q => haulTruck(q, false)); k.solid(20, 0, 48, 5.4, 6, 10); k.at(29, 0, 50, 0.04, q => haulTruck(q)); k.solid(29, 0, 50, 5.4, 6, 10)

  // construction site
  k.at(-66, 0, 76, 0, q => {
    for (let f = 0; f < 4; f++) {
      q.box('concrete', 0, f * 4 - (f ? 0 : 0.45), 0, 26, 0.45, 18, { c: f === 0 })
      if (f < 3 || true) for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) if (f < 3 || rnd() > 0.4) { q.box('concrete', -12 + i * 6, f * 4 + 0.4, -8 + j * 5.33, 0.55, f < 3 ? 3.65 : 2.2, 0.55); if (f === 0) q.solid(-12 + i * 6, 0, -8 + j * 5.33, 0.6, 4, 0.6) ; if (f === 3) for (const a of [-0.15, 0.15]) for (const b of [-0.15, 0.15]) q.pipe('rust', [-12 + i * 6 + a, 14, -8 + j * 5.33 + b], [-12 + i * 6 + a * 1.3, 16.4, -8 + j * 5.33 + b], 0.022, { d: 1 }) }
    }
    for (let i = 0; i <= 13; i++) for (const e of [0, 1.1]) q.pipe('steel', [-13 + i * 2, 0, 10 + e], [-13 + i * 2, 15.4, 10 + e], 0.03, { d: 1 })
    for (let l = 1; l < 8; l++) { q.box('wood', 0, l * 2, 10.55, 26, 0.05, 1, { d: 1, color: 0xd2bb94 }); for (const e of [0, 1.1]) for (const h of [0, 1]) q.pipe('steel', [-13, l * 2 + h, 10 + e], [13, l * 2 + h, 10 + e], 0.025, { d: 1 }) }
    for (let i = 0; i < 6; i++) q.beam('steel', [-13 + i * 4, 0, 11.1], [-9 + i * 4, 15, 11.1], 0.05, 0.05, { d: 1 })
    q.box('rust', 5, 6, 0.2, 3, 0.3, 6, { d: 1 }); q.box('wood', -6, 4.45, 2, 3, 0.8, 1.4, { color: 0xd8c09a, d: 1 })
  })
  k.at(-92, 0, 96, 0.95, q => towerCrane(q, 42, 38))
  for (let i = 0; i < 9; i++) { const l = i < 4 ? 0 : i < 7 ? 1 : 2, x = [0, 1, 2, 3, 0.5, 1.5, 2.5, 1, 2][i]; k.pipe('concrete', [-44 + x * 1.7, 0.85 + l * 1.45, 84], [-44 + x * 1.7, 0.85 + l * 1.45, 90], 0.84) } k.solid(-41.4, 0, 87, 7, 3.6, 6)
  w.piles.push({ x: -36, z: 100, r: 7, h: 4, mat: 'ore' }, { x: -98, z: 66, r: 6, h: 3.4, mat: 'ore' })
  for (let i = 0; i < 14; i++) k.box('rust', -48 + (i % 7) * 0.14, 0.05 + ((i / 7) | 0) * 0.13, 66, 0.1, 0.1, 9, { d: 1 })
  for (let i = 0; i < 9; i++) { const x = -50 + i * 2.3; k.box('concrete', x, 0, 58, 2, 0.35, 0.6, { d: 1 }); k.box('concrete', x, 0.3, 58, 2, 0.55, 0.26, { color: i % 2 ? 0xffffff : 0xc26a4a }); k.solid(x, 0, 58, 2, 0.9, 0.5) }

  // offices, gate, fence and lights
  k.at(-26, 0, 60, 0, q => { for (let f = 0; f < 2; f++) { q.box('concrete', 0, f * 3.4, 0, 18, 3.4, 9, { color: 0xe2dccb }); for (const s of [-1, 1]) { q.box('glass', 0, f * 3.4 + 1, s * 4.5, 16.5, 1.5, 0.12); for (let i = 0; i < 8; i++) q.box('paint', -8.2 + i * 2.35, f * 3.4 + 1, s * 4.53, 0.12, 1.5, 0.16, { color: C.white, d: 1 }) } } q.solid(0, 0, 0, 18, 7, 9); q.box('concrete', 0, 6.8, 0, 18.6, 0.4, 9.6); q.box('paint', 0, 0, 4.6, 1.8, 2.3, 0.12, { color: C.dark }); q.box('paint', 0, 2.6, 5.5, 4, 0.14, 2.2, { color: C.blue }); for (const x of [-5, 1, 6]) { q.box('steel', x, 7.2, -1, 1.6, 1.1, 1.1); q.cyl('paint', x, 8.3, -1, 0.42, 0.06, { color: C.dark, d: 1 }) } })
  k.at(8.5, 0, 150, 0, q => { q.box('concrete', 0, -0.2, 0, 3.6, 0.4, 3.6); q.box('corrugated', 0, 0.2, 0, 3, 1, 3, { color: 0xc4c1b2, c: true }); q.box('glass', 0, 1.2, 0, 2.95, 1.2, 2.95); q.box('paint', 0, 2.4, 0, 3.8, 0.22, 3.8, { color: C.blue }); q.pipe('paint', [-2.6, 1.05, 0], [-13, 1.05, 0], 0.06, { color: C.red }); q.box('paint', -2.5, 0, 0, 0.4, 1.2, 0.5, { color: C.yellow }) })
  k.fence([[13, 150], [70, 148], [150, 120], [168, 40]], G); k.fence([[-5, 150], [-60, 150], [-140, 128], [-172, 60], [-170, -60]], G)
  floodMast(k, 44, 0, 14, lamps, 18); floodMast(k, -14, 0, 6, lamps, 18); floodMast(k, -88, 0, 14, lamps, 18); floodMast(k, 104, G(104, -90), -90, lamps, 18)
  for (const z of [52, 80, 108, 136, 164, 192]) streetLamp(k, 6.2, G(6.2, z), z, -Math.PI / 2, lamps)
  for (const x of [-34, -64, -94]) streetLamp(k, x, 0, 34.5, Math.PI, lamps)
  for (const x of [34, 60]) streetLamp(k, x, 0, 24.5, 0, lamps)

  // excavator base on the first bench (its boom and wheel are animated below)
  k.at(EX[0], G(EX[0], EX[1]), EX[1], EX[2], q => {
    for (const s of [-1, 1]) for (const e of [-1, 1]) { q.box('rubber', s * 5.5, 0, e * 4.5, 2.8, 1.9, 8, { color: 0x8a8580 }); q.box('paint', s * 5.5, 0.4, e * 4.5, 3, 1, 6.4, { color: C.dark }) }
    q.solid(0, 0, 0, 14, 5, 17); q.box('paint', 0, 1.9, 0, 12, 1.4, 12, { color: C.yellow }); q.cyl('steel', 0, 3.3, 0, 5, 1.2)
  })

  // loose objects, clutter, decals
  const P = (kind, x, z, size, mass, y = 0) => w.props.push({ kind, p: [x, G(x, z) + y, z], yaw: rnd() * 6, size, mass })  // Fuel barrels beside the road at the plant entrance
  for (const z of [82, 84, 86]) P('barrel', 4.8, z, [0.58, 0.88, 0.58], 28)  // Safety cones marking the road edge at the plant entrance
  for (const z of [76, 78, 80]) P('cone', 4.6, z, [0.42, 0.72, 0.42], 3)
  for (const [x, z] of [[14, 84], [14.8, 84.4], [14.2, 85.2], [-10, 62], [-9.2, 62.5], [48, 44], [49, 44.6], [48.4, 45.4], [-20, -30], [-21, -30.6]]) P('barrel', x, z, [0.58, 0.88, 0.58], 28)
  P('barrel', 14.5, 84.7, [0.58, 0.88, 0.58], 28, 0.92)
  for (const [x, z, y] of [[17, 80, 0], [17, 80, 0.85], [18.2, 80.3, 0], [52, 47, 0], [53.1, 47.2, 0], [52.5, 47, 0.85], [-30, 52, 0]]) P('crate', x, z, [0.8, 0.8, 0.8], 24, y)
  for (let i = 0; i < 8; i++) P('cone', -30 - i * 3, 55.5, [0.42, 0.72, 0.42], 3)
  for (let i = 0; i < 5; i++) P('cone', 5.4, 60 + i * 4, [0.42, 0.72, 0.42], 3)
  for (let i = 0; i < 60; i++) { const s = rnd() * 260 - 100, x = i % 2 ? (rnd() - 0.5) * 7 : s - 60, z = i % 2 ? 30 + rnd() * 150 : 29 + (rnd() - 0.5) * 6; w.decals.push({ t: [0, 1, 2, 3, 0][i % 5], x, z, w: 1.4 + rnd() * 3, l: 1.4 + rnd() * 4, r: rnd() * 6 }) }
  w.oldSkids.push(...[[[-1.5, 118], [-1.2, 104], [0.4, 92], [2.4, 82], [3.1, 74]], [[2, 64], [1, 52], [-3, 42], [-12, 34], [-24, 30]], [[1.8, 70], [2.4, 58], [6, 44], [16, 33], [30, 30]], [[-60, 29], [-74, 28], [-88, 31]]].map(p => smoothPath(p, 1).map(q => [q[0], q[1]])))
  for (let i = 0; i < 520; i++) { const a = rnd() * 6.28, r = 130 + rnd() * 330, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) > 480 || Math.abs(z) > 480 || w.roads.some(q => nearestOnPath(q.pts, x, z).d < 9)) continue; const s = 0.15 + rnd() ** 4 * 3.2; w.rocks.push({ x, z, y: G(x, z), s }) }
  w.sparks.push([-30, 5.2, 71], [-60.5, 8.6, 84.8], [18, 6.8, -80])
  switchBox(w, 9.5, 66, -Math.PI / 2, on => (on ? 'Stop the plant' : 'Start the plant'), on => (on ? 'Plant running: conveyors, stacks and excavator are live' : 'Plant stopped'))
}
const EX = [150, -142, -2.2]

function Dynamics({ world }) {
  return <><BeltLoad world={world} /><Excavator world={world} /><Hauler world={world} /><Sparks points={world.sparks} /></>
}

/** Bucket-wheel excavator: slewing superstructure with a turning wheel. */
function Excavator({ world }) {
  const top = useKitPart(world, k => {
    const Y = C.yellow
    k.box('paint', 0, 0, 0, 9, 1, 10, { color: Y }); k.box('corrugated', -1.5, 1, 1.5, 5, 4.4, 5.5, { color: 0xbab6a4 }); k.box('glass', -1.5, 3.4, 1.5, 5.1, 1, 5.4); k.box('paint', 2.6, 1, 3, 2.4, 2.8, 3, { color: C.dark })
    k.truss('paint', [0, 2, -4], [0, 9, -33], 2.6, 2.4, { color: Y, bay: 2.6 }); k.truss('paint', [0, 2, 4], [0, 6.5, 26], 2.6, 2.2, { color: Y, bay: 2.8 })
    k.lattice('paint', 0, 1, 1, 20, 3.6, { color: Y, taper: 0.35, bay: 3, t: 0.2, solid: false }); k.beam('rubber', [0, 3.4, -4], [0, 10.4, -31], 1.2, 0.08)
    for (const s of [-1, 1]) { k.pipe('steel', [s * 0.5, 20, 1], [s * 1.2, 11.4, -30], 0.09); k.pipe('steel', [s * 0.5, 20, 1], [s * 1.2, 11.2, -17], 0.07); k.pipe('steel', [s * 0.5, 20, 1], [s * 1.2, 8.7, 25], 0.09) }
    k.box('concrete', 0, 4.4, 27, 5, 4, 3.4); k.rail([[-4.4, 1, -4.8], [4.4, 1, -4.8], [4.4, 1, 4.8]]); k.box('paint', 2.4, 8, -26, 1.8, 2, 2.4, { color: C.white }); k.box('glass', 2.45, 8.8, -26.1, 1.8, 1, 2.45)
    k.sphere('light', 0, 20.4, 1, 0.25, { color: [3, 0.12, 0.05] })
  })
  const wheel = useKitPart(world, k => {
    k.pipe('paint', [-1, 0, 0], [1, 0, 0], 1.1, { color: C.dark })
    for (const s of [-0.75, 0.75]) for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, b = a + Math.PI / 12, R = 4.6; k.beam('paint', [s, Math.sin(a) * R, Math.cos(a) * R], [s, Math.sin(b) * R, Math.cos(b) * R], 0.24, 0.5, { color: C.yellow }); if (i % 3 === 0) k.beam('paint', [s, 0, 0], [s, Math.sin(a) * R, Math.cos(a) * R], 0.2, 0.34, { color: C.yellow }) }
    for (let i = 0; i < 12; i++) k.at(0, 0, 0, 0, q => { q.box('rust', 0, 4.7, 0, 1.9, 1.3, 1.1); q.box('steel', 0, 5.9, 0.5, 2, 0.35, 0.16) }, i * Math.PI / 6)
  })
  const slew = useRef(), spin = useRef(), v = useRef(0.5), t = useRef(0)
  const y = useMemo(() => world.field.at(EX[0], EX[1]), [world])
  useFrame((_, dt) => {
    if (runtime.freeze) return
    v.current = damp(v.current, useStore.getState().power ? 0.55 : 0, 0.7, dt); t.current += dt * v.current
    slew.current.rotation.y = EX[2] + Math.sin(t.current * 0.12) * 0.42; spin.current.rotation.x -= dt * v.current
    if (v.current > 0.3 && Math.random() < dt * 5) { const p = spin.current.getWorldPosition(new Vector3()); runtime.puffs?.emit(p.x, p.y - 3.5, p.z, 5, 0.4 * (1 - runtime.wx.wet)) }
  })
  return <group ref={slew} position={[EX[0], y + 4.5, EX[1]]} rotation={[0, EX[2], 0]}><primitive object={top} /><group ref={spin} position={[0, 9.4, -36]}><primitive object={wheel} /></group></group>
}

/** Loaded haul truck shuttling between the pit floor and the plant. */
function Hauler({ world }) {
  const g = useKitPart(world, k => haulTruck(k)), path = useMemo(() => [...HAUL.slice(0, 2).reverse().map(p => [p[0], p[1], 0]), ...RAMP], [])
  const s = useRef({ i: 14, dir: 1, v: 0, body: null, last: 0 })
  useMemo(() => { s.current.body = world.physics.addKinematic([5.4, 5, 10]) }, [world])
  useFrame((_, dt0) => {
    const dt = Math.min(dt0, 0.1), o = s.current; if (runtime.freeze && o.set) return; o.set = true
    const p = path[Math.floor(o.i)], q = path[Math.min(path.length - 1, Math.floor(o.i) + 1)], f = o.i % 1, x = p[0] + (q[0] - p[0]) * f, z = p[1] + (q[1] - p[1]) * f
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, near = Math.hypot(runtime.pos.x - x, runtime.pos.z - z)
    const ahead = ((runtime.pos.x - x) * (q[0] - p[0]) + (runtime.pos.z - z) * (q[1] - p[1])) * o.dir > 0
    o.v = damp(o.v, near < 17 && ahead ? 0 : 7, 1, dt); o.i += o.dir * o.v * dt / L
    if (o.i >= path.length - 1.01) { o.i = path.length - 1.01; o.dir = -1 } else if (o.i <= 0) { o.i = 0; o.dir = 1 }
    const y = world.field.at(x, z), fx = (q[0] - p[0]) / L * o.dir, fz = (q[1] - p[1]) / L * o.dir, yaw = Math.atan2(-fx, -fz)
    const slope = Math.atan2(world.field.at(x + fx * 4, z + fz * 4) - world.field.at(x - fx * 4, z - fz * 4), 8)
    g.position.set(x, y, z); let d = yaw - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.order = 'YXZ'; g.rotation.y += Math.abs(d) > 2.5 && o.v < 9 ? d : d * (1 - Math.exp(-3 * dt)); g.rotation.x = damp(g.rotation.x, slope, 3, dt)
    o.body.move(x, y + 2.5, z, g.rotation.y)
    if (o.v > 2 && Math.random() < dt * 14) runtime.puffs?.emit(x - fx * 4, y + 0.6, z - fz * 4, 3.4, 0.42 * (1 - runtime.wx.wet))
  })
  return <primitive object={g} />
}
export default def
