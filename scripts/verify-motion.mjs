// Prova de copiar o movimento de um vídeo (motion.mjs) no app real, sem placa: motor de mentira (fake-home.mjs). O fluxo abre no modo simples;
// sem o vídeo e sem a autorização de quem aparece o botão não gera, e o processo principal recusa; a foto e o vídeo escolhidos vão no pedido, só o trecho usado é aberto, e o resultado entra no Histórico com o
// tamanho e a duração certos; e o painel nos 8 idiomas na janela mínima. Uso: npm run verify:motion.
import { copyFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { MOTION_TEMPLATE } from '../src/engine/motion.mjs'
import { mp4Info } from '../src/engine/mp4.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'
import { client } from './mcp-client.mjs'
import { SCAN, SETTLE } from './overlap.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const { home, data, clean } = fakeHome()
const photo = path.join(home, 'quem.jpg')
const clip = path.join(home, 'danca.mp4')
copyFileSync('src/renderer/assets/styles/editorial.jpg', photo)
copyFileSync('src/renderer/assets/studio/camera-static.mp4', clip)
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** @type {any} */
let app
/** @type {any} */
let agent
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
    const card = `[...document.querySelectorAll('.tpl')].find(c => /wan animate2/i.test(c.innerText))`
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
  const go = `document.querySelector('.composer .btn.primary')`
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 120)
  await setLang('pt-BR')
  await open()
  fail(/quem está na foto/i.test(await js(`document.querySelector('.composer textarea').placeholder`)), 'O campo não diz o que escrever.')
  await js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'an old man in a raincoat, on a pier'); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  fail(await js(`${go}.disabled`), 'Dava para gerar sem a foto e o vídeo.')
  await files([photo, clip])
  const agree = `document.querySelector('[data-consent] input')`
  await waitFor('a autorização', `!!${agree}`, 10)
  fail(await js(`${go}.disabled`), 'Dava para gerar sem a autorização de quem aparece.')
  // Sem passar pela tela também não: quem confere é o processo principal.
  const refused = await js(`window.api.appSpec(${JSON.stringify(MOTION_TEMPLATE)}).then(s => window.api.runApp('sem-sim', s.name, { text: 'a man', negative: '', seed: 1, images: Object.fromEntries(s.controls.filter(c => c.kind === 'image' || c.kind === 'video').map(c => [c.id, { bytes: new Uint8Array([1, 2, 3]) }])) })).then(() => 'gerou', e => e.message)`)
  fail(/autorizaram/.test(refused), `Sem a autorização: ${refused}`)
  await js(`${agree}.click()`)
  await waitFor('pronto para gerar', `!${go}.disabled`, 10)
  // Outra foto, outra pergunta.
  await files([photo])
  await waitFor('a pergunta de novo', `!${agree}.checked && ${go}.disabled`, 10)
  await js(`${agree}.click()`)
  await app.shot('260-movimento-painel')
  await js(`${go}.click()`)
  const read = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  for (let i = 0; i < 20 && !read()[0].graph; i++) await sleep(500)
  const [entry] = read()
  fail(entry.graph, `Nada foi gerado: ${await js(`[...document.querySelectorAll('[role=alert]')].map(e => e.innerText).join(' | ')`)}`)
  const nodes = /** @type {any[]} */ (Object.values(entry.graph ?? {}))
  const one = (/** @type {string} */ type) => nodes.find(n => n.class_type === type)?.inputs
  const film = /** @type {NonNullable<ReturnType<typeof mp4Info>>} */ (mp4Info(readFileSync(clip)))
  const wide = film.width > film.height
  const { length } = one('WanAnimate2ToVideo') ?? {}
  fail(length > 1 && length <= Math.min(81, film.frames), `Quadros: ${length} de ${film.frames}`)
  fail(entry.kind === 'video' && [entry.width, entry.height].join() === (wide ? '832,480' : '480,832') && Math.abs(entry.duration - length / (film.frames / film.picture)) < 0.1, `No Histórico: ${JSON.stringify({ ...entry, graph: 0 })}`)
  fail(/^frames_app/.test(one('LoadImage')?.image) && /^frames_video/.test(one('LoadVideo')?.file) && one('Video Slice'), 'A foto ou o vídeo não foram no pedido.')
  await app.shot('261-movimento-pronto')

  // ---- Um agente de fora diz que há autorização: a pergunta abre na janela, com a foto, e nada anda antes da resposta
  await js('window.api.setAgents(true)')
  const { mcpServers } = JSON.parse(await js('window.api.agents().then(a => a.setup.json)'))
  agent = client(mcpServers.framesui.command, mcpServers.framesui.args, mcpServers.framesui.env)
  await agent.ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify-motion', version: '1' } })
  agent.notify('notifications/initialized')
  const controls = await js(`window.api.appSpec(${JSON.stringify(MOTION_TEMPLATE)}).then(s => s.controls.filter(c => c.kind === 'image' || c.kind === 'video').map(c => [c.id, c.kind]))`)
  const images = Object.fromEntries(controls.map((/** @type {string[]} */ [id, kind]) => [id, { bytes: readFileSync(kind === 'video' ? clip : photo).toString('base64') }]))
  const ask = (/** @type {boolean | undefined} */ consent) => agent.tool('app_run', { name: MOTION_TEMPLATE, text: 'a man', seed: 7, images, ...(consent ? { consent } : {}) })
  const had = read().length
  const without = await ask(undefined)
  fail(without.isError && /agreed/.test(without.content[0].text), `Sem a autorização: ${without.content[0].text}`)
  for (const [answer, lang] of /** @type {[string, string][]} */ ([['no', 'pt-BR'], ['yes', 'de']])) {
    await setLang(lang)
    const reply = ask(true)
    await waitFor('a pergunta na janela', `document.querySelectorAll('.agent-ask .agent-ask-photos img').length === 1 && document.querySelector('.agent-ask img').naturalWidth > 0`, 20)
    await sleep(1500)
    fail(read().length === had, 'Gerou antes de a pessoa responder.')
    fail((await js(`document.querySelectorAll('.queue-item').length`)) === 0, 'A pergunta ficou na fila, na frente dos pedidos da pessoa.')
    fail(/: 1$/m.test(await js(`document.querySelector('.agent-ask').innerText`)), 'O cartão não diz que há um vídeo que ele não mostra.')
    await app.shot(`263-agente-autorizacao-${lang}`)
    const hits = await js(`(() => { const c = document.querySelector('.agent-ask').getBoundingClientRect(); return c.top < 0 || c.bottom > innerHeight || c.right > innerWidth ? [c.top, c.bottom, c.right, innerWidth, innerHeight].join() : '' })()`)
    fail(!hits, `${lang}: a pergunta não cabe na janela: ${hits}`)
    await js(`document.querySelector('.agent-ask .row .btn:${answer === 'no' ? 'first' : 'last'}-child').click()`)
    const r = await reply
    fail(answer === 'no' ? r.isError && /allow it/.test(r.content[0].text) : !r.isError, `${lang}: ${r.content[0].text.slice(0, 300)}`)
    fail(read().length === had + (answer === 'no' ? 0 : 1), `${lang}: o Histórico tem ${read().length}, eram ${had}.`)
  }
  agent.close()
  await setLang('pt-BR')

  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await open()
    await files([photo, clip])
    await js(`document.querySelector('[data-consent]').scrollIntoView({ block: 'center' })`)
    await js(SETTLE)
    const hits = await js(SCAN)
    fail(!hits.length, `${lang}: ${hits.join(' | ')}`)
    await app.shot(`262-movimento-${lang}`)
  }
  console.log('APROVADO: copiar o movimento de um vídeo.')
} finally {
  agent?.close()
  app?.close()
  await sleep(3000)
  clean()
}
