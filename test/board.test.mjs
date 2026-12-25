import assert from 'node:assert/strict'
import test from 'node:test'
import { layout } from '../src/renderer/boardlayout.mjs'

/** @param {number} cast @param {number} places @param {number} shots */
const plan = (cast, places, shots) => ({ cast: Array.from({ length: cast }, (_, i) => ({ id: `c${i + 1}` })), places: Array.from({ length: places }, (_, i) => ({ id: `p${i + 1}` })), shots: Array(shots).fill({}), title: shots % 2 ? 'Luz' : 'O Último Trem da Noite' })
test('o quadro: nenhuma peça em cima de outra nem para fora, com qualquer elenco e número de planos, nos dois formatos', () => {
  for (const format of /** @type {const} */ (['9:16', '16:9']))
    for (const narrow of [false, true])
      for (let cast = 0; cast <= 3; cast++)
        for (let places = 1; places <= 4; places++)
          for (let shots = 2; shots <= 8; shots++) {
            const l = layout(plan(cast, places, shots), format, narrow)
            const at = `${format} ${narrow} ${cast}/${places}/${shots}`
            const all = [l.title, ...Object.values(l.members), ...l.shots, l.film]
            assert.equal(all.length, 2 + cast + places + shots, at)
            for (const [i, a] of all.entries()) {
              assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= l.all.w + 1 && a.y + a.h <= l.all.h + 1, `${at}: a peça ${i} saiu do quadro`)
              for (const b of all.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${at}: uma peça sobre a outra`)
            }
            for (const m of Object.values(l.members)) assert.ok(m.h >= 60, `${at}: folha de ${m.h} px`)
            assert.ok(l.shots.every((s, i) => !i || s.y > l.shots[i - 1].y || s.x > l.shots[i - 1].x), `${at}: planos fora de ordem`)
            assert.deepEqual(l, layout(plan(cast, places, shots), format, narrow))
          }
})
