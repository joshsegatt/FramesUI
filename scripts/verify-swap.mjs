// Prova de trocar a pessoa de um vídeo (swap.mjs) no app real, sem placa: motor de mentira (fake-home.mjs). O fluxo abre no modo simples;
// sem a autorização, sem um modelo que vê, com uma criança, sem conseguir olhar ou sem ninguém no vídeo, nada é gerado; com tudo certo, a
// foto vai recortada sobre a cena, no tamanho de quem está no vídeo (pelo corpo ou, de perto, pela cabeça), só o trecho usado é aberto e o resultado entra no Histórico; e o painel nos 8 idiomas na janela mínima. Uso: npm run verify:swap.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { imageSize } from '../src/engine/batch.mjs'
import { enginePaths } from '../src/engine/install.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { GUARD_MODEL, SWAP_TEMPLATE, swapLength, swapSize } from '../src/engine/swap.mjs'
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
/** O motor vê ou não o modelo que confere. @param {boolean} on */
const sees = on => {
  const file = path.join(engine, 'catalog.json')
  const catalog = JSON.parse(readFileSync(file, 'utf8'))
  catalog.CLIPLoader.input.required.clip_name = [on ? [GUARD_MODEL.name] : []]
  writeFileSync(file, JSON.stringify(catalog))
}
/** O que ele diz de quem aparece na foto e, à parte, no vídeo e na descrição. @param {string} say @param {string} [video] @param {string} [text] */
const says = (say, video = say, text = '{"minor": false, "intimate": false}') => writeFileSync(path.join(engine, 'answers.json'), JSON.stringify([{ has: 'You find the head', say: '{"head": [300, 100, 600, 500]}' }, { has: 'You read the description', say: text }, { has: 'Video Slice', say: video }, { has: 'You protect the people', say }]))
sees(true)
const photo = path.join(home, 'quem.jpg')
const clip = path.join(home, 'danca.mp4')
copyFileSync('src/renderer/assets/styles/editorial.jpg', photo)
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
  const open = async () => {
    await js(`document.querySelector('.nav-item:has([data-icon=templates])').click()`)
    const card = `[...document.querySelectorAll('.tpl')].find(c => /scail2/i.test(c.innerText))`
    await waitFor('fluxos prontos', `!!${card}`, 30)
    await js(`${card}.querySelector('.tpl-thumb').click()`)
    await waitFor('modo simples', `document.querySelectorAll('.app-head ~ .field input[type=file]').length === 2`, 15)
  }
  const files = async (/** @type {string[]} */ list) => {
    const { root } = await app.cdp('DOM.getDocument', { depth: 0 })
    for (const [i, file] of list.entries()) {
      const { nodeIds } = await app.cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.app-head ~ .field input[type=file]' })
      await app.cdp('DOM.setFileInputFiles', { nodeId: nodeIds[i], files: [file] })
      await waitFor(`arquivo ${i + 1}`, `document.querySelectorAll('.app-head ~ .field .start-img').length >= ${i + 1}`, 10)
    }
  }
  const write = () => js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'a bald man with a grey beard, in a studio, raises both arms'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const go = `document.querySelector('.composer .btn.primary')`
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await open()
  fail(/quem está na foto/i.test(await js(`document.querySelector('.composer textarea').placeholder`)), 'O campo não diz o que escrever.')
  await write()
  fail(await js(`${go}.disabled`), 'Dava para gerar sem a foto e o vídeo.')
  await files([photo, clip])
  const agree = `document.querySelector('[data-consent] input')`
  await waitFor('a autorização', `!!${agree}`, 10)
  fail(await js(`${go}.disabled`), 'Dava para gerar sem a autorização de quem aparece.')
  // Sem passar pela tela também não: quem confere é o processo principal.
  const refused = await js(`window.api.appSpec(${JSON.stringify(SWAP_TEMPLATE)}).then(s => window.api.runApp('sem-sim', s.name, { text: 'a man', negative: '', seed: 1, images: Object.fromEntries(s.controls.filter(c => c.kind === 'image' || c.kind === 'video').map(c => [c.id, { bytes: new Uint8Array([1, 2, 3]) }])) })).then(() => 'gerou', e => e.message)`)
  fail(/autorizaram/.test(refused), `Sem a autorização: ${refused}`)
  await js(`${agree}.click()`)
  await waitFor('pronto para gerar', `!${go}.disabled`, 10)
  // Outra foto, outra pergunta.
  await files([photo])
  await waitFor('a pergunta de novo', `!${agree}.checked && ${go}.disabled`, 10)
  await js(`${agree}.click()`)
  await app.shot('263-troca-painel')
  const read = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  let before = read().length
  // Quem barra é o processo principal, e nada entra no Histórico.
  const stopped = async (/** @type {string} */ what, /** @type {RegExp} */ say) => {
    await js(`${go}.click()`)
    await waitFor(what, `[...document.querySelectorAll('.stage .error')].some(e => ${say}.test(e.innerText))`, 20)
    fail(read().length === before, `${what}: gerou assim mesmo.`)
  }
  says('{"age": "9", "intimate": false}')
  await stopped('com uma criança', /menos de 18 anos/)
  says('{"age": "31", "intimate": false}', '{"age": "9", "intimate": false}')
  await js(`document.querySelectorAll('[role=alert]').forEach(e => (e.innerText = ''))`)
  await stopped('com uma criança só no vídeo', /menos de 18 anos/)
  says('{"age": "31", "intimate": true}')
  await stopped('com cena íntima', /nudez/)
  const adult = '{"age": "31", "intimate": false}'
  await js(`document.querySelectorAll('[role=alert]').forEach(e => (e.innerText = ''))`)
  says(adult, adult, '{"minor": false, "intimate": true}')
  await stopped('com a descrição pedindo nudez', /nudez/)
  await js(`document.querySelectorAll('[role=alert]').forEach(e => (e.innerText = ''))`)
  says(adult, adult, '{"minor": true, "intimate": false}')
  await stopped('com uma criança na descrição', /menos de 18 anos/)
  says('I am not sure')
  await stopped('sem conseguir olhar', /Não deu para conferir/)
  says('{"age": "31", "intimate": false}')
  const film = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(clip)))
  const wide = film.width > film.height
  const size = swapSize(wide)
  const picture = /** @type {NonNullable<ReturnType<typeof imageSize>>} */ (imageSize(readFileSync(photo)))
  /** Quem o motor de mentira acha: um retângulo branco, em partes da largura e da altura (vazio: ninguém). @param {string} node @param {{ width: number, height: number }} s @param {number[]} box */
  const mask = async (node, s, box) => {
    const [x1, y1, x2, y2] = box
    const url = await js(`(() => { const c = document.createElement('canvas'); c.width = ${s.width}; c.height = ${s.height}; const g = c.getContext('2d'); g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.fillRect(${x1} * c.width, ${y1} * c.height, ${x2 - x1} * c.width, ${y2 - y1} * c.height); return c.toDataURL() })()`)
    writeFileSync(path.join(engine, `preview-${node}.png`), Buffer.from(url.split(',')[1], 'base64'))
  }
  await mask('photo', picture, [0.25, 0.1, 0.75, 0.9])
  await mask('who', size, [0, 0, 0, 0])
  await stopped('sem ninguém no vídeo', /Nenhuma pessoa foi encontrada no começo/)
  await mask('who', size, [0.4, 0.4, 0.6, 0.8])
  const generate = async () => {
    const had = read().length
    await js(`${go}.click()`)
    for (let i = 0; i < 40 && read().length === had; i++) await sleep(500)
    return read()[0]
  }
  const entry = await generate()
  fail(entry.graph, `Nada foi gerado: ${await js(`[...document.querySelectorAll('[role=alert]')].map(e => e.innerText).join(' | ')`)}`)
  const nodes = /** @type {any[]} */ (Object.values(entry.graph ?? {}))
  const one = (/** @type {string} */ type) => nodes.find(n => n.class_type === type)?.inputs
  const length = swapLength(film.frames)
  fail(nodes.filter(n => n.class_type === 'WanSCAILToVideo').length === (length > 81 ? 2 : 1), 'Partes a mais ou a menos.')
  fail(entry.kind === 'video' && [entry.width, entry.height].join() === (wide ? '896,512' : '512,896') && Math.abs(entry.duration - length / (film.frames / film.picture)) < 0.1, `No Histórico: ${JSON.stringify({ ...entry, graph: 0 })}`)
  fail(/^frames_app/.test(one('LoadImage')?.image) && /^frames_video/.test(one('LoadVideo')?.file) && one('Video Slice') && one('RemoveBackground') && one('ImageCompositeMasked'), 'A foto recortada ou o vídeo não foram no pedido.')
  fail(nodes.some(n => n.class_type === 'CLIPTextEncode' && /bald man/.test(n.inputs.text)), 'O texto da pessoa não foi no pedido.')
  // Corpo inteiro: 80% da altura da foto viram 40% da altura do vídeo, com os pés no mesmo lugar.
  const put = one('ImageCompositeMasked')
  fail(Math.abs(entry.graph[put.source[0]].inputs['resize_type.height'] - size.height) <= 2 && Math.abs(put.y + size.height * 0.9 - 1.6 * size.height) <= 3, `A pessoa ficou fora do lugar: ${JSON.stringify(put)}`)
  await app.shot('264-troca-pronto')
  // De perto, a pessoa passa da borda de baixo: a conta é pela cabeça, a mesma nos dois, e a posição nunca é negativa.
  await mask('who', size, [0.2, 0, 0.8, 1])
  const close = await generate()
  const face = Object.values(close.graph).find((/** @type {any} */ n) => n.class_type === 'ImageCompositeMasked').inputs
  const scaled = close.graph[face.source[0]].inputs
  const crop = close.graph[scaled.input[0]].inputs
  const k = (0.4 * film.height * Math.max(size.width / film.width, size.height / film.height) * 2) / (0.4 * picture.height)
  fail(close.file !== entry.file && face.x >= 0 && face.y >= 0 && Math.abs(scaled['resize_type.height'] / crop.height - k) < 0.02, `De perto: ${JSON.stringify({ face, scaled, crop, k })}`)

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await open()
    await files([photo, clip])
    await js(`document.querySelector('[data-consent]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`265-troca-${lang}`)
  }
  // Sem o modelo que vê ninguém confere quem aparece, então não há troca. O motor lê os modelos ao ligar.
  app.close()
  await sleep(3000)
  sees(false)
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await open()
  await write()
  await files([photo, clip])
  await waitFor('a autorização', `!!${agree}`, 10)
  await js(`${agree}.click()`)
  await waitFor('pronto para gerar', `!${go}.disabled`, 10)
  before = read().length
  await stopped('sem o modelo que confere', /Baixe antes os modelos/)
  // Sem o arquivo no PC, ele entra no que falta baixar.
  rmSync(guard)
  await setLang('pt-BR')
  await open()
  await waitFor('o modelo que confere no que falta baixar', `/falta 1 arquivo|1 arquivo/i.test(document.querySelector('.app-missing')?.innerText ?? '')`, 10)
  console.log('APROVADO: trocar a pessoa de um vídeo.')
} finally {
  app?.close()
  await sleep(3000)
  clean()
}
