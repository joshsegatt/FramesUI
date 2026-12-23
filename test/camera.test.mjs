// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { beforeText, blowTexts, CAMERA_FILES, CAMERA_FPS, cameraFits, cameraPrompt, canFilm, CONTACT, isBlow } from '../src/engine/camera.mjs'
import { cutFilm, editSeconds } from '../src/engine/montage.mjs'

const member = (/** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ look) => ({ id, name, look })
const plan = (/** @type {any[]} */ ...shots) =>
  /** @type {any} */ ({ studio: 'anime', look: 'anime', places: [], cast: [member('c1', 'Rina', 'a boxer in black shorts.'), member('c2', 'Goro', 'an iron giant')], shots: shots.map(s => ({ seconds: 2, size: 'wide', camera: 'tracking', place: 'p1', cast: ['c1', 'c2'], action: 'Goro swings his fist down at Rina', after: 'cut', ...s })) })
/** Todo fio liga a um nó que existe. @param {Record<string, { inputs: Record<string, unknown> }>} g */
const wired = g => {
  for (const [id, n] of Object.entries(g)) for (const [k, v] of Object.entries(n.inputs)) if (Array.isArray(v)) assert.ok(typeof v[0] === 'string' && v[0] in g, `${id}.${k} -> ${v[0]}`)
}

test('o golpe é filmado em duas metades: do instante antes ao contato, e do contato em diante', () => {
  const p = plan({ fx: 'strike' })
  const b = cameraPrompt({ frame: 'hit.png [output]', before: 'pre.png [output]', texts: blowTexts(p, p.shots[0]), format: '16:9', seconds: 2, seed: 7 })
  const g = /** @type {any} */ (b.prompt)
  wired(g)
  assert.equal(g.one_start.class_type, 'WanFirstLastFrameToVideo')
  assert.deepEqual([g.before.inputs.image, g.frame.inputs.image], ['pre.png [output]', 'hit.png [output]'])
  assert.deepEqual([g.one_start.inputs.start_image[0], g.one_start.inputs.end_image[0]], ['before_fit', 'frame_fit'])
  assert.equal(g.two_start.class_type, 'WanImageToVideo')
  assert.equal(g.two_start.inputs.start_image[0], 'frame_fit')
  // O quadro repetido na emenda sai, e o contato é o último da primeira metade.
  assert.equal(g.rest.inputs.batch_index, 1)
  assert.equal(b.contact, g.one_start.inputs.length - 1)
  assert.equal(b.seconds, Math.round(((g.one_start.inputs.length + g.rest.inputs.length) / CAMERA_FPS) * 100) / 100)
  assert.deepEqual([b.width, b.height], [1664, 960])
})

test('plano comum: uma metade só, sem contato, com 4k+1 quadros em qualquer duração', () => {
  for (const seconds of [1, 2, 3, 4, 5, 9]) {
    const b = cameraPrompt({ frame: 'a.png', texts: ['x'], format: '9:16', seconds, seed: 1 })
    const g = /** @type {any} */ (b.prompt)
    wired(g)
    assert.ok(!('two_start' in g) && !('before' in g) && !('contact' in b))
    assert.equal(g.one_start.inputs.length % 4, 1)
    assert.ok(g.one_start.inputs.length <= 81)
    assert.deepEqual([b.width, b.height], [960, 1664])
  }
})

test('só é golpe o plano de contato que não continua de outro', () => {
  const p = plan({ fx: 'charge' }, { fx: 'strike', after: 'continue' }, { fx: 'clash' }, { fx: 'aftermath' }, {})
  assert.deepEqual(p.shots.map((/** @type {any} */ _, /** @type {number} */ i) => isBlow(p, i)), [false, true, false, false, false])
  assert.equal(isBlow(p, 9), false)
})

test('os textos dizem quem bate (o primeiro da ação) e quem recebe, também com um só ou ninguém', () => {
  const p = plan({ fx: 'strike' }, { fx: 'clash' }, { fx: 'strike', cast: ['c1'], action: 'Rina breaks the door' }, { fx: 'strike', cast: [], action: 'A fist breaks the wall' })
  assert.match(beforeText(p, p.shots[0]), /^The same picture.*Goro \(an iron giant\) has not hit yet.*Rina \(a boxer in black shorts\) stands away/)
  assert.match(blowTexts(p, p.shots[0])[1], /Rina .*thrown backward.*Goro follows through/)
  assert.match(beforeText(p, p.shots[1]), /They have not touched yet/)
  assert.ok(!beforeText(p, p.shots[1]).includes('iron giant'), 'no choque ninguém é descrito de novo')
  for (const s of p.shots) for (const t of [beforeText(p, s), ...blowTexts(p, s)]) assert.ok(!/undefined|\(\)|\.\.|  /.test(t), t)
})

test('cabe só onde foi medida, e precisa dos nós do motor', () => {
  assert.deepEqual([cameraFits(16, 32), cameraFits(12, 64), cameraFits(16, 16), cameraFits(0, 0)], [true, false, false, false])
  assert.equal(canFilm({ WanImageToVideo: 1 }), false)
  for (const f of CAMERA_FILES) assert.ok(f.url.startsWith('https://huggingface.co/Comfy-Org/') && f.url.endsWith(`/${f.name}`) && f.size > 1e8, f.url)
})

const facts = (/** @type {number} */ frames, /** @type {number | undefined} */ contact) => ({ fps: 16, frames, width: 1664, height: 960, motion: Array.from({ length: frames }, (_, i) => (i === 45 ? 0.2 : 0.004)), focus: /** @type {[number, number][]} */ (Array.from({ length: frames }, () => [0.5, 0.4])), sound: null, ...(contact === undefined ? {} : { contact }) })
test('a montagem para no contato conhecido, e não no borrão de maior movimento', () => {
  const p = plan({ fx: 'charge' }, { fx: 'strike' }, { fx: 'aftermath' })
  const edit = cutFilm(p, [facts(33, undefined), facts(65, CONTACT), facts(33, undefined)])
  assert.equal(edit.fps, 24)
  const mine = edit.steps.filter(s => s.src === 1)
  const still = mine.filter(s => s.from === s.to)
  assert.ok(still.length && still.every(s => Math.abs(s.from - CONTACT / 16) < 0.002), JSON.stringify(still))
  assert.ok(mine.every(s => !s.hold), 'nenhum desenho segurado no golpe')
  // A corrida e a queda andam no tempo delas.
  for (const s of mine.filter(x => x.to > x.from)) assert.ok(Math.abs(s.n / edit.fps - (s.to - s.from)) < 0.05, JSON.stringify(s))
  assert.ok(editSeconds(edit) > 3)
  const calm = cutFilm(p, [facts(33, undefined), facts(65, CONTACT), facts(33, undefined)], { calm: true })
  assert.ok(calm.steps.every(s => !s.flash))
  // Sem o contato (o Wan 5B), segue achando pelo movimento.
  assert.ok(cutFilm(p, [facts(33, undefined), facts(65, undefined), facts(33, undefined)]).steps.some(s => s.src === 1 && s.from === s.to && Math.abs(s.from - 45 / 16) < 0.2))
})
