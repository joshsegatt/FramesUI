import assert from 'node:assert/strict'
import test from 'node:test'
import { videoFormat, videoText, withOverlay, widen, CAROUSEL_FORMATS, carouselPrompt, carouselSystem, checkPrompt, checkSystem, MAX_LOGO, MAX_SLIDES, MAX_TAGS, MAX_PANORAMA, PANORAMA_FILL, panoramaPrompt, panoramaSize, readBrand, readCarousel, readCheck, slidePrompt, slideText, unsafeScene, withAiMark } from '../src/engine/carousel.mjs'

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
  // Modelo com a foto num cartão: o texto fica fora dela, e o espaço vazio pedido virava uma faixa lisa no meio da foto.
  const card = slideText({ scene: 'x', place: 'top', format: '4:5', fresh: true, open: false })
  assert.doesNotMatch(card, /negative space|calm, plain/)
  assert.match(card, /a full, balanced frame/)
  assert.match(card, /new composition/, 'a série continua pedindo enquadramento novo')
  assert.match(card, /no letters, numbers, logos/)
  // O padrão continua o de antes (quem não manda open).
  assert.equal(slideText({ scene: 'x', place: 'top', format: '4:5' }), slideText({ scene: 'x', place: 'top', format: '4:5', open: true }))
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

test('carrossel: os layouts de texto (lista, passo a passo, número, comparação) chegam com os campos deles', () => {
  const slides = [
    good.slides[0],
    { role: 'list', headline: 'O que levar', items: ['Água', ' Protetor  solar ', '', 'Chapéu', 'Boné', 'Óculos', 'Mapa'] },
    { role: 'steps', headline: 'Como regar', items: ['Cedo', 'Na raiz'], scene: 'a watering can pouring water at the base of a tomato plant, close-up' },
    { role: 'number', headline: 'menos água perdida de manhã', stat: '30%' },
    { role: 'compare', headline: 'Manhã ou noite?', columns: [{ label: 'Manhã', items: ['Evapora menos'] }, { label: 'Noite', items: ['Fungos', 'Lesmas', 'Mofo', 'Mais'] }] },
    good.slides[2],
  ]
  const r = readCarousel(JSON.stringify({ ...good, type: 'bold', slides }), { slides: 6, brief: 'regar de manhã perde 30% menos água' })
  assert.ok(r.plan, JSON.stringify(r.errors))
  assert.equal(r.plan.type, 'bold')
  assert.deepEqual(r.plan.slides[1].items, ['Água', 'Protetor solar', 'Chapéu', 'Boné', 'Óculos'], 'vazio fora, espaço arrumado, no máximo 5')
  assert.equal(r.plan.slides[1].scene, undefined, 'a lista pode ficar sem cena')
  assert.equal(r.plan.slides[3].stat, '30%')
  assert.deepEqual(r.plan.slides[4].columns?.[1].items, ['Fungos', 'Lesmas', 'Mofo'], 'até 3 de cada lado')
  assert.equal(readCarousel(JSON.stringify({ ...good, type: 'gótico' }), { slides: 3 }).plan?.type, 'modern', 'tipografia desconhecida: a moderna')
})

test('carrossel: layout sem os campos dele volta ao modelo', () => {
  const bad = [
    good.slides[0],
    { role: 'list', headline: 'x', items: ['só um'] },
    { role: 'number', headline: 'y' },
    { role: 'compare', headline: 'z', columns: [{ label: 'A', items: ['a'] }] },
  ]
  const errors = readCarousel(JSON.stringify({ ...good, slides: bad }), { slides: 4 }).errors ?? []
  assert.ok(errors.some(e => /Slide 2: a "list" slide needs "items"/.test(e)))
  assert.ok(errors.some(e => /Slide 3: a "number" slide needs "stat"/.test(e)))
  assert.ok(errors.some(e => /Slide 4: a "compare" slide needs "columns"/.test(e)))
})

