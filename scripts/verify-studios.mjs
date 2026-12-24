// Prova dos outros studios no app real, numa pasta de dados à parte (<FRAMES_HOME>-studios, apagada no fim, com o motor e os modelos por
// atalho). Pela tela, do começo ao filme pronto: Drama curto (fala dita no plano, trilha por baixo), Clipe (uma música feita no app; o
// som de cada plano que canta e o do filme conferidos contra a música, no lugar certo e fora dele), Anúncio (a foto do produto escolhida
// do disco) e Anime. Também: Anúncio sem foto e Clipe sem música não escrevem roteiro, música curta e arquivo falso recusados com o
// motivo, foto do produto que sumiu, trocar a fala guarda o quadro, e os 8 idiomas na janela mínima.
// Uso: npm run verify:studios [-- --only drama,clip,ad,anime] [-- --ui] (--ui: só as telas e as recusas, sem filmar)
// Precisa do FLUX.2 Klein, do LTX-2.3, do Wan 2.2 5B, do ACE-Step 1.5, do Z-Image Turbo e de um modelo de texto.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const args = process.argv.slice(2)
const only = (args.includes('--only') ? args[args.indexOf('--only') + 1] : 'drama,clip,ad,anime').split(',')
const ui = args.includes('--ui')
const real = framesHome()
const home = `${real}-studios`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const clean = () => {
  for (const link of [engineLink, models]) if (existsSync(link)) unlinkSync(link) // só os atalhos: motor e modelos de verdade ficam
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const mine = path.join(home, 'meus')
const keep = path.resolve('.verify', 'studios')
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), mine, keep]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

/** O som de um arquivo pelo ffmpeg: volume a cada 10 ms, de start por seconds. @param {string} file @param {number} [start] @param {number} [seconds] */
const loud = (file, start = 0, seconds = 0) => {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(start), ...(seconds ? ['-t', String(seconds)] : []), '-i', file, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 2 ** 28 })
  return Array.from({ length: Math.floor(raw.length / 320) }, (_, i) => {
    let s = 0
    for (let k = 0; k < 160; k++) s += (raw.readInt16LE(i * 320 + k * 2) / 32768) ** 2
    return Math.sqrt(s / 160)
  })
}
/** O som inteiro, em amostras: o -ss do ffmpeg num MP3 cai alguns centésimos fora, então o trecho é cortado aqui. @param {string} file */
const samples = file => {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 2 ** 28 })
  return new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
}
/** A onda de v contra a da música a partir de um segundo: a melhor semelhança em volta (40 ms) e o atraso dela. @param {Int16Array} v @param {Int16Array} song @param {number} from */
const lined = (v, song, from) => {
  let best = { same: -1, late: 0 }
  for (let lag = -320; lag <= 320; lag += 4) {
    let [ab, aa, bb] = [0, 0, 0]
    for (let k = 800; k < v.length - 800; k += 3) {
      const [x, y] = [v[k], song[k + Math.round(from * 8000) + lag] ?? 0]
      ;(ab += x * y), (aa += x * x), (bb += y * y)
    }
    const same = ab / Math.sqrt(aa * bb || 1)
    if (same > best.same) best = { same, late: lag / 8 }
  }
  return best
}
/** Semelhança do volume de dois sons. @param {number[]} a @param {number[]} b */
const alike = (a, b) => {
  const n = Math.min(a.length, b.length)
  const [ma, mb] = [a, b].map(v => v.slice(0, n).reduce((s, x) => s + x, 0) / n)
  let [ab, aa, bb] = [0, 0, 0]
  for (let i = 0; i < n; i++) (ab += (a[i] - ma) * (b[i] - mb)), (aa += (a[i] - ma) ** 2), (bb += (b[i] - mb) ** 2)
  return ab / Math.sqrt(aa * bb || 1)
}
const probe = (/** @type {string} */ file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }))
const out = (/** @type {string} */ f) => path.join(data, 'output', f)

