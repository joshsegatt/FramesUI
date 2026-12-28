// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import { canShoot, CINEMA_FILES, cinemaCaption, cinemaPrompt } from '../src/engine/cinema.mjs'
import { CAMERAS, frameText, SIZES } from '../src/engine/director.mjs'
import { goesLeft } from '../src/engine/sense.mjs'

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

test('auge: o plano vira três tempos seguidos que somam a duração; sem auge, a ficha é a de antes', () => {
  for (const seconds of [2, 3, 4, 5]) {
    const p = film({ seconds, peak: 'the window bursts and glass flies past her.' })
    const j = JSON.parse(cinemaCaption(p, p.shots[0]))
    const spans = j.events.map((/** @type {any} */ e) => e.time_range_sec.split(' to ').map(Number))
    assert.equal(spans.length, 3)
    assert.deepEqual([spans[0][0], spans[2][1]], [0, seconds])
    spans.forEach((/** @type {number[]} */ [a, b], /** @type {number} */ i) => assert.ok(b > a && (!i || spans[i - 1][1] === a), JSON.stringify(spans)))
    assert.match(j.events[1].event_description, /window bursts/)
    assert.ok(!JSON.stringify(j).includes('slowly'))
  }
  assert.equal(JSON.parse(cinemaCaption(film({}), film({}).shots[0])).events.length, 1)
})

test('acompanhar segue para a esquerda só quando a ação vai para lá', () => {
  const left = ['Lara runs to the left through the rain.', 'She sprints toward the left side of the frame, coat flying', 'A red car races from right to left across the bridge', 'He walks left, head down', 'The fox trots, then dashes leftward', 'Two kids run in from the right', 'Lara runs to the left and looks back', 'As the storm grows, she rides screen left', 'He is running left along the wall', 'She runs to the left of the frame']
  const same = ['Lara runs in the rain.', 'Lara slows, glances left and right, heart pounding', 'She walks while looking to the left', 'He runs with a knife in his left hand', 'She walks out and leaves what is left behind', 'Everyone left the room running', 'She runs from left to right', 'She runs to the left, then runs to the right', 'She runs right through the wall', 'Lara runs as a taxi drives to the left', 'He moves the cup to the left hand', 'She turns her head to the left', 'He runs from right behind the door', 'She walks to the left of the car', 'The left wheel spins as he drives']
  assert.deepEqual(left.filter(a => !goesLeft(a)), [])
  assert.deepEqual(same.filter(goesLeft), [])
  const read = (/** @type {any} */ shot) => cinemaCaption(film(shot), film(shot).shots[0])
  for (const peak of [undefined, 'the window bursts behind her.']) {
    const j = JSON.parse(read({ action: left[0], peak }))
    assert.ok(j.events.every((/** @type {any} */ e) => e.camera_motion[0].camera_motion.join() === 'track_left'))
    assert.match(j.events[0].event_description, /camera (?:races|travels) to the left/)
    assert.match(read({ action: same[0], peak }), /"track_right"/)
  }
  // O primeiro quadro diz para que lado a pessoa está virada, em qualquer câmera; quem fala olha para a câmera, e o resto fica como era.
  const drawn = (/** @type {any} */ shot) => frameText(film(shot), film(shot).shots[0], true)
  for (const camera of CAMERAS) assert.match(drawn({ camera, size: 'wide', action: left[0] }), /Lara is seen from the side in left profile: [^.]*left edge/)
  assert.doesNotMatch(drawn({ size: 'wide', action: same[0] }), /left profile/)
  assert.doesNotMatch(drawn({ size: 'wide', action: left[0], line: { who: 'c1', say: 'Vamos!' } }), /left profile/)
  // Só quem anda ganha o nome, e nada disso quando o plano já diz de onde se vê o corpo.
  for (const action of ['A red car races to the left past Lara.', 'Lara stands still watching a red car race to the left past her.', 'Lara walks beside a car racing to the left.']) assert.match(drawn({ size: 'wide', action }), /Whoever or whatever moves is seen from the side/, action)
  assert.match(drawn({ size: 'wide', action: 'Lara slowly walks to the left.' }), /Lara is seen from the side/)
  for (const s of [{ size: 'over_shoulder', action: left[0] }, { size: 'wide', action: 'Lara runs to the left, seen from behind.' }, { size: 'wide', action: 'Lara walks to the left with her back to us.' }]) assert.doesNotMatch(drawn(s), /left profile/)
  const fight = film({ size: 'wide', action: 'Lara dashes to the left.', fx: 'strike' }, { studio: 'anime' })
  assert.doesNotMatch(frameText(fight, fight.shots[0], true), /left profile/)
  // As outras câmeras não mudam com o texto.
  for (const camera of CAMERAS.filter(c => c !== 'tracking')) assert.equal(read({ camera, action: left[0] }).includes('track_left'), false)
})