test('carrossel: até 20 slides; as regras falam dos layouts, da tipografia e, no panorama, da paisagem contínua', () => {
  assert.equal(MAX_SLIDES, 20)
  const many = { ...good, slides: [good.slides[0], ...Array.from({ length: 18 }, (_, i) => ({ ...good.slides[1], headline: `${i + 1}. Dica` })), good.slides[2]] }
  assert.equal(readCarousel(JSON.stringify(many), { slides: 20 }).plan?.slides.length, 20)
  const s = carouselSystem({ lang: 'English', slides: 20, anchors: [] })
  assert.match(s, /"steps"/)
  assert.match(s, /Never invent a statistic/)
  assert.match(s, /"type" is the typeface/)
  assert.doesNotMatch(s, /panorama/)
  const p = carouselSystem({ lang: 'English', slides: 5, anchors: [], panorama: true })
  assert.match(p, /ONE continuous wide panorama/)
  assert.doesNotMatch(p, /may leave out "scene"/, 'no panorama todo slide tem cena')
})

test('carrossel: no panorama o slide de texto sem cena continua a paisagem', () => {
  const r = readCarousel(JSON.stringify(good), { slides: 3, panorama: true })
  assert.equal(r.plan?.slides[2].scene, PANORAMA_FILL)
  assert.equal(readCarousel(JSON.stringify(good), { slides: 3 }).plan?.slides[2].scene, undefined)
})

test('carrossel: a conferência de consistência lê sim e não, e o resto fica de fora', () => {
  assert.deepEqual(readCheck('{"same": false, "why": "photo against a flat illustration"}'), { same: false, why: 'photo against a flat illustration' })
  assert.deepEqual(readCheck('<think>hm</think>```json\n{"same": true}\n```'), { same: true, why: '' })
  assert.equal(readCheck('{"same": "yes"}'), null)
  assert.equal(readCheck('não sei'), null)
  assert.match(checkPrompt('pastel photo'), /pastel photo/)
  assert.match(checkSystem, /different scenes on purpose/)
})

