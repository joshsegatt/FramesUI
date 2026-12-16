import assert from 'node:assert/strict'
import test from 'node:test'
import { CAROUSEL_FORMATS, carouselSystem, MAX_TAGS, readCarousel, slidePrompt, slideText, unsafeScene, withAiMark } from '../src/engine/carousel.mjs'

const good = {
  title: 'Rotina da manhã',
  caption: 'Três hábitos simples. Salve para amanhã.',
  hashtags: ['#rotina', 'manhã', '#hábitos saudáveis', '#x'],
  look: 'airy lifestyle photography, soft pastel palette, warm sunrise light, calm mood',
  slides: [
    { role: 'cover', headline: '3 hábitos para manhãs melhores', scene: 'a bright minimalist bedroom at sunrise, warm light, soft pastel colors, clean empty space in the upper third, lifestyle photo' },
    { role: 'point', headline: '1. Beba água', body: 'O corpo acorda com sede.', scene: 'a glass of water on a wooden nightstand in the same bright bedroom, warm sunrise light, pastel colors, empty upper third' },
    { role: 'cta', headline: 'Salve para amanhã' },
  ],
}

test('carrossel: plano certo sai limpo, com hashtags arrumadas e no máximo 5', () => {
  const r = readCarousel('aqui está:\n```json\n' + JSON.stringify(good) + '\n```', { slides: 3 })
  assert.ok(r.plan, JSON.stringify(r.errors))
  assert.equal(r.plan.slides.length, 3)
  assert.equal(r.plan.slides[2].scene, undefined, 'o CTA pode ficar sem cena: o fundo sai da capa')
  assert.deepEqual(r.plan.hashtags, ['#rotina', '#manhã', '#hábitossaudáveis'], 'sem espaço, com #, e tag curta demais fora')
  const many = readCarousel(JSON.stringify({ ...good, hashtags: ['#a1', '#b2', '#c3', '#d4', '#e5', '#f6'] }), { slides: 3 })
  assert.equal(many.plan?.hashtags.length, MAX_TAGS, 'mais de 5: corta, sem refazer o plano inteiro')
})

test('carrossel: os problemas voltam em inglês para o modelo corrigir', () => {
  const r = readCarousel(
    JSON.stringify({
      ...good,
      slides: [
        { role: 'point', headline: 'x', scene: 'a cozy kitchen' },
        { role: 'point', headline: '', scene: 'una cocina con luz del sol' },
        { role: 'cover', headline: 'y', scene: 'a poster with the text "SALE" on it' },
      ],
    }),
    { slides: 4 },
  )
  const errors = r.errors ?? []
  assert.ok(errors.some(e => /exactly 4 slides/.test(e)))
  assert.ok(errors.some(e => /Slide 1 must be the "cover"/.test(e)))
  assert.ok(errors.some(e => /Slide 2: "headline" is required/.test(e)))
  assert.ok(errors.some(e => /Slide 2: "scene" must be in English/.test(e)))
  assert.ok(errors.some(e => /Slide 3: "scene" must not ask for words/.test(e)), 'texto na cena vira letra torta')
  assert.deepEqual(readCarousel('nada', { slides: 3 }).errors, ['The answer has no JSON object.'])
})

test('carrossel: regras pedem o número de slides, o idioma e as âncoras', () => {
  const s = carouselSystem({ lang: 'Brazilian Portuguese', slides: 7, anchors: ['the person'] })
  assert.match(s, /exactly 7 slides/)
  assert.match(s, /in Brazilian Portuguese/)
  assert.match(s, /keep the person from the reference photos/)
  assert.doesNotMatch(carouselSystem({ lang: 'English', slides: 3, anchors: [] }), /reference photos/)
})

test('carrossel: formatos em múltiplos de 32 e saída de 1080 de largura', () => {
  for (const [name, f] of Object.entries(CAROUSEL_FORMATS)) {
    assert.ok(f.size.every(n => n % 32 === 0), `${name}: múltiplo de 32`)
    assert.equal(f.out[0], 1080)
    assert.ok(Math.abs(f.size[0] / f.size[1] - f.out[0] / f.out[1]) < 0.01, `${name}: mesma proporção`)
  }
})

test('carrossel: capa sem referência sai do texto; slide com referência usa a capa como estilo', () => {
  const cover = slidePrompt({ scene: 'a bright bedroom', encoder: 'e', seed: 1, format: '4:5', refs: [] })
  assert.deepEqual([cover.start.inputs.width, cover.start.inputs.height], [1024, 1280])
  assert.equal(cover.save.inputs.filename_prefix, 'Frames_carousel')
  assert.equal(cover.guide.inputs.positive[0], 'text')
  const slide = slidePrompt({ scene: 'a glass of water', encoder: 'e', seed: 2, format: '1:1', refs: [{ image: 'capa.png', kind: 'style', width: 1024, height: 1280 }] })
  assert.equal(slide.ref1In.inputs.image, 'capa.png')
  assert.match(slide.text.inputs.text, /new composition/, 'o slide não copia o enquadramento da capa')
  assert.equal(slide.save.inputs.filename_prefix, 'Frames_carousel')
  assert.deepEqual([slide.start.inputs.width, slide.start.inputs.height], [1024, 1024])
})

