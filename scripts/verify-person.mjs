// Prova da foto de uma pessoa como personagem (PersonPhoto.tsx, personhost.mjs), no app real e sem placa: motor de mentira (fake-home.mjs),
// que desenha e responde como o modelo que vê. Sem a autorização nada entra, nem pela tela nem pelo canal; a foto recusada não fica guardada;
// a usada muda a ficha, tira a folha de antes, vai como referência na folha nova e, só a cabeça, no quadro dela, e fica gravada no filme; tirar volta ao personagem inventado; e
// os 8 idiomas na janela mínima. Uso: npm run verify:person.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { EYES } from '../src/engine/agent.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome, fakeKlein } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
fakeKlein(home)
const catalogFile = path.join(engine, 'catalog.json')
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
catalog.CLIPLoader.input.required.clip_name = [[EYES[0][0]]]
writeFileSync(catalogFile, JSON.stringify(catalog))
const SEEN = { people: 1, look: 'a tired diver in her sixties', face: 'long face, no glasses, thin lips', skin: 'light olive skin', eyes: 'gray round eyes', hair: 'short white hair', body: 'slim build' }
const answer = (/** @type {object} */ say, face = 'clear') => writeFileSync(path.join(engine, 'answers.json'), JSON.stringify([{ has: 'You are the casting director of a film', say: JSON.stringify(say) }, { has: 'Is this a living person', say: JSON.stringify({ statue: false, face }) }, { has: 'Does this person wear glasses', say: '{"glasses": "thin gold round frames", "bald": false}' }, { has: 'You find the head of the person', say: '{"head": [300, 100, 700, 500]}' }]))
const inputs = () => readdirSync(path.join(data, 'input')).filter(f => f.startsWith('frames_pessoa'))
// Uma leitura que o app fechado deixou no meio: tem de sumir ao abrir (a primeira checagem conta zero fotos).
mkdirSync(path.join(data, 'input'), { recursive: true })
writeFileSync(path.join(data, 'input', 'frames_pessoa_lendo_1_a.jpg'), 'x')
const photo = path.resolve('src/renderer/assets/styles/editorial.jpg')
const pic = 'smoke_0.jpg'
const none = [null, null]
const shot = (/** @type {string} */ action) => ({ seconds: 4, size: 'medium', camera: 'static', place: 'p1', cast: ['c1'], action, beat: action, after: 'cut', line: null, needs: [] })
mkdirSync(path.join(data, 'films'), { recursive: true })
writeFileSync(path.join(data, 'films', 'foto.json'), JSON.stringify({
  id: 'foto', idea: 'x', format: '9:16', seconds: 8, seed: 7, at: Date.now(),
  plan: { title: 'Mergulho', logline: 'Two shots.', genre: 'drama', look: 'soft light', thing: null, cast: [{ id: 'c1', name: 'Ana', look: 'a young diver', traits: { face: 'round face', skin: 'pale skin', eyes: 'green eyes', hair: 'long red hair', outfit: 'a black wetsuit' } }], places: [{ id: 'p1', name: 'Beach', look: 'a beach' }], shots: [shot('Ana waits by the sea'), shot('Ana walks into the water')] },
  sheets: { c1: pic, p1: pic }, frames: none, odd: none, clips: none,
}))
copyFileSync(photo, path.join(home, 'foto.jpg'))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await ready()
  }
  const button = (/** @type {string} */ text) => `[...document.querySelectorAll('[data-person] button')].find(b => b.innerText.trim() === ${JSON.stringify(text)})`
  const click = async (/** @type {string} */ text) => {
    await waitFor(`botão ${text}`, `!!${button(text)} && !${button(text)}.disabled`, 10)
    await js(`${button(text)}.click()`)
  }
  const character = async () => {
    await js(`document.querySelector('[data-studio]').click()`)
    await waitFor('mesa ou projeto', `!!document.querySelector('.desk-page, .studio-project')`, 15)
    if (!(await js(`!!document.querySelector('.desk-page')`))) await js(`document.querySelector('.studio-project').click()`)
    await waitFor('elenco', `[...document.querySelectorAll('.desk-page button')].some(b => /Ana/.test(b.innerText))`, 15)
    await js(`[...document.querySelectorAll('.desk-page button')].find(b => /Ana/.test(b.innerText)).click()`)
    await waitFor('painel do personagem', `!!document.querySelector('[data-person]')`, 5)
    await js(`document.querySelector('[data-person]').scrollIntoView({ block: 'center' })`)
  }
  const pick = async () => {
    const { root } = await app.cdp('DOM.getDocument', { depth: 0 })
    const { nodeIds } = await app.cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-person] input[type=file]' })
    fail(nodeIds[0], 'O botão da foto sumiu.')
    await app.cdp('DOM.setFileInputFiles', { nodeId: nodeIds[0], files: [path.join(home, 'foto.jpg')] })
    await waitFor('autorização na tela', `!!document.querySelector('[data-person] input[type=checkbox]')`, 5)
  }
  const doc = () => js(`window.api.films().then(l => l.find(f => f.id === 'foto'))`)
  await ready()
  await setLang('pt-BR')

  // Pelo canal, sem a autorização: recusado, e nada guardado.
  const refused = await js(`window.api.directorPerson({ bytes: new Uint8Array([255, 216, 255]), member: { look: 'x' } }).then(() => 'passou', e => String(e.message))`)
  fail(/autorizou/.test(refused) && !inputs().length, `Sem autorização: ${refused}, ${inputs()}`)

  await character()
  await pick()
  fail(await js(`${button('Usar esta foto')}.disabled`), 'Dava para usar a foto sem a autorização.')
  await app.shot('250-pessoa-autorizacao')

  // Duas pessoas na foto: recusada com o motivo, e a cópia não fica no disco.
  answer({ ...SEEN, people: 2 })
  await js(`document.querySelector('[data-person] input[type=checkbox]').click()`)
  await click('Usar esta foto')
  await waitFor('o motivo', `/uma pessoa só/.test(document.querySelector('[role=alert]')?.innerText ?? '')`, 20)
  fail(!inputs().length && (await doc()).sheets.c1 === pic, `A foto recusada ficou: ${inputs()}`)

  // De costas: recusada pedindo o rosto, e a cópia também não fica.
  answer(SEEN, 'turned away')
  await click('Usar esta foto')
  await waitFor('o pedido do rosto', `/rosto/.test(document.querySelector('[role=alert]')?.innerText ?? '')`, 20)
  fail(!inputs().length && (await doc()).sheets.c1 === pic, `A foto de costas ficou: ${inputs()}`)
  await app.shot('251-pessoa-de-costas')

  // Com a foto sendo lida, nenhuma folha pode ser pedida: ela sairia do personagem de antes.
  answer(SEEN)
  await js(`(() => { window.provaFolha = []; const see = () => { if (document.querySelector('[data-person] [aria-busy=true]')) window.provaFolha.push([...document.querySelectorAll('[data-make]')].map(b => b.disabled)) }; new MutationObserver(see).observe(document.body, { subtree: true, attributes: true, childList: true }) })()`)
  await click('Usar esta foto')
  await waitFor('a foto no filme', `window.api.films().then(l => !!l.find(f => f.id === 'foto').plan.cast[0].photo)`, 20)
  const during = await js('window.provaFolha')
  fail(during.length && during.every((/** @type {boolean[]} */ l) => l.length && l.every(Boolean)), `Dava para fazer a folha durante a leitura: ${JSON.stringify(during)}`)
  const used = await doc()
  const { photo: name, look, traits } = used.plan.cast[0]
  fail(look === SEEN.look && traits.hair === SEEN.hair && traits.face === 'wearing glasses, thin gold round frames, long face, thin lips' && traits.outfit === 'a black wetsuit' && !used.sheets.c1, `O personagem: ${JSON.stringify(used.plan.cast[0])}`)
  fail(inputs().join() === name && readFileSync(path.join(data, 'input', name)).equals(readFileSync(photo)), `A foto guardada: ${inputs()}`)
  await waitFor('foto na tela', `document.querySelector('[data-person] img')?.naturalWidth > 0`, 10)
  await app.shot('251-pessoa-usada')

  // A folha nova é desenhada a partir da foto; a do lugar, não.
  const make = (/** @type {string} */ id) => js(`window.api.films().then(l => window.api.directorStill('p' + Date.now(), { film: 'foto', plan: l.find(f => f.id === 'foto').plan, format: '9:16', id: ${JSON.stringify(id)}, seed: 3 }))`)
  await make('c1')
  await make('p1')
  const history = JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  const graphs = history.filter((/** @type {any} */ e) => e.director === 'foto').map((/** @type {any} */ e) => [e.prompt.includes('reference sheet'), JSON.stringify(e.graph).includes(name)])
  fail(graphs.length === 2 && graphs.every((/** @type {boolean[]} */ [sheet, has]) => sheet === has), `A foto nos pedidos: ${JSON.stringify(graphs)}`)

  // No quadro, a folha e só a cabeça da foto; o lugar vai escrito.
  await js(`window.api.films().then(l => { const d = l.find(f => f.id === 'foto'); return window.api.directorStill('q' + Date.now(), { film: 'foto', plan: d.plan, format: '9:16', shot: 0, sheets: { c1: ${JSON.stringify(pic)}, p1: ${JSON.stringify(pic)} }, seed: 3 }) })`)
  const nodes = /** @type {any[]} */ (Object.values(JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8')).find((/** @type {any} */ e) => e.director === 'foto' && e.shot !== undefined).graph))
  const loads = nodes.filter(x => x.class_type === 'LoadImage').map(x => x.inputs.image)
  const crop = nodes.find(x => /Crop$/.test(x.class_type))?.inputs
  const at = /_rosto-(\d+)-(\d+)-(\d+)-(\d+)\./.exec(name)?.slice(1).map(Number)
  fail(loads.length === 2 && loads[1] === name && at && [crop?.x, crop?.y, crop?.width, crop?.height].join() === at.join(), `O rosto no quadro: ${JSON.stringify({ loads, crop, name })}`)

  await click('Tirar a foto')
  await waitFor('sem a foto', `window.api.films().then(l => !('photo' in l.find(f => f.id === 'foto').plan.cast[0]))`, 10)
  const back = (await doc()).plan.cast[0]
  fail(back.look === 'a young diver' && JSON.stringify(back.traits) === JSON.stringify({ face: 'round face', skin: 'pale skin', eyes: 'green eyes', hair: 'long red hair', outfit: 'a black wetsuit' }) && !('before' in back), `Sem a foto, o texto do roteiro não voltou: ${JSON.stringify(back)}`)
  await app.shot('251-pessoa-tirada')

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await character()
    for (const step of ['vazia', 'escolhida']) {
      if (step === 'escolhida') await pick()
      await js(`document.querySelector('[data-person]').scrollIntoView({ block: 'center' })`)
      await js(SETTLE)
      const hits = await js(SCAN)
      fail(!hits.length, `${lang}, ${step}: ${hits.join(' | ')}`)
      await app.shot(`252-pessoa-${lang}-${step}`)
    }
  }
  console.log('APROVADO: a foto de uma pessoa como personagem.')
} finally {
  app?.close()
  await sleep(3000)
  clean()
}
