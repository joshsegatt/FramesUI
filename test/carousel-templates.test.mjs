import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CAROUSEL_TEMPLATES, contrastOf, fitTemplate, layoutsOf, onAccent, templateOf, withTemplate, wordsIn } from '../src/engine/carousel-templates.mjs'
import { carouselPrompt, readCarousel, TEXT_ROLES, unsafeScene } from '../src/engine/carousel.mjs'

const render = readFileSync(new URL('../src/renderer/carousel/render.ts', import.meta.url), 'utf8')
// As fontes que o desenho conhece (TYPE em render.ts): um modelo com fonte que ele não tem cairia na moderna sem avisar.
const fonts = [...render.slice(render.indexOf('const TYPE:'), render.indexOf('/** A fonte do canvas')).matchAll(/^ {2}(\w+): \{ head:/gm)].map(m => m[1])
const ROLES = ['cover', 'point', 'list', 'steps', 'number', 'compare', 'quote', 'cta']

test('modelos: nove, ids únicos, fonte que o desenho conhece', () => {
  assert.equal(CAROUSEL_TEMPLATES.length, 9)
  assert.equal(new Set(CAROUSEL_TEMPLATES.map(t => t.id)).size, 9)
  assert.ok(fonts.length >= 8, `fontes lidas de render.ts: ${fonts}`)
  for (const t of CAROUSEL_TEMPLATES) {
    assert.ok(fonts.includes(t.font), `${t.id}: fonte ${t.font}`)
    assert.ok(t.layouts.length > 0 && t.layouts.every(r => ROLES.includes(r)), `${t.id}: layouts`)
    assert.ok(t.name && t.about && t.about.length < 90, `${t.id}: nome e descrição curtos`)
  }
  assert.equal(templateOf('poster')?.id, 'poster')
  assert.equal(templateOf('nada'), null)
  assert.equal(templateOf(undefined), null)
})

test('modelos: o texto lê no fundo, o destaque aparece, a chamada final lê no destaque', () => {
  for (const t of CAROUSEL_TEMPLATES) for (const [k, p] of [['base', t.style.palette], ...(t.style.alt ? [['alt', t.style.alt]] : [])]) {
    const id = `${t.id} ${k}`
    for (const c of [p.background, p.text, p.accent, p.mark].filter(Boolean)) assert.match(String(c), /^#[0-9A-F]{6}$/i, `${id}: cor ${c}`)
    assert.ok(contrastOf(p.text, p.background) >= 7, `${id}: texto no fundo ${contrastOf(p.text, p.background).toFixed(2)}`)
    // O destaque é título grande (3:1 basta para texto grande, WCAG).
    assert.ok(contrastOf(p.accent, p.background) >= 3, `${id}: destaque no fundo ${contrastOf(p.accent, p.background).toFixed(2)}`)
    assert.ok(contrastOf(onAccent(p), p.accent) >= 4.5, `${id}: chamada final ${contrastOf(onAccent(p), p.accent).toFixed(2)}`)
    if (p.mark) assert.ok(contrastOf(p.text, p.mark) >= 7, `${id}: texto no marca-texto`)
  }
})

test('modelos: o visual vai em inglês, seguro, sem pedir letras na imagem', () => {
  for (const t of CAROUSEL_TEMPLATES) {
    const words = t.look.split(/\s+/).length
    assert.ok(words >= 10 && words <= 40, `${t.id}: ${words} palavras`)
    assert.ok(!unsafeScene(t.look), t.id)
    assert.doesNotMatch(t.look, /\b(text|letters?|words?|logo|typography|font)\b/i, t.id)
    assert.match(t.look, /^[\x20-\x7E]+$/, `${t.id}: só ASCII (inglês)`)
  }
})

test('modelos: prévias com capa e três slides; texto de exemplo sem número inventado', () => {
  for (const t of CAROUSEL_TEMPLATES) {
    assert.equal(t.demo.length, 3, t.id)
    assert.equal(t.demo[0].role, 'cover', t.id)
    assert.ok(t.demo[0].scene, `${t.id}: a capa tem imagem`)
    for (const s of t.demo) {
      assert.ok(ROLES.includes(s.role), `${t.id}: ${s.role}`)
      // Todo número na tela vem do motor ou do disco: o exemplo não traz estatística de enfeite.
      for (const text of [s.headline, s.body, s.stat, ...(s.items ?? [])].filter(Boolean)) assert.doesNotMatch(String(text), /\d/, `${t.id}: "${text}"`)
      if (TEXT_ROLES.includes(/** @type {any} */ (s.role)) && s.role !== 'quote' && s.role !== 'cta') assert.ok(s.items?.length || s.stat, `${t.id}: ${s.role} sem itens`)
    }
    // Panorama: toda imagem do exemplo é a paisagem continuando.
    if (t.panorama) assert.ok(t.demo.every(s => s.scene), `${t.id}: panorama com cena em todo slide`)
  }
})

test('withTemplate: o visual fixo e os layouts vão no pedido; sem modelo, o pedido de antes', () => {
  const base = carouselPrompt('dicas de rega', '4:5', 6)
  assert.equal(withTemplate(base, null), base)
  const t = /** @type {any} */ (templateOf('swiss'))
  const p = withTemplate(base, t)
  assert.ok(p.startsWith(base.replace(/\nAnswer with the JSON object only\.$/, '')))
  assert.ok(p.includes(`Visual style (fixed, write scenes that suit it): ${t.look}.`))
  assert.ok(p.includes('Prefer these layouts where they fit: point, steps, list.'))
  assert.ok(p.endsWith('\nAnswer with the JSON object only.'))
  assert.equal(p.match(/Answer with the JSON object only/g)?.length, 1)
})

// As regras de cada modelo (rules): o plano segue o modelo, não só o visual.
const T = (/** @type {string} */ id) => /** @type {any} */ (templateOf(id))
const plan = (/** @type {any[]} */ slides, /** @type {any} */ t) => JSON.stringify({ title: 't', caption: 'c', hashtags: ['#tema'], look: t.look, type: 'modern', slides })
/** Uma palavra (em inglês) bate na lista: hífen e espaço valem o mesmo, e o plural. */
const hits = (/** @type {string} */ text, /** @type {string[]} */ list) => list.filter(w => new RegExp(`\\b${w.replace(/[- ]/g, '[- ]?')}(?:e?s)?\\b`, 'i').test(text))

test('regras: todo modelo tem as regras, em inglês, e o visual, a composição e as prévias não batem no que o próprio modelo proíbe', () => {
  for (const t of CAROUSEL_TEMPLATES) {
    const r = t.rules
    assert.ok(r, `${t.id}: sem regras`)
    assert.ok(r.words[0] >= 1 && r.words[0] <= r.words[1] && r.words[1] <= 8, `${t.id}: título de ${r.words}`)
    assert.ok(r.quote >= r.words[1] && r.quote <= 14 && r.items <= 8 && r.body <= 25, `${t.id}: limites`)
    if (r.need) assert.ok(layoutsOf(t).includes(r.need), `${t.id}: o layout obrigatório ${r.need} é dele`)
    assert.ok(t.panorama ? r.cta === '' && r.frame === '' : r.cta && r.frame, `${t.id}: chamada final e composição`)
    for (const text of [r.voice, r.hook, r.scene, r.frame, ...r.shots, ...r.avoid, ...r.drop]) {
      assert.match(text, /^[\x20-\x7E]*$/, `${t.id}: só ASCII (inglês): ${text}`)
      assert.ok(!unsafeScene(text), `${t.id}: ${text}`)
    }
    // A composição e os enquadramentos vão ao Klein: nada de letras.
    for (const text of [r.frame, ...r.shots]) assert.doesNotMatch(text, /\b(text|letters?|words?|logo|typography|font|sign)\b/i, `${t.id}: ${text}`)
    // O modelo não pode proibir o que ele mesmo pede: o visual, a composição, os enquadramentos e as cenas das prévias passam.
    for (const text of [t.look, r.frame, ...r.shots, ...t.demo.map(d => d.scene ?? '')]) {
      assert.deepEqual(hits(text, r.avoid), [], `${t.id}: "${text}" bate em avoid`)
      assert.deepEqual(hits(text, r.drop), [], `${t.id}: "${text}" bate em drop`)
    }
  }
})

test('regras: as prévias de cada modelo passam nas regras dele, sem mudar nada', () => {
  for (const t of CAROUSEL_TEMPLATES) {
    const slides = t.demo.map(d => ({ ...d }))
    const r = readCarousel(plan(slides, t), { slides: slides.length, panorama: !!t.panorama, template: t })
    assert.ok(r.plan, `${t.id}: ${JSON.stringify(r.errors)}`)
    assert.deepEqual(r.plan.slides.map(s => [s.role, s.headline]), t.demo.map(d => [d.role, d.headline]), `${t.id}: nada acertado nas prévias`)
  }
})

test('withTemplate: as regras vão no pedido, curtas, no imperativo e sem texto pronto para copiar', () => {
  const base = carouselPrompt('dicas de treino', '4:5', 6)
  const poster = withTemplate(base, T('poster'))
  assert.match(poster, /Template "Bold poster": follow every rule below exactly\./)
  assert.match(poster, /Cover headline: an order that starts with a verb, 3 to 6 words\./)
  assert.match(poster, /Every headline: at most 6 words; a "quote" at most 10 words\. Exactly one key word/)
  assert.doesNotMatch(poster, /no exclamation marks/, 'o pôster pode gritar')
  assert.match(poster, /No "body" on any slide/)
  assert.match(poster, /Layouts: only "cover", "point", "quote", "compare", "cta"\. The last slide is a "cta" that asks people to follow\./)
  assert.match(poster, /Never in a scene: crowd, group of, /)
  assert.match(poster, /Never write a percentage or a multiplier/)
  assert.ok(poster.endsWith(`Visual style (fixed, write scenes that suit it): ${T('poster').look}.\nPrefer these layouts where they fit: point, quote, compare.\nAnswer with the JSON object only.`))
  // O layout obrigatório só a partir de 5 slides.
  assert.match(withTemplate(carouselPrompt('estudar', '4:5', 7), T('paper')), /At least one "steps" slide\./)
  assert.doesNotMatch(withTemplate(carouselPrompt('estudar', '4:5', 3), T('paper')), /At least one/)
  assert.match(withTemplate(base, T('news')), /a "quote" at most 14 words, between quotation marks/)
  assert.match(withTemplate(base, T('swiss')), /"body": at most 16 words, or leave it out\..*\n- Each item: at most 5 words\./s)
  for (const t of CAROUSEL_TEMPLATES) {
    const p = withTemplate(base, t)
    // O 4B copia exemplo: nenhuma frase das prévias vai no pedido.
    for (const d of t.demo) assert.ok(!p.includes(d.headline.replace(/\*/g, '')) && !p.includes(d.headline), `${t.id}: "${d.headline}" no pedido`)
    assert.ok(p.length - base.length < 1500, `${t.id}: ${p.length - base.length} caracteres a mais`)
    assert.equal(p.match(/Answer with the JSON object only/g)?.length, 1)
  }
  // Sem regras (o eval --before), o pedido de antes delas, byte a byte.
  const { rules, ...old } = T('swiss')
  assert.equal(withTemplate(base, /** @type {any} */ (old)), `${base.replace(/\nAnswer with the JSON object only\.$/, '')}\nVisual style (fixed, write scenes that suit it): ${old.look}.\nPrefer these layouts where they fit: point, steps, list.\nAnswer with the JSON object only.`)
})

test('fitTemplate: acerta sem o modelo o que não muda o sentido', () => {
  const luxe = [
    { role: 'cover', headline: 'Manhãs *lentas* e *calmas*! ✨', body: 'Um texto que o modelo não tem.', scene: 'a vibrant, colorful linen bed in a sunlit room' },
    { role: 'steps', headline: 'Três rituais', items: ['Luz antes da tela!', 'Água 💧'] },
    { role: 'quote', headline: 'Devagar também chega', scene: 'a ceramic cup on a stone table' },
    { role: 'cta', headline: '*Salve* para amanhã' },
  ]
  assert.deepEqual(fitTemplate(luxe, T('luxe'), { brief: 'manhãs', count: 4 }), [])
  assert.equal(luxe[0].headline, 'Manhãs *lentas* e calmas', 'um destaque só, sem exclamação nem emoji')
  assert.equal(luxe[0].body, undefined, 'o Luxo não tem texto menor')
  assert.equal(luxe[0].scene, 'a linen bed in a sunlit room', 'estilo que briga com o visual sai da cena')
  assert.equal(luxe[1].role, 'list', 'o Luxo não tem passo a passo: vira lista, com os mesmos itens')
  assert.deepEqual(luxe[1].items, ['Luz antes da tela', 'Água'])
  assert.equal(luxe[2].role, 'quote', 'citação é do Luxo')
  // O pôster pode gritar; citação com cena num modelo sem citação vira ponto.
  const swiss = [
    { role: 'cover', headline: 'Design *bom* é menos!', scene: 'a red chair on a seamless grey backdrop' },
    { role: 'quote', headline: 'Menos é mais', scene: 'a white lamp on a seamless grey backdrop' },
    { role: 'list', headline: 'Antes de publicar', items: ['Tire um elemento', 'Alinhe'] },
    { role: 'point', headline: 'Uma cor só', scene: 'a red pencil on a seamless grey backdrop' },
    { role: 'cta', headline: '*Compartilhe*' },
  ]
  assert.deepEqual(fitTemplate(swiss, T('swiss'), { count: 5 }), [])
  assert.equal(swiss[1].role, 'point')
  assert.equal(swiss[2].role, 'steps', 'o Suíço precisa de um passo a passo: a lista vira')
  const poster = [{ role: 'cover', headline: 'Treine *pesado* hoje!', scene: 'a boxer in a dark gym' }, { role: 'cta', headline: '*Siga* para o plano' }]
  assert.deepEqual(fitTemplate(poster, T('poster')), [])
  assert.equal(poster[0].headline, 'Treine *pesado* hoje!')
  // O Jornal: a citação entre aspas.
  const news = [{ role: 'cover', headline: 'O dia em que a cidade *apagou*', scene: 'a dark street at dusk' }, { role: 'quote', headline: 'Ninguém sabia que horas eram.' }, { role: 'cta', headline: '*Comente* sua história' }]
  assert.deepEqual(fitTemplate(news, T('news')), [])
  assert.equal(news[1].headline, '“Ninguém sabia que horas eram.”')
})

test('fitTemplate: volta ao modelo o que só ele pode refazer, dizendo a regra', () => {
  const errors = fitTemplate(
    [
      { role: 'cover', headline: 'Um título longo demais para um pôster de verdade', scene: 'a flat lay of gym gear seen top-down' },
      { role: 'point', headline: '*80%* desistem no começo', scene: 'a runner on a dark track' },
      { role: 'list', headline: 'Leve', items: ['a', 'b'] },
      { role: 'point', headline: 'Mais um', scene: 'A runner on a dark track!' },
      { role: 'point', headline: 'Fim', scene: 'a boxer' },
    ],
    T('poster'),
    { brief: 'comece a correr', count: 5 },
  )
  assert.ok(errors.some(e => /Slide 1: the headline has 9 words; this template allows at most 6/.test(e)), 'título longo')
  assert.ok(errors.some(e => /Slide 1: put the one key word/.test(e)), 'capa sem destaque')
  assert.ok(errors.some(e => /Slide 1: "scene" does not fit the "Bold poster" template \(flat lay\)/.test(e)), 'cena que o modelo proíbe')
  assert.ok(errors.some(e => /Slide 2: "80%" is not in the topic/.test(e)), 'estatística inventada fora do slide "number"')
  assert.ok(errors.some(e => /Slide 3: the "Bold poster" template has no "list" layout/.test(e)))
  assert.ok(errors.some(e => /Slide 4: "scene" repeats slide 2/.test(e)), 'a mesma cena: o Klein faz a mesma imagem')
  assert.ok(errors.some(e => /last slide must be a "cta" that asks people to follow/.test(e)))
  // O que está no tema passa; o Jornal pede a citação quando ela falta.
  assert.deepEqual(fitTemplate([{ role: 'cover', headline: 'Corra *3x* por semana', scene: 'a runner at dawn' }, { role: 'cta', headline: '*Siga*' }], T('poster'), { brief: 'correr 3x por semana' }), [])
  const news = [{ role: 'cover', headline: 'A cidade *apagou*', scene: 'a street' }, ...['a market', 'a tram', 'a crowd'].map(scene => ({ role: 'point', headline: 'Um fato', scene })), { role: 'cta', headline: '*Comente*' }]
  assert.ok(fitTemplate(news, T('news'), { count: 5 }).some(e => /Turn one "point" slide into a "quote": one key sentence between quotation marks/.test(e)))
  // Itens longos e texto menor longo.
  const items = fitTemplate([{ role: 'cover', headline: 'Seu *laptop* roda IA', scene: 'a glass cube on a dark desk', body: Array(20).fill('palavra').join(' ') }, { role: 'list', headline: 'Antes', items: ['um item que tem muitas palavras a mais'] }, { role: 'cta', headline: '*Siga*' }], T('tech'))
  assert.ok(items.some(e => /Slide 1: "body" has 20 words; at most 16/.test(e)))
  assert.ok(items.some(e => /Slide 2: each item has at most 5 words/.test(e)))
})

test('fitTemplate: palavras em japonês e chinês contam sem espaço; o número do passo e a quantidade não são estatística', () => {
  assert.equal(wordsIn('Treine *pesado* hoje'), 3)
  assert.equal(wordsIn('— 3 dicas —'), 2)
  assert.equal(wordsIn('寝る前の*習慣*'), 2)
  assert.equal(wordsIn('初心者向けの観葉植物の育て方'), 5)
  assert.deepEqual(fitTemplate([{ role: 'cover', headline: '5 posts que *sempre* funcionam', scene: 'a yellow phone on a blue backdrop' }, { role: 'list', headline: '1. Bastidores', items: ['10 minutos por dia', 'Antes e depois'] }, { role: 'cta', headline: '*Siga*' }], T('brutal'), { brief: 'ideias de posts' }), [])
})

test('regras: o plano sem modelo é conferido como antes; com o modelo, as regras dele valem', () => {
  const t = T('swiss')
  const slides = [
    { role: 'cover', headline: 'Bom design é *menos*', scene: 'a red chair on a seamless grey backdrop' },
    { role: 'number', headline: 'menos elementos', stat: '30%' },
    { role: 'point', headline: 'Um vermelho só', scene: 'a busy city street at night' },
    { role: 'cta', headline: '*Compartilhe* com o time' },
  ]
  const answer = plan(slides, t)
  const free = readCarousel(answer, { slides: 4, brief: 'corte 30% dos elementos' })
  assert.ok(free.plan, 'sem modelo: passa, como antes')
  assert.deepEqual(readCarousel(answer, { slides: 4, brief: 'corte 30% dos elementos', template: null }), free, 'template null é o caminho de antes')
  const errors = readCarousel(answer, { slides: 4, brief: 'corte 30% dos elementos', template: t }).errors ?? []
  assert.ok(errors.some(e => /Slide 2: the "Swiss grid" template has no "number" layout/.test(e)))
  assert.ok(errors.some(e => /Slide 3: "scene" does not fit the "Swiss grid" template \(city\)/.test(e)))
  // O visual é o do modelo pronto: sem "look", ou com ele em outra língua, o plano não volta ao modelo por isso.
  const { look: _, ...noLook } = JSON.parse(plan(t.demo.map(d => ({ ...d })), t))
  assert.ok(readCarousel(JSON.stringify(noLook), { slides: 3 }).errors?.some(e => /"look" is required/.test(e)), 'sem modelo, continua obrigatório')
  assert.equal(readCarousel(JSON.stringify(noLook), { slides: 3, template: t }).plan?.look, t.look)
  assert.equal(readCarousel(JSON.stringify({ ...noLook, look: 'fotografia de estúdio com fundo cinza e luz suave' }), { slides: 3, template: t }).plan?.look, t.look)
})
