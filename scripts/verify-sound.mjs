// Prova da página Som no app real, numa pasta de dados à parte (<FRAMES_HOME>-sound, apagada no fim, com o motor e os modelos por
// atalho). Pela tela: música com letra em português, tocar e avançar, filtro e pasta de áudio, a música numa foto que canta, um áudio do
// PC com o trecho escolhido, cancelar, e os 8 idiomas na janela mínima. O som do vídeo é lido de volta e comparado com o original no
// lugar certo e fora dele. Arquivo falso, áudio curto, música apagada e pedido torto são recusados com o motivo.
// Uso: npm run verify:sound   (precisa do LTX-2.3, do ACE-Step 1.5 e do Z-Image Turbo)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { audioType } from '../src/engine/music.mjs'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const real = framesHome()
const home = `${real}-sound`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const clean = () => {
  for (const link of [engineLink, models]) if (existsSync(link)) unlinkSync(link) // só os atalhos: motor e modelos de verdade ficam
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const mine = path.join(home, 'meus')
const library = path.join(home, 'resultados')
mkdirSync('.verify', { recursive: true })
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), mine]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: library })

/** @type {any} */
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const nav = async (/** @type {string} */ icon) => {
    await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Item da lateral sumiu: ${icon}'); b.click() })()`)
    await sleep(500)
  }
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const type = (/** @type {string} */ sel, /** @type {string | number} */ value) =>
    js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(String(value))}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  /** Escolhe um arquivo do disco no campo n da página, como a janela do Windows faria. @param {number} n @param {string} file */
  const choose = async (n, file) => {
    const { root } = await cdp('DOM.getDocument', { depth: 0 })
    const { nodeIds } = await cdp('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '.page.sound input[type=file]' })
    if (!nodeIds[n]) throw new Error(`Seletor de arquivo sumiu: ${n}`)
    await cdp('DOM.setFileInputFiles', { nodeId: nodeIds[n], files: [file] })
  }
  const history = () => js('window.api.history()')
  const refused = (/** @type {string} */ call) => js(`${call}.then(() => '', e => String(e.message))`)
  const alertIs = (/** @type {RegExp} */ re, /** @type {string} */ what) => waitFor(what, `${re}.test(document.querySelector('.page.sound [role=alert]')?.innerText ?? '')`, 20)
  // Leitura de um som pela própria página: duração, volume e a comparação de dois sons pelo desenho do volume a cada 10 ms.
  const HEARD = `async src => {
    const a = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await (await fetch(src)).arrayBuffer())
    const d = a.getChannelData(0), n = Math.floor(d.length / 160)
    return { seconds: a.duration, env: Array.from({ length: n }, (_, i) => { let s = 0; for (let k = 0; k < 160; k++) s += d[i * 160 + k] ** 2; return Math.sqrt(s / 160) }) }
  }`
  /** @param {string} file @returns {Promise<{ seconds: number, env: number[] }>} */
  const heard = file => js(`(${HEARD})('frames://output/${encodeURIComponent(file)}')`)
  /** Semelhança do volume de dois sons, com b começando em from. @param {number[]} a @param {number[]} b @param {number} from em passos de 10 ms */
  const alike = (a, b, from) => {
    const p = a.map((v, i) => [v, b[i + from]]).filter(x => x[1] !== undefined)
    const m = [0, 1].map(k => p.reduce((s, x) => s + x[k], 0) / p.length)
    let [ab, aa, bb] = [0, 0, 0]
    for (const [x, y] of p) (ab += (x - m[0]) * (y - m[1])), (aa += (x - m[0]) ** 2), (bb += (y - m[1]) ** 2)
    return ab / Math.sqrt(aa * bb)
  }

  await setLang('pt-BR')

  // Música com letra em português.
  await nav('sound')
  await shot('150-som-vazio')
  // A página fica no centro da área de trabalho, como o Studio e o Carrossel: nada de começar no canto.
  for (const [width, height] of [[1120, 700], [1910, 1000], [2560, 1300]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await sleep(400)
    const off = await js(`(() => { const w = document.querySelector('.work'), mid = w.getBoundingClientRect().left + w.clientWidth / 2; return ['.studio-hero h1', '.studio-composer'].map(s => { const r = document.querySelector('.page.sound ' + s).getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - mid) }) })()`)
    fail(off.every((/** @type {number} */ o) => o < 2), `Fora do centro em ${width}x${height}: ${off}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(300)
  await click('[data-sound-tab=music]')
  await waitFor('botão da música', `!!document.querySelector('[data-sound-go]')`, 30)
  fail(await js(`document.querySelector('[data-sound-go]').disabled`), 'Fazer música sem estilo deveria ficar desligado.')
  await type('[data-style]', 'bossa nova calma, violão de nylon, voz feminina suave')
  await type('[data-lyrics]', '[Verse]\nO barco vai no rio\nA lua vem atrás\n\n[Chorus]\nEu canto pra você\nE peço um pouco mais')
  await type('[data-seconds]', 20)
  await sleep(200)
  await click('[data-sound-go]')
  await waitFor('música na fila', `!!document.querySelector('[data-sound-run]')`, 20)
  await shot('151-som-fazendo')
  await waitFor('música pronta', `!!document.querySelector('[data-sound-result] [data-player]')`, 400)
  const [song] = await history()
  fail(song.kind === 'audio' && song.lyrics?.includes('O barco') && song.english && /bossa/i.test(song.english) && song.duration === 20 && song.model.startsWith('ACE-Step'), `Entrada da música: ${JSON.stringify({ ...song, graph: 0 })}`)
  fail(audioType(readFileSync(path.join(data, 'output', song.file))) === 'mp3', 'A música não saiu em MP3.')
  const sung = await heard(song.file)
  fail(Math.abs(sung.seconds - 20) < 0.3 && sung.env.filter(v => v > 0.01).length > sung.env.length / 2, `Música curta ou muda: ${sung.seconds} s`)
  await sleep(1000)
  await shot('152-som-musica')
  // Tocar e avançar: a posição fica onde a pessoa pôs.
  await click('.player .btn.round')
  await waitFor('tocando', `document.querySelector('.player audio').currentTime > 0.3`, 10)
  await type('.player input[type=range]', 12)
  await sleep(700)
  const at = await js(`document.querySelector('.player audio').currentTime`)
  fail(at > 11.9 && at < 14, `Avançar voltou para outro ponto: ${at}`)
  await click('.player .btn.round')
  const copies = readdirSync(library, { recursive: true }).map(String)
  fail(copies.some(f => /Áudio.*\.mp3$/.test(f)), `Faltou a cópia na pasta de áudio: ${copies}`)

  // Histórico: filtro de áudio, e a música abre na página Som.
  await nav('history')
  await waitFor('miniatura da música', `!!document.querySelector('.page.gallery .thumb-audio')`, 20)
  await shot('153-som-historico')
  await js(`document.querySelector('.page.gallery .tiles button:has(.thumb-audio)').click()`)
  await waitFor('música aberta', `document.querySelector('.page.sound')?.dataset.sound === 'music' && !!document.querySelector('[data-player]')`, 20)

  // A foto que canta a música.
  const face = (await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ template: 'image_z_image_turbo_int8', prompt: 'a woman with short dark hair looking at the camera, head and shoulders, mouth closed, plain studio background, photo', format: '4:5', quality: 'draft', batch: 1, seed: 5 })})`))[0]
  const photo = path.join(mine, 'pessoa ção.png')
  writeFileSync(photo, readFileSync(path.join(data, 'output', face.file)))
  await click('[data-use-song]')
  await waitFor('música no pedido', `document.querySelector('.page.sound').dataset.sound === 'talk' && !!document.querySelector('.sound-audio .wave')`, 20)
  fail(await js(`document.querySelector('[data-sound-go]').disabled`), 'Sem foto, fazer o vídeo deveria ficar desligado.')
  await choose(0, photo)
  await waitFor('foto na tela', `!!document.querySelector('.sound-photo img')?.naturalWidth`, 20)
  await sleep(200)
  fail(await js(`document.querySelector('[data-sound-go]').disabled`), 'Sem a autorização de quem aparece, fazer o vídeo deveria ficar desligado.')
  await click('[data-consent] input')
  await type('[data-length]', 3)
  await type('[data-start]', 8)
  await click('[data-quality=draft]')
  await click('[data-format="1:1"]')
  await type('[data-scene]', 'uma cantora num palco pequeno, luzes quentes')
  await sleep(200)
  await shot('154-som-foto')
  await click('[data-sound-go]')
  await waitFor('vídeo pronto', `!!document.querySelector('[data-sound-result] video')`, 600)
  const [clip] = await history()
  fail(clip.kind === 'video' && clip.tool === 'speak' && clip.width === 640 && clip.height === 640 && Math.abs(clip.duration - 3) < 0.2 && /stage/i.test(clip.english ?? ''), `Entrada do vídeo: ${JSON.stringify({ ...clip, graph: 0 })}`)
  const said = await heard(clip.file)
  const [right, wrong] = [alike(said.env, sung.env, 800), Math.max(...[300, 500, 1200, 1500].map(o => alike(said.env, sung.env, o)))]
  console.log(`som do vídeo contra a música: no lugar ${right.toFixed(2)}, fora ${wrong.toFixed(2)}`)
  fail(right > 0.9 && right > wrong + 0.2, 'O som do vídeo não é o trecho escolhido, no lugar.')
  await waitFor('vídeo com imagem', `document.querySelector('[data-sound-result] video').videoWidth === 640`, 20)
  await sleep(500)
  await shot('155-som-video')

  // Áudio do PC: falso, curto demais e certo; cancelar no meio não deixa nada no Histórico.
  writeFileSync(path.join(mine, 'falso.mp3'), 'ID3 isto não é música')
  await choose(1, path.join(mine, 'falso.mp3'))
  await alertIs(/não abre/, 'recusa do áudio falso')
  const wav = (/** @type {number} */ s) => {
    const n = Math.round(s * 16000)
    const b = Buffer.alloc(44 + n * 2)
    b.write('RIFF', 0, 'latin1'), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8, 'latin1'), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22)
    b.writeUInt32LE(16000, 24), b.writeUInt32LE(32000, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34), b.write('data', 36, 'latin1'), b.writeUInt32LE(n * 2, 40)
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i / 9) * Math.max(0, Math.sin(i / 2900))), 44 + i * 2)
    return b
  }
  writeFileSync(path.join(mine, 'curto.wav'), wav(0.4))
  await choose(1, path.join(mine, 'curto.wav'))
  await alertIs(/menos de 1 segundo/, 'recusa do áudio curto')
  writeFileSync(path.join(mine, 'fala minha.wav'), wav(4))
  await choose(1, path.join(mine, 'fala minha.wav'))
  await waitFor('áudio do PC', `/fala minha/.test(document.querySelector('.sound-name')?.innerText ?? '') && !document.querySelector('.page.sound [role=alert]')`, 20)
  const before = (await history()).length
  await click('[data-sound-go]')
  await waitFor('passo do vídeo', `!!document.querySelector('[data-sound-run]')`, 20)
  await sleep(4000)
  await click('[data-sound-run] .btn')
  await waitFor('cancelado', `!document.querySelector('[data-sound-run]')`, 30)
  fail((await history()).length === before, 'O vídeo cancelado entrou no Histórico.')

  // Pedidos tortos direto na ação.
  const ask = (/** @type {any} */ more) => refused(`window.api.speak(crypto.randomUUID(), ${JSON.stringify({ file: face.file, start: 0, seconds: 2, prompt: '', format: '1:1', quality: 'draft', ...more })})`)
  for (const [what, more, re] of /** @type {[string, any, RegExp][]} */ ([
    ['sem áudio', {}, /Escolha o áudio/],
    ['áudio de fora da pasta', { audioName: '../../frames-history.json' }, /Escolha o áudio/],
    ['imagem no lugar da música', { audioFile: face.file }, /não está mais no histórico/],
    ['música no lugar da foto', { file: song.file, audioFile: song.file }, /./],
  ])) {
    const why = await ask(more)
    fail(re.test(why), `Deveria recusar ${what}: "${why}"`)
  }
  fail(/estilo/.test(await refused(`window.api.music(crypto.randomUUID(), { style: '  ', lyrics: '', seconds: 10 })`)), 'Música sem estilo deveria ser recusada.')
  fail(await refused(`window.api.uploadAudio(new Uint8Array([1,2,3,4]))`), 'Bytes que não são áudio deveriam ser recusados.')
  // Instrumental, e a música apagada não serve mais.
  const plain = await js(`window.api.music(crypto.randomUUID(), { style: 'solo piano ballad, slow', lyrics: '', seconds: 10 })`)
  fail(!plain.lyrics && plain.duration === 10, 'O instrumental saiu com letra ou com outra duração.')
  rmSync(path.join(data, 'output', plain.file))
  fail(/não está mais no histórico/.test(await ask({ audioFile: plain.file })), 'A música apagada do disco deveria ser recusada.')

  // Os 8 idiomas na janela mínima, nas duas abas.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('sound')
    for (const tab of ['talk', 'music']) {
      await click(`[data-sound-tab=${tab}]`)
      await waitFor('botão', `!!document.querySelector('[data-sound-go]')`, 30)
      await sleep(250)
      const bad = await js(`(() => {
        const box = document.querySelector('.sound-card'), edge = box.getBoundingClientRect().right - 10
        return [...box.querySelectorAll('*')].filter(e => !e.closest('svg') && e.type !== 'file' && e.getBoundingClientRect().right > edge + 1).map(e => 'passou: ' + e.className + ' ' + e.innerText?.slice(0, 30))
          .concat([...document.querySelectorAll('.page.sound .btn, .page.sound .tabs button, .nav-label')].filter(e => (!e.matches('.studio-write') && e.getBoundingClientRect().height > (e.matches('[data-batch-pick]') ? 54 : 46)) || e.scrollWidth > e.clientWidth + 1).map(e => 'apertado: ' + e.innerText))
      })()`)
      fail(!bad.length, `${lang}, ${tab}: ${bad.join(' | ')}`)
      if (['pt-BR', 'de', 'ja', 'ru'].includes(lang)) await shot(`156-som-${tab}-${lang}`)
    }
  }
  console.log('APROVADO: som.')
} catch (err) {
  await app?.shot('159-som-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  await sleep(4000)
  clean()
}