/** @type {any} */
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  const ready = () => waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await ready()
  const setLang = async (/** @type {string} */ lang) => {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
  }
  const click = (/** @type {string} */ sel) =>
    js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const type = (/** @type {string} */ sel, /** @type {string} */ value) =>
    js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const choose = async (/** @type {string} */ selector, /** @type {string} */ file) => {
    const { root } = await cdp('DOM.getDocument', { depth: 0 })
    const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector })
    if (!nodeId) throw new Error(`Seletor de arquivo sumiu: ${selector}`)
    await cdp('DOM.setFileInputFiles', { nodeId, files: [file] })
  }
  const refused = (/** @type {string} */ call) => js(`${call}.then(() => '', e => String(e.message))`)
  const errorText = () => js(`document.querySelector('.director .error, .studio-picker[open] [role=alert]')?.innerText ?? ''`)
  const films = () => js('window.api.films()')
  const history = () => js('window.api.history()')
  const back = async () => {
    await js(`document.querySelector('.studio-back')?.click()`)
    await sleep(500)
  }
  const toStudio = async (/** @type {string} */ key) => {
    await click('[data-studio]')
    await sleep(400)
    await back()
    await waitFor('entrada do Studio', `document.querySelectorAll('.studio-card').length === 5`, 15)
    const at = ['cinema', 'anime', 'drama', 'ad', 'clip'].indexOf(key)
    await js(`document.querySelectorAll('.studio-card')[${at}].click()`)
    await waitFor(`studio ${key}`, `!!document.querySelector('.director-start[data-kind=${key}] .studio-composer')`, 15)
  }
  const write = '.director-start .studio-write'

  await setLang('pt-BR')

  // O que as provas usam: a foto do produto, um áudio curto e um falso, e a música feita no app.
  const bottle = (await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ template: 'image_z_image_turbo_int8', prompt: 'product photo of a tall amber glass perfume bottle with a black round cap and a white label that says "LUMA", plain light gray background, sharp', format: '1:1', quality: 'draft', batch: 1, seed: 5 })})`))[0]
  const photo = path.join(mine, 'frasco luma ção.png')
  copyFileSync(out(bottle.file), photo)
  copyFileSync(out(bottle.file), path.join(keep, 'produto.png'))
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=5', path.join(mine, 'curta.wav')])
  writeFileSync(path.join(mine, 'falsa.mp3'), 'isto não é áudio')
  const song = await js(`window.api.music(crypto.randomUUID(), ${JSON.stringify({ style: 'emotional pop ballad, clear female lead vocal, piano, no intro', lyrics: '[Verse]\nCity lights are calling me home\nI leave the past on the open road\n\n[Chorus]\nSing it louder, never alone\nSing it louder, all the way home', seconds: 30, language: 'en', seed: 11 })})`)
  fail(song.kind === 'audio', 'A música da prova não saiu.')
  await js('location.reload()')
  await sleep(1200)
  await ready()

  // Telas e recusas.
  await click('[data-studio]')
  await waitFor('os 5 studios', `document.querySelectorAll('.studio-card').length === 5`, 15)
  fail(!(await js(`/Em breve/.test(document.querySelector('.page').innerText)`)), 'Nenhum studio deveria dizer "Em breve".')
  await shot('160-studios')
  await toStudio('ad')
  await type('.director-start .studio-composer textarea', 'uma manhã calma num terraço de pedra, a luz chega no frasco')
  fail(await js(`document.querySelector('${write}').disabled`), 'Anúncio sem foto do produto deveria deixar o roteiro desligado.')
  await choose('.studio-file input[type=file]', photo)
  await waitFor('foto do produto', `!!document.querySelector('[data-product] img') && !document.querySelector('${write}').disabled`, 20)
  await shot('161-anuncio')
  await toStudio('clip')
  await type('.director-start .studio-composer textarea', 'uma cantora se despede da cidade numa plataforma de trem vazia à noite')
  fail(await js(`document.querySelector('${write}').disabled`), 'Clipe sem música deveria deixar o roteiro desligado.')
  const openSong = async () => {
    await js(`[...document.querySelectorAll('.studio-composer .studio-chip, .desk-panel .studio-chip')].find(b => /Música|Trilha/.test(b.innerText)).click()`)
    await waitFor('escolha da música', `!!document.querySelector('.studio-songs[open]')`, 5)
  }
  await openSong()
  await choose('.studio-songs[open] input[type=file]', path.join(mine, 'falsa.mp3'))
  await waitFor('áudio falso recusado', `/não abre|MP3/.test(document.querySelector('.studio-songs[open] [role=alert]')?.innerText ?? '')`, 15)
  await choose('.studio-songs[open] input[type=file]', path.join(mine, 'curta.wav'))
  await waitFor('música curta recusada', `/pelo menos/.test(document.querySelector('.studio-songs[open] [role=alert]')?.innerText ?? '')`, 15)
  await click('.studio-song-list button')
  await waitFor('música escolhida', `!!document.querySelector('.studio-song-now')`, 5)
  await shot('162-clipe-musica')
  await click('.studio-song-now .btn.primary')
  await waitFor('roteiro ligado', `!document.querySelector('${write}').disabled`, 5)
  await shot('163-clipe')
  fail(/produto/.test(await refused(`window.api.directorPlan({ idea: 'x', studio: 'ad', product: 'nao-existe.png' })`)), 'Foto do produto que sumiu deveria dizer o motivo.')
  fail((await refused(`window.api.directorPlan({ idea: 'x', studio: 'clip', song: { audioFile: 'nao-existe.mp3', start: 0, title: 'x' } })`)) !== '', 'Música que sumiu deveria ser recusada.')

  // Os 8 idiomas na janela mínima: nada passa da largura.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    for (const key of ['anime', 'drama', 'ad', 'clip']) {
      await toStudio(key)
      const wide = await js(`(() => { const p = document.querySelector('.page'); return [...p.querySelectorAll('button, h1, p, strong')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.innerText.slice(0, 40)) })()`)
      fail(!wide.length, `${lang} ${key}: passou da largura: ${wide.join(' | ')}`)
    }
    if (lang === 'ru' || lang === 'ja') await shot(`164-studio-${lang}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')
  await setLang('pt-BR')

  /** O filme de um studio, da ideia ao fim, pelos botões da tela. @param {string} key @param {string} idea @param {string} seconds @param {() => Promise<void>} [before] */
  const film = async (key, idea, seconds, before) => {
    const old = (await films()).map((/** @type {any} */ f) => f.id)
    await toStudio(key)
    await before?.()
    await type('.director-start .studio-composer textarea', idea)
    await js(`[...document.querySelectorAll('.studio-composer .tabs button')].find(b => new RegExp('^${seconds}').test(b.innerText)).click()`)
    await sleep(200)
    const t0 = Date.now()
    await click(write)
    await waitFor(`roteiro ${key}`, `document.querySelectorAll('.desk-shots > li').length >= 2 || !!document.querySelector('.director .error')`, 300)
    fail(!(await errorText()), `O roteiro (${key}) falhou: ${await errorText()}`)
    await sleep(1200)
    const doc = () => films().then((/** @type {any[]} */ l) => l.find(f => !old.includes(f.id)))
    const first = await doc()
    fail(first?.plan.studio === key, `O filme deveria guardar o studio ${key}: ${first?.plan.studio}`)
    console.log(`${key}: "${first.plan.title}", ${first.plan.shots.length} planos, roteiro em ${Math.round((Date.now() - t0) / 1000)} s`)
    const steps = /** @type {[string, string, number][]} */ ([
      ['Fazer o elenco', 'Fazer o storyboard', 900],
      ['Fazer o storyboard', 'Filmar os planos', 1200],
      ['Filmar os planos', 'Montar o filme', 3600],
    ])
    for (const [now, next, wait] of steps) {
      const t = Date.now()
      await waitFor(now, `document.querySelector('.desk-next')?.innerText.includes(${JSON.stringify(now)}) && !document.querySelector('.desk-next').disabled`, 60)
      await click('.desk-next')
      await waitFor(next, `document.querySelector('.desk-next')?.innerText.includes(${JSON.stringify(next)}) && !document.querySelector('.desk-next').disabled || !!document.querySelector('.director .error')`, wait)
      fail(!(await errorText()), `${key}: ${now} falhou: ${await errorText()}`)
      console.log(`  ${now}: ${Math.round((Date.now() - t) / 1000)} s`)
      await shot(`17${['drama', 'clip', 'ad', 'anime'].indexOf(key)}-${key}-${steps.findIndex(s => s[0] === now)}`)
    }
    await sleep(900)
    return doc
  }
  const finish = async (/** @type {string} */ key, /** @type {() => Promise<any>} */ doc) => {
    await click('.desk-next')
    await waitFor(`filme ${key}`, `!!document.querySelector('video.director-film') || !!document.querySelector('.director .error')`, 600)
    fail(!(await errorText()), `${key}: a montagem falhou: ${await errorText()}`)
    await sleep(1200)
    const d = await doc()
    const info = probe(out(d.film))
    const total = d.plan.shots.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.seconds, 0)
    // O Anime e o Drama montados com cortes (motor com os nós) ficam mais curtos; a montagem em si é da verify:montage.
    const cut = (await history()).find((/** @type {any} */ e) => e.file === d.film)?.cuts !== undefined
    fail(cut ? Number(info.format.duration) < total : Math.abs(Number(info.format.duration) - total) < 0.6, `${key}: o filme tem ${info.format.duration} s e os planos somam ${total}.`)
    copyFileSync(out(d.film), path.join(keep, `${key}.mp4`))
    writeFileSync(path.join(keep, `${key}.json`), JSON.stringify(d, null, 1))
    d.frames.forEach((/** @type {string} */ f, /** @type {number} */ i) => copyFileSync(out(f), path.join(keep, `${key}-${i}.png`)))
    await shot(`17${['drama', 'clip', 'ad', 'anime'].indexOf(key)}-${key}-filme`)
    console.log(`  ${key}.mp4: ${Number(info.format.duration).toFixed(2)} s, ${info.streams.map((/** @type {any} */ s) => s.codec_name).join('+')}`)
    return { d, sound: info.streams.some((/** @type {any} */ s) => s.codec_type === 'audio') }
  }

  if (!ui && only.includes('drama')) {
    const doc = await film('drama', 'Helena descobre que a melhor amiga vai casar com o ex-marido dela', '15')
    // Trocar só a fala: o quadro fica, o vídeo sai e é refeito.
    const was = await doc()
    const at = was.plan.shots.findIndex((/** @type {any} */ s) => s.line)
    fail(at >= 0, 'O drama deveria ter fala.')
    await js(`document.querySelectorAll('.desk-card')[${at}].click()`)
    await waitFor('campo da fala', `!!document.querySelector('.desk-line textarea')`, 5)
    await type('.desk-line textarea', 'Você mentiu para mim.')
    await sleep(1200)
    const now = await doc()
    fail(now.frames[at] === was.frames[at] && !now.clips[at] && now.plan.shots[at].line.text === 'Você mentiu para mim.', 'Trocar a fala deveria guardar o quadro e tirar só o vídeo.')
    await shot('170-drama-fala')
    await waitFor('filmar de novo', `document.querySelector('.desk-next')?.innerText.includes('Filmar os planos') && !document.querySelector('.desk-next').disabled`, 20)
    await click('.desk-next')
    await waitFor('refilmado', `document.querySelector('.desk-next')?.innerText.includes('Montar o filme') && !document.querySelector('.desk-next').disabled || !!document.querySelector('.director .error')`, 900)
    fail(!(await errorText()), await errorText())
    await sleep(900)
    const { d, sound } = await finish('drama', doc)
    fail(sound, 'O drama saiu sem som.')
    d.clips.forEach((/** @type {string} */ c, /** @type {number} */ i) => {
      const v = loud(out(c))
      const peak = Math.max(...v)
      if (d.plan.shots[i].line) fail(peak > 0.02, `O plano ${i + 1} tem fala e saiu mudo.`)
      copyFileSync(out(c), path.join(keep, `drama-${i}.mp4`))
    })
    // A trilha entra baixa por baixo das vozes: as falas continuam no lugar.
    const bare = await js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: d.id, title: d.plan.title, clips: d.clips, studio: 'drama' })})`)
    const voices = loud(out(bare.file))
    const mixed = await js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: d.id, title: d.plan.title, clips: d.clips, studio: 'drama', song: { title: 's', audioFile: song.file, start: 0 } })})`)
    copyFileSync(out(mixed.file), path.join(keep, 'drama-trilha.mp4'))
    const both = loud(out(mixed.file))
    const same = alike(voices, both)
    fail(same > 0.8 && same < 0.99999, `A trilha deveria entrar baixa, com as vozes no lugar: ${same.toFixed(3)}`)
    console.log(`  trilha por baixo: vozes iguais em ${same.toFixed(3)}`)
    await back()
  }

  if (!ui && only.includes('clip')) {
    const doc = await film('clip', 'uma cantora se despede da cidade numa plataforma de trem vazia à noite', '15', async () => {
      await openSong()
      await click('.studio-song-list button')
      await waitFor('música escolhida', `!!document.querySelector('.studio-song-now input[type=range]')`, 5)
      await js(`(() => { const e = document.querySelector('.studio-song-now input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '3'); e.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      await sleep(200)
      await click('.studio-song-now .btn.primary')
    })
    const { d, sound } = await finish('clip', doc)
    fail(sound, 'O clipe saiu sem som.')
    fail(d.song.start === 3 && d.plan.shots.some((/** @type {any} */ s) => s.sings), 'O clipe deveria começar em 3 s da música e ter quem canta.')
    // Cada plano leva o trecho dele, e o filme a música inteira: igual no lugar certo, diferente 1,7 s fora dele.
    const whole = samples(out(song.file))
    let from = d.song.start
    d.clips.forEach((/** @type {string} */ c, /** @type {number} */ i) => {
      const s = d.plan.shots[i].seconds
      copyFileSync(out(c), path.join(keep, `clip-${i}.mp4`))
      const v = samples(out(c))
      const [right, wrong] = [lined(v, whole, from), lined(v, whole, from + 1.7)]
      console.log(`  plano ${i + 1}: som ${right.same.toFixed(3)} no lugar (atraso ${right.late} ms), ${wrong.same.toFixed(3)} fora`)
      fail(right.same > 0.95 && Math.abs(right.late) <= 10 && wrong.same < 0.6, `Plano ${i + 1}: o som não é o trecho dele.`)
      const frames = Number(probe(out(c)).streams.find((/** @type {any} */ x) => x.codec_type === 'video').nb_frames)
      fail(frames === s * 24, `Plano ${i + 1}: ${frames} quadros para ${s} s (a boca atrasaria ao longo do filme).`)
      copyFileSync(out(c), path.join(keep, `clip-${i}.mp4`))
      from += s
    })
    const all = loud(out(d.film))
    const [right, wrong] = [alike(all, loud(out(song.file), 3, all.length / 100)), alike(all, loud(out(song.file), 4.7, all.length / 100))]
    fail(right > 0.9 && right > wrong + 0.2, `O som do clipe não é a música (${right.toFixed(2)} certo, ${wrong.toFixed(2)} fora).`)
    console.log(`  música no filme: ${right.toFixed(3)} no lugar, ${wrong.toFixed(3)} fora`)
    await back()
  }

  if (!ui && only.includes('ad')) {
    const doc = await film('ad', 'uma manhã calma num terraço de pedra, a luz chega no frasco', '10', async () => {
      await choose('.studio-file input[type=file]', photo)
      await waitFor('foto do produto', `!!document.querySelector('[data-product] img')`, 20)
    })
    const { d, sound } = await finish('ad', doc)
    console.log(`  produto: ${d.plan.product}`)
    fail(d.plan.product && d.product && !sound, 'O anúncio deveria guardar a foto e a descrição do produto, e sair sem som.')
    // Com trilha escolhida, o filme sem som ganha a música.
    const scored = await js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: d.id, title: d.plan.title, clips: d.clips, studio: 'ad', song: { title: 's', audioFile: song.file, start: 2 } })})`)
    const v = loud(out(scored.file))
    fail(alike(v, loud(out(song.file), 2, v.length / 100)) > 0.9, 'A trilha do anúncio não é a música escolhida.')
    await back()
  }

  if (!ui && only.includes('anime')) {
    const doc = await film('anime', 'uma garota de cabelo prateado corre pelos telhados para pegar o último trem voador', '10')
    await finish('anime', doc)
    await back()
  }
  fail((await history()).length > 0, 'O Histórico sumiu.')
  console.log('verify:studios: APROVADO')
} catch (err) {
  console.error('verify:studios: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha-studios').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  await sleep(1500)
  clean()
}
