import { useRef, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { TorusGeometry, Mesh, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { Noise, smoothstep, clamp, nearestOnPath, smoothPath, damp } from '../../core/noise.js'
import { useKitPart, switchBox } from '../parts/moving.jsx'
import { container, streetLamp, COLORS as C } from '../parts/industrial.js'
import { useStore } from '../../state/store.js'
import { runtime } from '../../core/runtime.js'

const N = new Noise(404)
const ROAD = smoothPath([[-60, 560], [-30, 380], [14, 240], [18, 120], [4, 20], [-26, -90], [-20, -220], [60, -360], [90, -560]], 10)
// [x, z, radius, height]
const MESAS = [[-240, -190, 92, 78], [-120, -330, 66, 104], [235, -270, 105, 92], [330, 40, 70, 58], [-370, 90, 88, 84], [120, -420, 58, 70], [-300, 380, 90, 66], [420, 330, 95, 88], [-620, -260, 170, 150], [690, -420, 210, 170], [40, -820, 230, 190], [-420, -760, 180, 160], [760, 260, 200, 140]]
const CAMP = [42, 62]

function dunes(x, z) {
  // transverse dunes: long windward slope, short slip face, bent and broken by low-frequency noise
  const a = N.fbm(x * 0.0028, z * 0.0028, 3), b = N.fbm(x * 0.0036 + 40, z * 0.0036, 3)
  const wave = (u, sharp) => { const f = u - Math.floor(u); return f < sharp ? (f / sharp) ** 1.35 : 1 - smoothstep(0, 1, (f - sharp) / (1 - sharp)) }
  const u = (x * 0.92 + z * 0.39) / 118 + a * 1.9, v = (x * 0.7 + z * 0.71) / 41 + b * 2.4
  return wave(u, 0.74) * (17 + 24 * clamp(0.5 + b)) + wave(v, 0.7) * 3.6 * clamp(0.6 + a) + N.ridged(x * 0.0016, z * 0.0016, 3) * 12
}
const mesaD = (x, z) => { let m = 0; for (const [cx, cz, r, h] of MESAS) { const d = Math.hypot(x - cx, z - cz); if (d > r * 1.9) continue; const e = d + N.fbm(x * 0.017 + cx, z * 0.017, 4) * r * 0.55 + Math.abs(N.get(x * 0.06, z * 0.06)) * 5; const t = clamp((r * 1.12 - e) / (r * 0.5)); m = Math.max(m, h * (0.30 * smoothstep(0, 0.45, t) + 0.34 * smoothstep(0.42, 0.52, t) + 0.36 * smoothstep(0.66, 0.74, t)) + smoothstep(0.75, 1, t) * N.fbm(x * 0.03, z * 0.03, 3) * 7) } return m }

function height(x, z) {
  const m = mesaD(x, z), rd = nearestOnPath(ROAD, x, z), cd = Math.hypot(x - CAMP[0], z - CAMP[1])
  const flat = Math.min(smoothstep(12, 95, rd.d), smoothstep(48, 130, cd))
  const plain = N.fbm(x * 0.006, z * 0.006, 4) * 4 + 1, h = plain + (dunes(x, z) - plain) * flat * (1 - smoothstep(4, 40, m)) + m
  const y = 1 + N.fbm(rd.s * 0.004, 2.2, 2) * 7
  return h + (y - h) * (1 - smoothstep(6, 26, rd.d))
}
const ARCH = [-62, -62, 0.9]

const def = {
  id: 'desert', seed: 31, hdri: 'day_desert', spawn: [26, 104, 0.28], truck: [15, 92, 0.12], truckColor: 0xc9b48c, lampsNeedPower: true,
  dust: [0.72, 0.52, 0.33], wind: [0.92, 0.39], fog: { density: 0.00125, base: 0, falloff: 0.010, uniform: 0.35 }, wetness: 0.5,
  ground: { layers: ['sand', 'sandstone', 'sandstone'], scale: [5, 5.5, 15], tint: [[0.95, 0.90, 0.84], [0.80, 0.68, 0.56], [0.92, 0.62, 0.45]], slope: [0.27, 0.45], strata: 1, puddles: 0.2 },
  grade: { shadows: [0.004, 0.0, 0.014], highs: [0.024, 0.008, -0.022], contrast: 0.24, saturation: 1.04 },
  grass: { density: 0.35, height: 0.36, root: [0.16, 0.13, 0.06], tip: [0.45, 0.40, 0.20], dry: [0.62, 0.50, 0.28] },
  particles: { motes: 0.7, sand: 1 }, rockMaterial: 'rockSand',
  height,
  mask: (x, z, h, ny) => {
    const m = mesaD(x, z), rd = nearestOnPath(ROAD, x, z).d, cd = Math.hypot(x - CAMP[0], z - CAMP[1]), n = N.fbm(x * 0.02, z * 0.02, 4), plain = 1 - Math.min(smoothstep(20, 80, rd), smoothstep(40, 110, cd))
    return [clamp(plain * (0.42 + n) + smoothstep(1, 14, m) * 0.6), plain * (ny > 0.93 ? 1 : 0) * smoothstep(0.05, 0.4, n) * 0.6]
  },
  trees: w => { const bush = []; for (let i = 0; i < 1600 && bush.length < 110; i++) { const x = (w.rnd() - 0.5) * 500, z = (w.rnd() - 0.5) * 760, d = nearestOnPath(ROAD, x, z).d; if (d < 9 || d > 85 || Math.hypot(x - CAMP[0], z - CAMP[1]) < 34 || mesaD(x, z) > 2) continue; bush.push({ x, z, y: w.field.at(x, z), s: 0.5 + w.rnd() * 0.75, w: 1.25, r: w.rnd() * 6, c: w.rnd() * 0.4 }) } return { scrub: bush } },
  build,
  Dynamics,
}

function build(w) {
  const { kit: k, field, rnd, lamps } = w, G = (x, z) => field.at(x, z)
  w.roads.push({ pts: ROAD.filter(p => Math.abs(p[1]) < 520), width: 7.6, type: 'asphalt', marks: true }, { pts: [[16, 96], [24, 84], [34, 74], [44, 66]], width: 5, type: 'gravel' })
  const [cx, cz] = CAMP
  // field station
  k.at(cx + 8, G(cx + 8, cz - 8), cz - 8, -0.25, q => {
    q.box('concrete', 0, -0.7, 0, 12.6, 1, 7.6, { c: true }); q.box('corrugated', 0, 0.3, -3.4, 12, 3.2, 0.16, { color: 0xb9b2a0 }); for (const s of [-1, 1]) q.box('corrugated', s * 6, 0.3, 0, 0.16, 3.2, 7, { color: 0xb9b2a0 })
    q.box('corrugated', -3.6, 0.3, 3.4, 4.8, 3.2, 0.16, { color: 0xb9b2a0 }); q.box('corrugated', 4.4, 0.3, 3.4, 3.2, 3.2, 0.16, { color: 0xb9b2a0 }); q.box('corrugated', 0.8, 2.6, 3.4, 4.2, 0.9, 0.16, { color: 0xb9b2a0 }); q.box('paint', 0.0, 0.3, 3.4, 1.1, 2.3, 0.1, { color: 0x4f6b6e }); q.box('glass', 1.7, 1.1, 3.4, 2.1, 1.3, 0.08); q.box('paint', 1.7, 0.3, 3.4, 2.2, 0.8, 0.14, { color: 0xb9b2a0 })
    q.box('corrugated', 0, 3.56, 0.6, 13.4, 0.12, 9.4, { rx: 0.05, color: 0xa39c8d }); for (const x of [-6, 0, 6]) q.pipe('steel', [x, 0.2, 5], [x, 3.4, 5], 0.05, { c: true }); q.solid(0, 0, 0, 12, 4, 7)
    q.box('steel', -4, 3.8, -1, 1.4, 0.9, 1.1); for (let i = 0; i < 3; i++) q.at(2 + i * 1.5, 4.2, -1, 0, p => p.box('glass', 0, 0, 0, 1.35, 0.05, 2.2), 0.3); q.pipe('steel', [5, 3.6, -2.5], [5, 8, -2.5], 0.04); q.cyl('paint', 5, 6.8, -2.3, 0.45, 0.12, { rx: 1.3, color: C.white })
    q.box('light', 0, 3.1, 3.55, 0.4, 0.14, 0.12, { color: [1, 0.72, 0.42] }); const p = q.world(0, 2.9, 4.4); lamps.push({ pos: p.toArray(), color: 0xffc07a, power: 90, range: 24 })
  })
  container(k, cx - 6, G(cx - 6, cz - 17), cz - 17, 0.9, 0x9c5a34); container(k, cx + 22, G(cx + 22, cz - 2), cz - 2, 0.2, 0x3c6470)
  // solar field
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { const x = cx + 26 + i * 3.4, z = cz + 14 + r * 5.4; k.at(x, G(x, z), z, 0, q => { q.at(0, 1.5, 0, 0, p => { p.box('glass', 0, 0, 0, 3.2, 0.05, 2.1); for (const s of [-1, 0, 1]) p.box('steel', s * 1.58, -0.02, 0, 0.05, 0.09, 2.14, { d: 1 }); for (const s of [-1, -0.33, 0.33, 1]) p.box('steel', 0, -0.02, s * 1.05, 3.2, 0.09, 0.04, { d: 1 }) }, 0.5); for (const s of [-1, 1]) q.pipe('steel', [s * 1.2, -0.3, 0], [s * 1.2, 1.5, 0], 0.045); q.solid(0, 0, 0, 3.2, 1.9, 1.6) }) }
  // water tower
  k.at(cx - 14, G(cx - 14, cz - 4), cz - 4, 0.3, q => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { q.beam('rust', [a * 2, -0.4, b * 2], [a * 1.4, 7, b * 1.4], 0.2, 0.2, { color: 0xc0a898 }); q.solid(a * 1.9, 0, b * 1.9, 0.3, 4, 0.3) } for (let i = 0; i < 4; i++) { const p = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]], [a, b] = [p[i], p[i + 1]]; for (const y of [2.4, 4.8]) { const s = 2 - 0.6 * y / 7; q.beam('rust', [a[0] * s, y, a[1] * s], [b[0] * s, y, b[1] * s], 0.1, 0.1, { color: 0xc0a898 }) } q.pipe('steel', [a[0] * 1.95, 0.2, a[1] * 1.95], [b[0] * 1.8, 2.4, b[1] * 1.8], 0.02, { d: 1 }) } q.box('wood', 0, 7, 0, 3.8, 0.14, 3.8); q.cyl('corrugated', 0, 7.14, 0, 1.75, 3.2, { color: 0xb0a28c }); q.cyl('corrugated', 0, 10.34, 0, 1.95, 0.9, { shape: 'cone', color: 0x9a8a76 }); q.pipe('steel', [0, 7, 0], [0, 0, 0], 0.08) })
  // radio mast with guy wires; its beacon is on the station's power
  const mx = cx - 2, mz = cz - 40, my = G(mx, mz)
  k.lattice('paint', mx, mz, my, my + 44, 0.9, { color: 0xb8452c, bay: 1.1, t: 0.07 }); for (let i = 0; i < 3; i++) { const a = i * 2.094; for (const h of [18, 32, 42]) k.pipe('steel', [mx, my + h, mz], [mx + Math.cos(a) * 20, G(mx + Math.cos(a) * 20, mz + Math.sin(a) * 20), mz + Math.sin(a) * 20], 0.035) ; k.box('concrete', mx + Math.cos(a) * 20, G(mx + Math.cos(a) * 20, mz + Math.sin(a) * 20) - 0.4, mz + Math.sin(a) * 20, 1.2, 0.8, 1.2) }
  for (const [h, a] of [[30, 0.4], [34, 2.5]]) { k.cyl('paint', mx + Math.cos(a) * 0.8, my + h, mz + Math.sin(a) * 0.8, 0.9, 0.3, { rx: 1.57, ry: a, color: C.white }) }
  w.beacon = [mx, my + 44.4, mz]
  // power line along the road
  let prev = null
  for (let i = 4; i < ROAD.length - 4; i += 4) { const [x0, z0] = ROAD[i], [x1, z1] = ROAD[i + 1], L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L, nz = (x1 - x0) / L, x = x0 - nx * 10, z = z0 - nz * 10; if (Math.abs(z) > 495) continue; const y = G(x, z), top = y + 8.6; k.pipe('wood', [x, y - 0.6, z], [x, top + 0.5, z], 0.14, { color: 0x8a7660, c: true }); k.beam('wood', [x - nx * 1.1, top, z - nz * 1.1], [x + nx * 1.1, top, z + nz * 1.1], 0.12, 0.14, { color: 0x8a7660 }); const now = [-1, 0, 1].map(s => [x + nx * s, top + 0.22, z + nz * s]); for (const p of now) k.cyl('paint', p[0], p[1] - 0.12, p[2], 0.05, 0.16, { color: 0x5b7f78, d: 1 }); if (prev) now.forEach((p, j) => { const q = prev[j]; let a = q; for (let t = 1; t <= 7; t++) { const f = t / 7, c = [0, 1, 2].map(e => q[e] + (p[e] - q[e]) * f); c[1] -= Math.sin(f * Math.PI) * 0.9; k.pipe('rubber', a, c, 0.014); a = c } }); prev = now }
  for (const [x, z] of [[cx - 12, cz + 10], [cx + 18, cz + 6]]) streetLamp(k, x, G(x, z), z, 2.4, lamps, { h: 6 })
  // pump jack base
  const p = PUMP; k.at(p[0], G(p[0], p[1]), p[1], p[2], q => { q.box('concrete', 0, -0.4, 0.4, 3, 0.8, 8.5, { c: true }); for (const s of [-1, 1]) { q.beam('paint', [s * 1, 0.4, -1.1], [s * 0.22, 5.2, 0], 0.22, 0.22, { color: 0x2f3b38 }); q.beam('paint', [s * 1, 0.4, 1.3], [s * 0.22, 5.2, 0], 0.22, 0.22, { color: 0x2f3b38 }); q.beam('paint', [s * 0.8, 2.2, -0.68], [s * 0.8, 2.2, 0.78], 0.1, 0.1, { color: 0x2f3b38 }) } q.box('paint', 0, 0.4, 3.2, 1.3, 1.5, 1.7, { color: C.green }); q.box('paint', 0, 0.4, 4.6, 1, 1, 0.9, { color: C.yellow }); q.cyl('rust', 0, 0.2, -3.5, 0.2, 1.5); q.solid(0, 0, 0.4, 2, 5, 6) })

  // natural arch: a torus broken up with noise, seated in the sand
  const g0 = new TorusGeometry(13, 3.9, 26, 84, Math.PI * 1.12); g0.deleteAttribute('uv'); g0.deleteAttribute('normal')
  const g = mergeVertices(g0, 1e-3), a = g.attributes.position, v = new Vector3(), c = Math.cos(ARCH[2]), s = Math.sin(ARCH[2]), y0 = G(ARCH[0], ARCH[1])
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i); const an = Math.atan2(v.y, v.x) - 0.19, rx = Math.cos(an) * 13, ry = Math.sin(an) * 13, d = new Vector3(v.x, v.y, v.z).applyAxisAngle(new Vector3(0, 0, 1), -0.19); const ox = d.x - rx, oy = d.y - ry
    const fat = 1.0 + 0.75 * (1 - clamp(Math.sin(an))) ** 1.4 + N.fbm(rx * 0.12 + v.z * 0.1, ry * 0.12, 4) * 0.7 + (N.get(ry * 0.55, 3) + N.get(ry * 1.7, 7) * 0.5) * 0.09
    const X = rx * 1.02 + ox * fat, Y = ry * 0.98 + oy * fat, Zz = v.z * fat * 1.25
    a.setXYZ(i, ARCH[0] + X * c + Zz * s, y0 + Y - 0.8, ARCH[1] - X * s + Zz * c)
  }
  g.computeVertexNormals(); const m = new Mesh(g, w.lib.rockSand); m.castShadow = m.receiveShadow = true; w.extra.add(m); w.trimesh.push({ pos: new Float32Array(a.array), idx: new Uint32Array(g.index.array) })

  for (let i = 0; i < 2600; i++) { const x = (rnd() - 0.5) * 980, z = (rnd() - 0.5) * 980, q = mesaD(x, z), rd = nearestOnPath(ROAD, x, z).d; if (rd < 7 || Math.hypot(x - cx - 14, z - cz - 6) < 34 || q > 14) continue; const near = q > 0.3 ? 1 : 0; if (!near && (rnd() > 0.2 || rd > 100)) continue; w.rocks.push({ x, z, y: G(x, z) - 0.15, s: 0.16 + rnd() ** 3.4 * (near ? 5.5 : 2.4) }) }
  for (let i = 0; i < 12; i++) { const an = i * 0.55, r = 15 + rnd() * 7, x = ARCH[0] + Math.cos(an) * r, z = ARCH[1] + Math.sin(an) * r; w.rocks.push({ x, z, y: G(x, z) - 0.2, s: 0.8 + rnd() * 1.7 }) }
  // sand drifting across the asphalt
  for (let i = 0; i < 64; i++) { const [x, z] = ROAD[4 + ((rnd() * (ROAD.length - 8)) | 0)]; if (Math.abs(z) > 480) continue; w.decals.push({ t: i % 4 ? 2 : 3, x: x + (rnd() - 0.5) * 7, z: z + (rnd() - 0.5) * 9, w: 4 + rnd() * 6, l: 2 + rnd() * 4, r: rnd() * 6 }) }
  w.oldSkids.push(...[[[14, 118], [15, 106], [18, 98], [24, 88]], [[17, 160], [18, 146], [17, 132], [14.5, 122]]].map(q => smoothPath(q, 1).map(e => [e[0], e[1]])))
  const P = (kind, x, z, size, mass, y = 0) => w.props.push({ kind, p: [x, G(x, z) + y, z], yaw: rnd() * 6, size, mass })
  for (const [x, z, y] of [[44, 66, 0], [44.8, 66.4, 0], [45.4, 65.8, 0], [44.4, 66.2, 0.92], [30, 82, 0], [38, 48, 0]]) P('barrel', x, z, [0.58, 0.88, 0.58], 26, y)
  for (const [x, z, y] of [[39, 61, 0], [39.9, 61.2, 0], [39.4, 61.1, 0.85], [58, 66, 0]]) P('crate', x, z, [0.8, 0.8, 0.8], 22, y)
  switchBox(w, 41, 69, 0.2, on => (on ? 'Shut down the generator' : 'Start the generator'), on => (on ? 'Generator running: pump, beacon and lamps have power' : 'Generator off'))
}
const PUMP = [-8, 46, 0.7]  for (const [x, z] of [[24.2, 95], [24.9, 94.4], [20.8, 95.2]]) P('barrel', x, z, [0.58, 0.88, 0.58], 26)
  // Safety cones in a half circle around the supply area
  for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; P('cone', 22.6 + Math.cos(a) * 4.2, 95.4 + Math.sin(a) * 3, [0.42, 0.72, 0.42], 3) }

