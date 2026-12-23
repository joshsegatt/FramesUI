// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { canShoot, CINEMA_FILES, cinemaCaption, cinemaPrompt } from '../src/engine/cinema.mjs'
import { CAMERAS, SIZES } from '../src/engine/director.mjs'

const film = (/** @type {any} */ shot, /** @type {any} */ more = {}) => /** @type {any} */ ({
  look: 'gritty 16mm film.', cast: [{ id: 'c1', name: 'Lara', look: 'a "tough" girl.', traits: { face: 'oval face', hair: 'dark ponytail', outfit: 'gray hoodie' } }],
  places: [{ id: 'p1', name: 'Street', look: 'a wet street at night.' }], shots: [{ seconds: 4, size: 'wide', camera: 'tracking', place: 'p1', cast: ['c1'], action: 'Lara runs in the rain.', after: 'cut', ...shot }], ...more,
})
// As palavras de câmera que o modelo conhece, do fluxo pronto dele.
const TAGS = ['static', 'pan_left', 'pan_right', 'tilt_up', 'tilt_down', 'track_left', 'track_right', 'dolly_forward', 'dolly_backward', 'dolly_up', 'dolly_down', 'zoom_in', 'zoom_out', 'roll_clockwise', 'roll_counterclockwise', 'unstable']

test('a ficha é JSON com as sete chaves na ordem, em toda câmera e enquadramento, com gente, sem gente e com produto', () => {
  for (const camera of CAMERAS)
    for (const size of SIZES)
      for (const [shot, more] of /** @type {[any, any][]} */ ([[{}, {}], [{ cast: [] }, {}], [{ product: true }, { product: 'a red bottle.' }], [{ cast: ['nobody'], place: 'none' }, { set: { light: 'beams' } }]])) {
        const p = film({ camera, size, ...shot }, more)
        const raw = cinemaCaption(p, p.shots[0])
        assert.ok(!/undefined|null\.|\.\./.test(raw), raw)
        const j = JSON.parse(raw)
        assert.deepEqual(Object.keys(j), ['video_style', 'lighting', 'perspective_view', 'subjects_lifecycle', 'init_frame_visual_description', 'events', 'quality'])
        assert.equal(j.events[0].time_range_sec, '0 to 4')
        assert.ok(j.perspective_view.length > 10)
        const tags = j.events[0].camera_motion[0].camera_motion
        assert.ok(tags.length && tags.every((/** @type {string} */ t) => TAGS.includes(t)), `${camera}: ${tags}`)
        for (const s of j.subjects_lifecycle) assert.ok(s.subject_id && s.display_name && s.subject_attribute, raw)
      }
})

test('plano fechado não descreve a roupa; o aberto descreve', () => {
  assert.ok(!cinemaCaption(film({ size: 'close' }), film({ size: 'close' }).shots[0]).includes('hoodie'))
  assert.ok(cinemaCaption(film({}), film({}).shots[0]).includes('hoodie'))
})

test('o pedido: 24 quadros por segundo, 4k+1, do tamanho do quadro, com todo fio ligado', () => {
  for (const seconds of [2, 3, 4, 5]) {
    const b = cinemaPrompt({ frame: 'a.png [output]', caption: '{}', format: '16:9', seconds, seed: 3 })
    const g = /** @type {Record<string, any>} */ (b.prompt)
    assert.equal(g.start.inputs.length, seconds * 24 + 1)
    assert.deepEqual([b.width, b.height], [1280, 704])
    for (const n of Object.values(g)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in g)
  }
})

test('motor sem o leitor do FastPAN2 não oferece a câmera', () => {
  const nodes = { Wan22ImageToVideoLatent: {}, BlockSparseAttention: {} }
  assert.equal(canShoot(nodes), false)
  assert.equal(canShoot({ ...nodes, CLIPLoader: { input: { required: { type: [['wan']] } } } }), false)
  assert.equal(canShoot({ ...nodes, CLIPLoader: { input: { required: { type: [['wan', 'pan2']] } } } }), true)
  assert.ok(CINEMA_FILES.every(f => f.url.endsWith(`/${f.name}`)))
})
