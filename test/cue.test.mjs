import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { halted } from '../src/engine/speed.mjs'
import { BORED, life, lidAt, REACH } from '../src/renderer/cue/life.mjs'
import { BAR, between, carry, CLIPS, dome, EYE, FIELDS, HOLDS, lane, poseFrom, projector, REST } from '../src/renderer/cue/pose.mjs'

const assets = 'src/renderer/assets/cue/'
const motion = JSON.parse(readFileSync(`${assets}cue-rosto.json`, 'utf8'))
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} longe de ${b}`)

test('os olhos caem onde o Blender os pôs', () => {
  // O meio do recorte de cada olho no render de 2160 pontos (olhos.json do cue4.py).
  for (const [sign, x] of [[-1, 0.41134], [1, 0.58866]]) {
    const at = projector(REST)([sign * EYE.x, dome(sign * EYE.x, EYE.z) - 0.004, EYE.z])
    near(at[0], x, 0.0008, 'x do olho')
    near(at[1], 0.44421, 0.0012, 'y do olho')
  }
  // O eixo do tubo, medido no render dele.
  near(BAR.axis, 0.5646, 0.0015, 'eixo da barra')
})

test('cada trecho filmado existe, e o rosto dele também, quadro por quadro', () => {
  assert.deepEqual(motion.campos, [...FIELDS])
  for (const [name, { start, frames, turn }] of Object.entries(CLIPS)) {
    assert.ok(existsSync(`${assets}cue-${name}.webm`), name)
    const act = name.split('-')[0]
    assert.ok(motion.gestos[act].length >= start + (turn ?? frames), `${name}: falta rosto`)
    if (turn) assert.equal(frames % turn, 0, `${name}: a volta não fecha`)
  }
  for (const act of HOLDS) for (const part of ['in', 'loop', 'out']) assert.ok(CLIPS[`${act}-${part}`], `${act}-${part}`)
  const clips = readdirSync(assets).filter(f => f.endsWith('.webm')).map(f => f.slice(4, -5))
  assert.deepEqual(clips.sort(), Object.keys(CLIPS).sort(), 'vídeo que ninguém usa')
  for (const rows of Object.values(motion.gestos)) for (const row of rows) assert.ok(row.length === FIELDS.length && row.every(Number.isFinite))
})

test('todo gesto começa e acaba no repouso: qualquer um emenda em qualquer outro', () => {
  const body = ['up', 'hx', 'tilt', 'nod', 'sq', 'y', 'turn']
  for (const [act, rows] of Object.entries(motion.gestos)) {
    const first = poseFrom(rows[0])
    const last = poseFrom(rows.at(-1))
    for (const k of body) {
      near(first[k], REST[k], 0.03, `${act} começa: ${k}`)
      near(last[k], REST[k], k === 'tilt' || k === 'nod' || k === 'turn' ? 1.2 : 0.03, `${act} acaba: ${k}`)
    }
  }
})

test('dormindo, os olhos só abrem depois de a tela clarear', () => {
  for (const row of motion.gestos.dorme) {
    const p = poseFrom(row)
    if (p.dim > 0.5) assert.ok(p.lid < 0.05, `tela a ${p.dim} com o olho a ${p.lid}`)
  }
})

test('levar o corpo de uma pose à outra põe cada ponto no lugar', () => {
  const from = { ...REST, tilt: -6, nod: 8, sq: 0.94 }
  const to = { ...REST, tilt: 4, hx: 0.05 }
  const m = carry(from, to)
  for (const v of [[-0.9, -0.2, -0.7], [0.9, -0.2, -0.7], [0, -0.2, 0.85]]) {
    const [x, y] = projector(from)(v)
    const want = projector(to)(v)
    near(m[0] * x + m[2] * y + m[4], want[0], 1e-9, 'x')
    near(m[1] * x + m[3] * y + m[5], want[1], 1e-9, 'y')
  }
  assert.deepEqual(between(from, to, 0), from)
  assert.deepEqual(between(from, to, 1).tilt, 4)
})

test('a barra: em 0% a cauda cabe atrás dele, em 100% o nariz encosta no fim, e num painel estreito ele não anda para trás', () => {
  const { first, last } = lane(0, 800, 59)
  assert.ok(first > BAR.tube * 59 && first < 100)
  near(last + BAR.nose * 59, 800, 1e-9, 'fim')
  const tight = lane(0, 20, 59)
  assert.ok(tight.last >= tight.first)
})

/** @param {number[]} list */
const dice = list => {
  let i = 0
  return () => list[i++ % list.length]
}

test('a piscada fecha depressa, abre devagar e volta inteira', () => {
  assert.equal(lidAt(-1), 1)
  assert.equal(lidAt(0.08), 0)
  assert.ok(lidAt(0.03) < lidAt(0.29), 'abre mais devagar do que fecha')
  assert.equal(lidAt(0.4), 1)
})

test('o olhar segue o mouse, dentro do alcance, e se cansa', () => {
  const e = life(dice([0.9, 0.7, 0.8]))
  e.look({ x: 5, y: 0 })
  let v = e.tick(0.016, 1)
  for (let i = 0; i < 14; i++) v = e.tick(0.016, 1)
  assert.ok(v.x > REACH.x * 0.8, `em 240 ms já chegou: ${v.x}`)
  for (const [x, y] of [[9, 9], [-9, 9], [9, -9], [0.2, -0.1]]) {
    e.look({ x, y })
    for (let i = 0; i < 60; i++) {
      v = e.tick(0.016, 1)
      assert.ok(Math.abs(v.x) < REACH.x * 1.12 && v.z < REACH.up * 1.12 && v.z > -REACH.down * 1.12, `${v.x} ${v.z}`)
    }
  }
  assert.ok(e.watching())
  for (let t = 0; t < BORED + 0.2; t += 0.05) e.tick(0.05, 1)
  assert.ok(!e.watching(), 'mouse parado: desiste')
  e.look({ x: 1, y: 0.3 })
  assert.ok(e.watching(), 'mexeu: olha de novo')
})

test('pisca sozinho, sem prender o olho fechado, em qualquer ritmo de tela', () => {
  for (const dt of [1 / 240, 1 / 60, 1 / 12]) {
    const e = life(dice([0.3, 0.9, 0.1, 0.6]))
    let closed = 0
    let blinks = 0
    let was = 1
    for (let t = 0; t < 60; t += dt) {
      const { lid } = e.tick(dt, 1)
      assert.ok(lid >= 0 && lid <= 1.1)
      if (lid < 0.5) closed += dt
      if (lid < 0.5 && was >= 0.5) blinks++
      was = lid
    }
    assert.ok(blinks >= 8 && blinks <= 30, `${blinks} piscadas num minuto a ${Math.round(1 / dt)} por segundo`)
    assert.ok(closed < 6, `${closed} s de olho fechado`)
  }
})

test('internet parada é velocidade zero medida: sem medida ainda, e acabado, não', () => {
  assert.equal(halted({ received: 5, total: 10, speed: 0 }), true)
  assert.equal(halted({ received: 5, total: 10, speed: null }), false)
  assert.equal(halted({ received: 5, total: 10, speed: 3e6 }), false)
  assert.equal(halted({ received: 10, total: 10, speed: 0 }), false)
})
