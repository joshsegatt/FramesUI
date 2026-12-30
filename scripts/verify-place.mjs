// Prova de trocar o lugar de um vídeo (place.mjs) no app real, sem placa: motor de mentira (fake-home.mjs). O fluxo abre no modo simples, sem
// pedir foto; sem a autorização, com uma criança, com cena íntima, sem conseguir olhar ou sem o modelo que vê, nada é gerado; com tudo certo,
// o lugar escrito e o vídeo vão no pedido, só o trecho usado é aberto e o resultado entra no Histórico; e o painel nos 8 idiomas na janela mínima. Uso: npm run verify:place.
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { PLACE_TEMPLATE, placeLength } from '../src/engine/place.mjs'
import { GUARD_MODEL } from '../src/engine/swap.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const { engine } = enginePaths(home, 'frames')
const guard = path.join(data, 'models', GUARD_MODEL.directory, GUARD_MODEL.name)
mkdirSync(path.dirname(guard), { recursive: true })
writeFileSync(guard, Buffer.concat([Buffer.from([2, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('{}')]))
const catalogFile = path.join(engine, 'catalog.json')
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
catalog.CLIPLoader.input.required.clip_name = [[GUARD_MODEL.name]]
writeFileSync(catalogFile, JSON.stringify(catalog))
/** O que o modelo que confere diz do vídeo e da descrição. @param {string} film @param {string} [text] */
const says = (film, text = '{"minor": false, "intimate": false}') => writeFileSync(path.join(engine, 'answers.json'), JSON.stringify([{ has: 'You read the description', say: text }, { has: 'You protect the people', say: film }]))
const clip = path.join(home, 'cena.mp4')
copyFileSync('src/renderer/assets/studio/camera-static.mp4', clip)
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
try {
  app = await launch()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ sec) => app.waitFor(what, code, sec)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  }
  const inputs = '.app-head ~ .field input[type=file]'
  const open = async () => {
    const { title } = await js(`window.api.appSpec(${JSON.stringify(PLACE_TEMPLATE)})`)
    await js(`document.querySelector('.nav-item:has([data-icon=templates])').click()`)
    const card = `[...document.querySelectorAll('.tpl')].find(c => c.innerText.includes(${JSON.stringify(title)}))`
    await waitFor('fluxos prontos', `!!${card}`, 30)
    await js(`${card}.querySelector('.tpl-thumb').click()`)
    await waitFor('modo simples, só com o vídeo', `document.querySelectorAll(${JSON.stringify(inputs)}).length === 1`, 15)
    return title
  }
  const pick = async () => {
    const { root } = await app.cdp('DOM.getDocument', { depth: 0 })
    const { nodeId } = await app.cdp('DOM.querySelector', { nodeId: root.nodeId, selector: inputs })
    await app.cdp('DOM.setFileInputFiles', { nodeId, files: [clip] })
    await waitFor('o vídeo', `!!document.querySelector('.app-head ~ .field .start-img')`, 10)
  }
  const go = `document.querySelector('.composer .btn.primary')`
  const agree = `document.querySelector('[data-consent] input')`
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  fail((await open()) === 'Trocar o lugar de um vídeo', 'O fluxo não diz o que faz.')
  fail(/só o novo lugar/i.test(await js(`document.querySelector('.composer textarea').placeholder`)), 'O campo não diz o que escrever.')
  await js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'a snowy pine forest at dusk'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  fail(await js(`${go}.disabled`), 'Dava para gerar sem o vídeo.')
  await pick()
  await waitFor('a autorização', `!!${agree}`, 10)
  fail(await js(`${go}.disabled`), 'Dava para gerar sem a autorização de quem aparece.')
  fail(!/foto/i.test(await js(`document.querySelector('[data-consent]').innerText`)), 'A autorização fala de uma foto que não há.')
  // Sem passar pela tela também não: quem confere é o processo principal.
  const refused = await js(`window.api.appSpec(${JSON.stringify(PLACE_TEMPLATE)}).then(s => window.api.runApp('sem-sim', s.name, { text: 'a beach', negative: '', seed: 1, images: Object.fromEntries(s.controls.filter(c => c.kind === 'video').map(c => [c.id, { bytes: new Uint8Array([1, 2, 3]) }])) })).then(() => 'gerou', e => e.message)`)
  fail(/autorizaram/.test(refused), `Sem a autorização: ${refused}`)
  await js(`${agree}.click()`)
  await waitFor('pronto para gerar', `!${go}.disabled`, 10)
  await app.shot('266-lugar-painel')

  const read = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  const before = read().length
  const stopped = async (/** @type {string} */ what, /** @type {RegExp} */ say) => {
    await js(`document.querySelectorAll('[role=alert]').forEach(e => (e.innerText = ''))`)
    await js(`${go}.click()`)
    await waitFor(what, `[...document.querySelectorAll('.stage .error')].some(e => ${say}.test(e.innerText))`, 20)
    fail(read().length === before, `${what}: gerou assim mesmo.`)
  }
  const adult = '{"age": "31", "intimate": false}'
  says('{"age": "9", "intimate": false}')
  await stopped('com uma criança no vídeo', /menos de 18 anos/)
  says('{"age": "31", "intimate": true}')
  await stopped('com cena íntima', /nudez/)
  says(adult, '{"minor": false, "intimate": true}')
  await stopped('com o texto pedindo nudez', /nudez/)
  says('I am not sure')
  await stopped('sem conseguir olhar', /Não deu para conferir/)

  says(adult)
  await js(`${go}.click()`)
  for (let i = 0; i < 40 && read().length === before; i++) await sleep(500)
  const entry = read()[0]
  fail(entry.graph, `Nada foi gerado: ${await js(`[...document.querySelectorAll('[role=alert]')].map(e => e.innerText).join(' | ')`)}`)
  const film = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(clip)))
  const rate = film.frames / film.picture
  const length = placeLength(film.frames)
  const one = (/** @type {string} */ type) => /** @type {any} */ (Object.values(entry.graph)).find((/** @type {any} */ n) => n.class_type === type)?.inputs
  const guide = one('BerniniConditioning')
  fail(/snowy pine forest at dusk\. Keep/.test(entry.graph[guide.positive[0]].inputs.text), 'O lugar não foi no pedido.')
  fail(/^frames_video/.test(one('LoadVideo').file) && Math.abs(one('Video Slice').duration - (length + 0.5) / rate) < 0.01 && guide.length === length, 'O vídeo ou o trecho dele não foi no pedido.')
  fail(entry.kind === 'video' && [entry.width, entry.height].join() === (film.width > film.height ? '864,480' : '480,864') && Math.abs(entry.duration - length / rate) < 0.1, `No Histórico: ${JSON.stringify({ ...entry, graph: 0 })}`)
  await app.shot('267-lugar-pronto')
  // Comparar: o vídeo da pessoa ao lado, no mesmo instante do resultado, e parado junto com ele.
  const compare = `[...document.querySelectorAll('.result figcaption .btn')].find(b => b.innerText.trim() === 'Comparar')`
  await waitFor('o botão Comparar', `!!${compare}`, 10)
  await js(`${compare}.click()`)
  await waitFor('os dois vídeos', `[...document.querySelectorAll('.compare video')].filter(v => v.readyState >= 2 && v.videoWidth).length === 2`, 10)
  fail(/\/input\/|^frames:\/\/input/.test(await js(`document.querySelector('.compare video').src`)), 'O vídeo ao lado não é o da pessoa.')
  await js(`(() => { const v = document.querySelectorAll('.compare video')[1]; v.pause(); v.currentTime = 1 })()`)
  await waitFor('o original no mesmo instante, parado', `(() => { const [a, b] = document.querySelectorAll('.compare video'); return a.paused && !a.seeking && Math.abs(a.currentTime - 1) < 0.13 && Math.abs(b.currentTime - 1) < 0.13 })()`, 10)
  await app.shot('267-lugar-comparar')
  await js(`document.querySelectorAll('.compare video')[1].play()`)
  await waitFor('o original tocando junto', `!document.querySelector('.compare video').paused`, 10)
  // O vídeo que a janela não sabe tocar continua no PC: a comparação não pode dizer que ele sumiu.
  await js(`document.querySelector('.compare video').dispatchEvent(new Event('error'))`)
  await waitFor('o aviso do vídeo que não toca', `/não toca aqui/.test(document.querySelector('.compare p')?.innerText ?? '')`, 5)
  await js(`${compare}.click()`)
  await waitFor('a comparação fechada', `!document.querySelector('.compare')`, 5)
  // O vídeo da pessoa saiu do PC: a comparação diz isso, e o resultado continua lá.
  const source = path.join(data, 'input', entry.params.request.images[Object.keys(entry.params.request.images).find(k => k.startsWith('video:'))].name)
  renameSync(source, `${source}.fora`)
  await js(`${compare}.click()`)
  // A janela ainda tem o vídeo na memória e não daria o erro sozinha.
  await waitFor('a comparação de novo', `document.querySelectorAll('.compare video').length === 2`, 5)
  await js(`document.querySelector('.compare video').dispatchEvent(new Event('error'))`)
  await waitFor('o aviso do vídeo que não está mais', `/não está mais/.test(document.querySelector('.compare p')?.innerText ?? '') && document.querySelectorAll('.compare video').length === 1`, 5)
  renameSync(`${source}.fora`, source)
  await js(`${compare}.click()`)
  await waitFor('o resultado sozinho de volta', `!document.querySelector('.compare') && !!document.querySelector('.result > video')`, 5)

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await open()
    await pick()
    await js(`document.querySelector('[data-consent]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`268-lugar-${lang}`)
  }
  // Sem o arquivo de quem confere no PC, ele entra no que falta baixar.
  rmSync(guard)
  await setLang('pt-BR')
  await open()
  await waitFor('o modelo que confere no que falta baixar', `/1 arquivo/i.test(document.querySelector('.app-missing')?.innerText ?? '')`, 10)
  console.log('APROVADO: trocar o lugar de um vídeo.')
} finally {
  app?.close()
  await sleep(3000)
  clean()
}