test('kit da marca: só cor #rrggbb, logo só imagem PNG, JPEG ou WebP, e o resto no padrão', () => {
  const k = readBrand({ accent: '#FF802E', background: 'red', text: '#fff', type: 'elegant', logo: 'data:image/png;base64,iVBORw0KGgo=', corner: 'top-left' })
  assert.deepEqual(k, { accent: '#ff802e', background: '#16161a', text: '#ffffff', type: 'elegant', logo: 'data:image/png;base64,iVBORw0KGgo=', corner: 'top-left' })
  assert.equal(readBrand({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' }).logo, undefined, 'SVG não: pode trazer script')
  assert.equal(readBrand({ logo: `data:image/png;base64,${'A'.repeat(MAX_LOGO)}` }).logo, undefined, 'logo grande demais')
  assert.equal(readBrand(null).corner, 'bottom-right')
})

test('carrossel: figura que não está no tema volta ao modelo; "sem texto" na cena sai em vez de barrar', () => {
  const plan = (/** @type {any} */ slide) => JSON.stringify({ ...good, slides: [good.slides[0], slide, good.slides[2]] })
  const invented = readCarousel(plan({ role: 'number', headline: 'das lesões vêm do começo', stat: '80%' }), { slides: 3, brief: 'erros ao começar a correr' })
  assert.ok(invented.errors?.some(e => /Slide 2: the figure "80%" is not in the topic/.test(e)))
  assert.equal(readCarousel(plan({ role: 'number', headline: 'dicas', stat: '5' }), { slides: 3, brief: '5 dicas para regar' }).plan?.slides[1].stat, '5')
  assert.ok(readCarousel(plan({ role: 'number', headline: 'menos água', stat: '1,5 L' }), { slides: 3, brief: 'economize 1.5 litros por dia' }).plan, 'vírgula e ponto valem o mesmo')
  const clean = readCarousel(plan({ ...good.slides[1], scene: 'an old stone mill in a sunlit barn, no text or signs visible' }), { slides: 3 })
  assert.equal(clean.plan?.slides[1].scene, 'an old stone mill in a sunlit barn')
  assert.ok(readCarousel(plan({ role: 'compare', headline: '', columns: [{ label: 'A', items: ['a'] }, { label: 'B', items: ['b'] }] }), { slides: 3 }).plan, 'comparação sem título passa: os rótulos explicam')
  assert.match(carouselPrompt('tema', '4:5', 7), /Slides: exactly 7/)
  const marks = readCarousel(plan({ ...good.slides[1], headline: '4. *Use *drenagem*' }), { slides: 3 })
  assert.equal(marks.plan?.slides[1].headline, '4. Use *drenagem*', 'asterisco a mais: o primeiro sai')
})

test('carrossel: no panorama, cena de perto ou dividida vira o lugar que continua, sem refazer o plano', () => {
  const pano = { ...good, slides: [good.slides[0], { ...good.slides[1], scene: 'Close-up of bare feet walking through soft sand' }, { ...good.slides[2], scene: 'Split view: dunes on the left, the pier on the right' }] }
  const r = readCarousel(JSON.stringify(pano), { slides: 3, panorama: true })
  assert.equal(r.plan?.slides[1].scene, PANORAMA_FILL)
  assert.equal(r.plan?.slides[2].scene, PANORAMA_FILL)
  assert.equal(readCarousel(JSON.stringify(pano), { slides: 3 }).plan?.slides[1].scene, 'Close-up of bare feet walking through soft sand', 'fora do panorama, close-up pode')
  assert.equal(widen('detailed dunes at dawn'), 'detailed dunes at dawn', 'palavra parecida não conta')
})


test('panorama: a paisagem numa faixa só, ampliada e cortada nos slides, na ordem', () => {
  const size = panoramaSize('4:5', 4)
  assert.ok(size.width % 16 === 0 && size.height % 16 === 0)
  assert.ok(Math.abs(size.width * size.height - 2_000_000) < 150_000, 'perto de 2 megapixels')
  assert.ok(Math.abs(size.width / size.height - 3.2) < 0.05, '4 slides de 4:5 lado a lado')
  const g = panoramaPrompt({ scenes: ['dunes at dawn', 'the wide beach', 'the pier'], look: 'film photo', encoder: 'e', seed: 3, format: '4:5', gan: 'RealESRGAN_x4plus.safetensors' })
  assert.match(g.text.inputs.text, /seen from left to right: dunes at dawn; then the wide beach; then the pier\./)
  assert.match(g.text.inputs.text, /not a collage/)
  assert.doesNotMatch(g.text.inputs.text, /part 1/i, 'dividir em partes fazia painéis')
  assert.deepEqual(g.up.inputs.image, ['decode', 0], 'ampliada antes de cortar')
  assert.deepEqual([g.strip.inputs.width, g.strip.inputs.height], [3 * 1024, 1280])
  assert.deepEqual([0, 1, 2].map(i => [g[`cut${i}`].inputs.x, g[`slide${i}`].inputs.images[0]]), [[0, 'cut0'], [1024, 'cut1'], [2048, 'cut2']])
  assert.equal(g.slide0.inputs.filename_prefix, 'Frames_carousel')
  const plain = panoramaPrompt({ scenes: ['a', 'b', 'c'], encoder: 'e', seed: 3, format: '1:1' })
  assert.equal(plain.up, undefined, 'sem o Real-ESRGAN no PC: só lanczos')
  assert.deepEqual(plain.strip.inputs.image, ['decode', 0])
  assert.equal(MAX_PANORAMA, 5)
  assert.match(carouselSystem({ lang: 'English', slides: 4, anchors: [], panorama: true }), /never a close-up/)
})

test('slide em vídeo: o texto por cima de cada quadro, ampliado ao quadro, e sem som', () => {
  const prompt = {
    decode: { class_type: 'VAEDecodeTiled', inputs: {} },
    audio: { class_type: 'LTXVAudioVAEDecode', inputs: {} },
    make: { class_type: 'CreateVideo', inputs: { images: ['decode', 0], audio: ['audio', 0], fps: 25 } },
    save: { class_type: 'SaveVideo', inputs: { video: ['make', 0] } },
  }
  assert.equal(withOverlay(prompt, 'frames_texto_1.png'), true)
  assert.deepEqual(prompt.make.inputs.images, ['textOn', 0])
  assert.equal(prompt.make.inputs.audio, undefined, 'sem som')
  assert.deepEqual(prompt.textOn.inputs.destination, ['decode', 0])
  assert.equal(prompt.textOn.inputs.resize_source, true)
  assert.deepEqual(prompt.textAlpha.inputs.mask, ['textLayer', 1])
  assert.equal(withOverlay({ save: { class_type: 'SaveImage', inputs: {} } }, 'x.png'), false)
  assert.match(videoText('a watering can over a pot.', 'warm photo'), /^a watering can over a pot\. warm photo\. The scene comes alive/)
  assert.equal(videoFormat('3:4'), '4:5')
  assert.equal(videoFormat('1:1'), '1:1')
})

test('carrossel: sem modelo pronto, o pedido de cada slide é o de antes, byte a byte', () => {
  assert.equal(
    slideText({ scene: 'a glass of water on a nightstand.', look: 'soft pastel photo', place: 'top', n: 2, total: 5, format: '4:5', fresh: true }),
    'Scene: a glass of water on a nightstand. Look: soft pastel photo. Use: picture 2 of 5 in one Instagram carousel series, a portrait 4:5 image. Composition: keep the upper third calm, plain and low in detail, as clean negative space. Use a new composition, framing and camera angle for this scene; do not repeat the layout of image 1. Constraints: no letters, numbers, logos, watermarks, signs or captions anywhere in the picture.',
  )
  assert.equal(
    slideText({ scene: 'x', place: 'middle', n: 3, total: 6, format: '1:1', fresh: true, open: false, frame: '', shots: undefined }),
    'Scene: x. Use: picture 3 of 6 in one Instagram carousel series, a square image. Composition: a full, balanced frame with the subject well placed. Use a new composition, framing and camera angle for this scene; do not repeat the layout of image 1. Constraints: no letters, numbers, logos, watermarks, signs or captions anywhere in the picture.',
  )
})

test('carrossel: o modelo pronto diz a composição de toda imagem; o enquadramento gira depois da capa, e o ângulo fixo não muda', () => {
  const shots = ['a tight close-up', 'a low-angle shot', 'a silhouette against the light']
  const frame = 'a single subject, hard side light, deep black shadows over the rest of the frame'
  const cover = slideText({ scene: 'a boxer in a dark gym', place: 'bottom', n: 1, total: 6, format: '4:5', frame, shots })
  assert.match(cover, /Composition: a single subject, hard side light, deep black shadows over the rest of the frame\. Keep the lower third calm/, 'a capa: a composição e o espaço do texto')
  assert.doesNotMatch(cover, /close-up|new composition/, 'a capa não gira nem foge de ninguém')
  const at = (/** @type {number} */ n, scene = 'a boxer wrapping his hands') => slideText({ scene, place: 'top', n, total: 6, format: '4:5', fresh: true, frame, shots })
  assert.match(at(2), /rest of the frame, a tight close-up\. Keep the upper third/)
  assert.match(at(3), /, a low-angle shot\./)
  assert.match(at(5), /, a tight close-up\./, 'a lista recomeça')
  assert.match(at(2), /Use a new composition, framing and camera angle/)
  assert.doesNotMatch(at(2, 'a wide shot of the empty ring'), /tight close-up/, 'a cena que diz o enquadramento fica com o dela')
  // Ângulo fixo (o Papel, de cima): o slide novo muda o assunto e o arranjo, nunca o ângulo.
  const paper = slideText({ scene: 'an open notebook and pencils', place: 'top', n: 3, total: 6, format: '4:5', fresh: true, open: false, frame: 'a top-down flat lay seen from directly above', shots: [] })
  assert.match(paper, /Composition: a top-down flat lay seen from directly above\. Keep the camera angle of image 1, with a new subject and a new arrangement/)
  assert.doesNotMatch(paper, /negative space|camera angle for this scene/)
  // slidePrompt leva a composição ao Klein.
  const g = slidePrompt({ scene: 'a red chair', encoder: 'e', seed: 1, format: '4:5', refs: [{ image: 'capa.png', kind: 'style', width: 1024, height: 1280 }], n: 2, open: false, frame: 'one object centered on a seamless light grey backdrop', shots: [] })
  assert.match(g.text.inputs.text, /Composition: one object centered on a seamless light grey backdrop\. Keep the camera angle of image 1/)
})

test('wordless: com modelo pronto, o trecho da cena que pede letras sai sem voltar ao modelo', async () => {
  const { wordless, readCarousel } = await import('../src/engine/carousel.mjs')
  const { templateOf } = await import('../src/engine/carousel-templates.mjs')
  assert.equal(wordless('a laptop on a desk showing a slide with the title, soft light, top-down view'), 'a laptop on a desk showing a slide, soft light, top-down view')
  assert.equal(wordless('a yellow phone on a blue backdrop, a sign that says SALE, hard light'), 'a yellow phone on a blue backdrop, hard light')
  // Quase nada sobraria: a cena volta como veio, e a conferência devolve ao modelo.
  assert.equal(wordless('a minimalist poster with bold text'), 'a minimalist poster with bold text')
  assert.equal(wordless('close-up of hands typing on a keyboard'), 'close-up of hands typing on a keyboard')
  const answer = JSON.stringify({ title: 'T', caption: 'C', hashtags: ['#a'], look: 'x', type: 'modern', slides: [
    { role: 'cover', headline: 'Bom design é *menos* design', scene: 'a red chair on a seamless grey backdrop, with a caption below, even light' },
    { role: 'point', headline: 'Tire um *elemento*', scene: 'a white desk with one red pencil, centered, even soft light' },
    { role: 'cta', headline: '*Compartilhe* com a equipe' },
  ] })
  const withT = readCarousel(answer, { slides: 3, brief: 'design', template: templateOf('swiss') })
  assert.ok(withT.plan, JSON.stringify(withT.errors))
  assert.doesNotMatch(withT.plan.slides[0].scene, /caption/)
  // Sem modelo pronto, a conferência de antes: a cena com legenda volta ao modelo.
  assert.match(readCarousel(answer, { slides: 3, brief: 'design' }).errors?.join(' ') ?? '', /must not ask for words/)
})

test('modelo pronto: na última resposta, regra de estilo não impede o carrossel; erro de verdade impede', async () => {
  const { readCarousel } = await import('../src/engine/carousel.mjs')
  const { templateOf } = await import('../src/engine/carousel-templates.mjs')
  const plan = headline => JSON.stringify({ title: 'T', caption: 'C', hashtags: ['#a'], type: 'modern', slides: [
    { role: 'cover', headline, scene: 'a glossy object on a plain backdrop, soft light' },
    { role: 'point', headline: 'Uma *ideia*', scene: 'a single red pencil on a white desk, soft light' },
    { role: 'cta', headline: '*Salve*' },
  ] })
  const template = templateOf('agency')
  const long = plan('Um *título* muito mais comprido do que este modelo aceita na capa dele')
  assert.ok(readCarousel(long, { slides: 3, template }).errors, 'antes da última, volta ao modelo')
  assert.ok(readCarousel(long, { slides: 3, template, lenient: true }).plan)
  assert.ok(readCarousel(plan(''), { slides: 3, template, lenient: true }).errors, 'sem título, não passa')
})