function Dynamics({ world }) {
  const beam = useKitPart(world, k => { k.beam('paint', [0, 0, -4.2], [0, 0, 3.6], 0.36, 0.55, { color: C.yellow }); for (let i = -3; i <= 3; i++) { const a = i * 0.13; k.box('paint', 0, Math.sin(a) * 1.9 - 0.25, -4.1 - Math.cos(a) * 0.55, 0.5, 0.5, 0.55, { rx: -a, color: C.yellow }) } })
  const crank = useKitPart(world, k => { for (const s of [-0.8, 0.8]) { k.box('paint', s, -0.25, -0.3, 0.2, 0.5, 2.4, { color: 0x2f3b38 }); k.box('paint', s, -0.7, 1.2, 0.3, 1.4, 1, { color: C.yellow }) } k.pipe('steel', [-0.9, 0, 0], [0.9, 0, 0], 0.12) })
  const b = useRef(), c = useRef(), rod = useRef(), l = useRef(), t = useRef({ a: 0, v: 1.1 }), y = useMemo(() => world.field.at(PUMP[0], PUMP[1]), [world])
  useFrame((_, dt) => {
    const on = useStore.getState().power, o = t.current; if (!runtime.freeze) { o.v = damp(o.v, on ? 1.15 : 0, 0.8, dt); o.a += o.v * dt }
    const tilt = Math.sin(o.a) * 0.27; b.current.rotation.x = tilt; c.current.rotation.x = o.a; rod.current.position.y = 1.2 + Math.sin(tilt) * 4.4 + 2
    const blink = on && Math.sin(o.a * 2.6) > 0 ? 1 : 0; l.current.material.emissiveIntensity = damp(l.current.material.emissiveIntensity, blink * 14, 14, dt)
  })
  return <>
    <group position={[PUMP[0], y, PUMP[1]]} rotation={[0, PUMP[2], 0]}><group ref={b} position={[0, 5.4, 0]}><primitive object={beam} /></group><group ref={c} position={[0, 2.3, 3]}><primitive object={crank} /></group><mesh ref={rod} position={[0, 3, -4.55]}><cylinderGeometry args={[0.035, 0.035, 4.2, 8]} /><meshStandardMaterial metalness={0.9} roughness={0.35} color="#999" /></mesh></group>
    <mesh ref={l} position={world.beacon}><sphereGeometry args={[0.28, 16, 12]} /><meshStandardMaterial color="#300" emissive="#ff2010" emissiveIntensity={0} /></mesh>
  </>
}
export default def