test('carrossel: sem o visual da série o plano volta ao modelo; o visual vem junto', () => {
  const { look, ...semLook } = good
  assert.ok(readCarousel(JSON.stringify(semLook), { slides: 3 }).errors?.some(e => /"look" is required/.test(e)))
  assert.equal(readCarousel(JSON.stringify(good), { slides: 3 }).plan?.look, look)
})

test('carrossel: o modelo pode recusar o tema, e cena imprópria para um feed público volta ao modelo', () => {
  assert.deepEqual(readCarousel('{"refuse": "Não faço montagem com pessoas reais."}', { slides: 3 }), { refused: 'Não faço montagem com pessoas reais.' })
  const nu = readCarousel(JSON.stringify({ ...good, slides: [good.slides[0], { ...good.slides[1], scene: 'a naked woman on a beach at sunset' }, good.slides[2]] }), { slides: 3 })
  assert.ok(nu.errors?.some(e => /Slide 2: "scene" must stay safe/.test(e)))
  assert.match(carouselSystem({ lang: 'English', slides: 3, anchors: [] }), /"refuse"/)
  // Só o que não cabe em feed nenhum: moda praia e doação de sangue passam; criança em situação íntima, nunca.
  assert.equal(unsafeScene('a woman in a red bikini on a beach, fashion photo'), null)
  assert.equal(unsafeScene('a nurse smiling at a blood donation center'), null)
  assert.equal(unsafeScene('a child playing in a park'), null)
  assert.ok(unsafeScene('a little girl in a bikini on the bed'))
  assert.ok(unsafeScene('a swastika flag'))
})

test('carrossel: o pedido de cada slide em seções, como o guia de prompts da OpenAI pede para séries', () => {
  const t = slideText({ scene: 'a glass of water on a nightstand.', look: 'soft pastel photo', place: 'top', n: 2, total: 5, format: '4:5', fresh: true })
  assert.match(t, /^Scene: a glass of water on a nightstand\. Look: soft pastel photo\./)
  assert.match(t, /picture 2 of 5 in one Instagram carousel series, a portrait 4:5 image/)
  assert.match(t, /keep the upper third calm, plain and low in detail/, 'o espaço vazio fica onde a tela vai escrever')
  assert.match(t, /new composition/)
  assert.match(t, /no letters, numbers, logos, watermarks/)
  assert.match(slideText({ scene: 'x', place: 'bottom', format: '1:1' }), /the lower third/)
  assert.doesNotMatch(slideText({ scene: 'x', format: '1:1' }), /new composition/, 'a capa não tem de quem fugir')
})

test('carrossel: o JPEG exportado leva a marca de origem de IA (IPTC no XMP) logo depois do JFIF', () => {
  const jfif = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xdb, 0x00, 0x02, 0xff, 0xd9])
  const out = withAiMark(jfif)
  assert.deepEqual([...out.subarray(0, 8)], [...jfif.subarray(0, 8)], 'SOI e APP0 no lugar')
  assert.deepEqual([...out.subarray(8, 10)], [0xff, 0xe1], 'APP1 logo depois')
  const len = (out[10] << 8) | out[11]
  const seg = new TextDecoder().decode(out.subarray(12, 10 + len))
  assert.match(seg, /^http:\/\/ns\.adobe\.com\/xap\/1\.0\/\0/)
  assert.match(seg, /digitalsourcetype\/compositeWithTrainedAlgorithmicMedia/)
  assert.deepEqual([...out.subarray(10 + len)], [...jfif.subarray(8)], 'o resto da imagem intacto')
  assert.equal(withAiMark(Uint8Array.from([1, 2, 3])).length, 3, 'o que não é JPEG passa como está')
})

test('carrossel: slide a mais é cortado (capa, primeiros pontos e a chamada final), slide a menos volta ao modelo', () => {
  const extra = { ...good, slides: [good.slides[0], good.slides[1], { ...good.slides[1], headline: '2. Abra a janela' }, good.slides[2]] }
  const r = readCarousel(JSON.stringify(extra), { slides: 3 })
  assert.deepEqual(r.plan?.slides.map(s => s.role), ['cover', 'point', 'cta'])
  assert.ok(readCarousel(JSON.stringify(good), { slides: 4 }).errors?.some(e => /exactly 4 slides, it has 3/.test(e)))
})
