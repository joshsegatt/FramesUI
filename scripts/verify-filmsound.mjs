// Prova do som do Anime (src/engine/filmsound.mjs) no app real, numa pasta de dados à parte (<FRAMES_HOME>-filmsound, apagada no fim), com
// lutas já filmadas: a pasta <plans>/<luta> traz doc.json e planos/, como o verify:montage guarda em .verify/montage/luta. Nada é filmado.
// Em cada uma: a escolha na tela, o som detalhado e o rápido, sem música, a mesma montagem com o mesmo som, outra tentativa, trilha da
// pessoa, cancelar no meio, e o PC sem os modelos. Os filmes ficam em .verify/filmsound: quem diz se o som é bom é quem ouve.
// Uso: npm run verify:filmsound [-- --plans <pasta>] [-- --only <luta,luta>] [-- --quick|--fast|--ui] (--quick: só o rápido e o detalhado de cada luta; --fast: sem o detalhado, que é o mais lento; --ui: só as telas e o PC sem modelo)
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ENGINES, enginePaths, engineVersion, framesHome } from '../src/engine/install.mjs'
import { FILM_SOUND_FILES } from '../src/engine/filmsound.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const args = process.argv.slice(2)
const arg = (/** @type {string} */ k, /** @type {string} */ d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d)
const plans = path.resolve(arg('--plans', path.join('.verify', 'montage')))
const quick = args.includes('--quick')
/** Sem repetir o detalhado, o mais lento. */
const fastOnly = args.includes('--fast')
const ui = args.includes('--ui')
const names = arg('--only', readdirSync(plans).filter(d => existsSync(path.join(plans, d, 'doc.json')) && JSON.parse(readFileSync(path.join(plans, d, 'doc.json'), 'utf8')).doc.plan.studio === 'anime').join(',')).split(',').filter(Boolean)
fail(names.length, `Nenhuma luta guardada em ${plans}: rode o verify:montage uma vez sem --cuts.`)
const real = framesHome()
const home = `${real}-filmsound`
const { data, engine } = enginePaths(home, 'frames')
const from = enginePaths(real, 'frames')
const models = path.join(data, 'models')
/** Uma pasta de modelos por atalho, para uma delas poder faltar. */
const kinds = readdirSync(path.join(from.data, 'models'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
const links = [path.join(engine, '.venv'), ...kinds.map(k => path.join(models, k))]
const clean = () => {
  for (const l of links) if (existsSync(l)) unlinkSync(l)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const has = engineVersion(from.engine, 'frames')
fail(has === ENGINES.frames.tag, `O motor em ${from.engine} é ${has}, e o app pede ${ENGINES.frames.tag}.`)
clean()
const keep = path.resolve('.verify', 'filmsound')
for (const d of ['output', 'input', 'films', 'models']) mkdirSync(path.join(data, d), { recursive: true })
mkdirSync(keep, { recursive: true })
cpSync(from.engine, engine, { recursive: true, filter: f => !/[\\/](\.venv|\.git|__pycache__)$/.test(f) })
symlinkSync(path.join(from.engine, '.venv'), links[0], 'junction')
for (const k of kinds) symlinkSync(path.join(from.data, 'models', k), path.join(models, k), 'junction')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: 'frames', FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
const out = (/** @type {string} */ f) => path.join(data, 'output', f)

// Os planos de lutas diferentes têm o mesmo nome de arquivo: cada uma ganha o seu.
/** @type {any[]} */
const history = []
for (const name of names) {
  const dir = path.join(plans, name)
  let text = readFileSync(path.join(dir, 'doc.json'), 'utf8')
  for (const e of JSON.parse(text).entries) {
    text = text.replaceAll(`"${e.file}"`, `"${name}_${e.file}"`)
    copyFileSync(path.join(dir, 'planos', e.file), out(`${name}_${e.file}`))
  }
  const { doc, entries } = JSON.parse(text)
  history.push(...entries)
  writeFileSync(path.join(data, 'films', `${doc.id}.json`), JSON.stringify({ ...doc, plan: { ...doc.plan, title: `Luta ${name}` }, cut: {}, film: ui ? doc.clips[doc.plan.shots[0].id] ?? Object.values(doc.clips)[0] : undefined, at: Date.now() }))
}
writeFileSync(path.join(data, 'frames-history.json'), JSON.stringify(history))

const ff = (/** @type {string[]} */ a) => execFileSync('ffmpeg', ['-v', 'error', ...a], { maxBuffer: 2 ** 29 })
const seconds = (/** @type {string} */ f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }))
const md5 = (/** @type {string} */ f, /** @type {string} */ s) => ff(['-i', f, '-map', s, '-f', 'md5', '-']).toString().trim()
/**
 * Quanto um som difere do outro, em dB. A placa arredonda diferente conforme a ordem em que os modelos carregam, então o mesmo pedido nunca é
 * igual bit a bit: em 2026-12-28 deu -37 dB, inaudível, e dois sons diferentes deram 0. @param {string} a @param {string} b
 */
const apart = (a, b) => {
  const [x, y] = [a, b].map(f => ff(['-i', f, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-']))
  let [d, p] = [0, 1]
  for (let i = 0; i + 1 < Math.min(x.length, y.length); i += 2) {
    d += (x.readInt16LE(i) - y.readInt16LE(i)) ** 2
    p += x.readInt16LE(i) ** 2
  }
  return 10 * Math.log10(Math.max(1, d) / p)
}
const SAME = -25
const OTHER = -10
/** O volume a cada 20 ms. @param {string} f */
const loud = f => {
  const raw = ff(['-i', f, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'])
  return Array.from({ length: Math.floor(raw.length / 640) }, (_, i) => {
    let s = 0
    for (let k = 0; k < 320; k++) s += (raw.readInt16LE(i * 640 + k * 2) / 32768) ** 2
    return Math.sqrt(s / 320)
  })
}
/** @type {any} */
let app
const open = async () => {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await app.js(`window.api.setLang('pt-BR')`)
  await app.js('location.reload()')
  await sleep(1500)
  await app.waitFor('app em português', `!!document.querySelector(".foot .ready") && document.documentElement.lang === 'pt-BR'`, 60)
}
try {
  await open()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const historyNow = () => js('window.api.history()')
  const errorText = () => js(`document.querySelector('.director .error')?.innerText ?? ''`)
  const inputs = () => readdirSync(path.join(data, 'input')).filter(n => n.startsWith('frames_som'))
  const film = async (/** @type {string} */ name) => {
    await click('[data-studio]')
    await sleep(500)
    await js(`document.querySelector('.studio-back')?.click()`)
    await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes('Luta ${name}'))`, 20)
    await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes('Luta ${name}')).click()`)
    await waitFor('mesa', `!!document.querySelector('.desk-next')`, 15)
    await click('.desk-total')
    await waitFor('painel do filme', `!!document.querySelector('.desk-cut')`, 10)
  }
  const way = async (/** @type {number} */ i) => {
    await click('.desk-total')
    await waitFor('escolha do som', `!!document.querySelector('.desk-sound')`, 15)
    await js(`document.querySelectorAll('.desk-sound .tabs button')[${i}].click()`)
    await sleep(500)
  }
  /** Monta pelo botão e devolve a entrada. @param {string} name */
  const assemble = async name => {
    const old = new Set((await historyNow()).map((/** @type {any} */ e) => e.file))
    await waitFor('montar ligado', `/Montar/.test(document.querySelector('.desk-next')?.innerText ?? '') && !document.querySelector('.desk-next').disabled`, 60)
    const t = Date.now()
    await click('.desk-next')
    await sleep(500)
    await waitFor('filme pronto', `(!!document.querySelector('video.director-film') && !document.querySelector('.desk-next').disabled) || !!document.querySelector('.director .error')`, 1800)
    fail(!(await errorText()), `${name} falhou: ${await errorText()}`)
    const e = (await historyNow()).find((/** @type {any} */ x) => !old.has(x.file))
    fail(e, `${name}: o filme não entrou no Histórico.`)
    copyFileSync(out(e.file), path.join(keep, `${name}.mp4`))
    fail(!inputs().length, `${name}: sobrou o som na pasta de entrada: ${inputs()}`)
    fail(Math.abs(seconds(out(e.file)) - e.duration) < 0.15, `${name}: ${e.duration} s no Histórico e ${seconds(out(e.file))} no arquivo.`)
    console.log(`  ${name}: ${e.duration} s de filme, som ${e.sound ?? 'simples'}, ${Math.round((Date.now() - t) / 1000)} s de espera (${e.seconds} no Histórico)`)
    await sleep(900)
    return { e, file: out(e.file) }
  }
  /** O volume, o silêncio e o golpe maior. @param {{ file: string }} a @param {string} name */
  const heard = (a, name) => {
    const v = loud(a.file)
    fail(Math.max(...v) > 0.2 && Math.max(...v) < 0.95, `${name}: o volume máximo é ${Math.max(...v)}.`)
    fail(v.filter(x => x > 0.005).length > v.length * 0.9, `${name}: tem silêncio demais.`)
    // O golpe maior sai do quieto: na primeira versão o volume passava e a pancada sumia no estrondo de antes dela.
    const mean = (/** @type {number[]} */ x) => Math.sqrt(x.reduce((n, y) => n + y * y, 0) / x.length)
    const jump = Math.max(...v.slice(0, -15).map((_, i) => (i < 5 ? 0 : 20 * Math.log10(mean(v.slice(i, i + 10)) / Math.max(1e-4, mean(v.slice(i - 5, i)))))))
    fail(jump > 15, `${name}: o golpe maior só sobe ${jump.toFixed(1)} dB.`)
  }

  for (const name of ui ? [] : names) {
    await film(name)
    await waitFor('escolha do som', `document.querySelector('.desk-sound')?.dataset.sound === 'fast'`, 20)
    if (name === names[0]) await app.shot('200-som-painel')
    const fast = await assemble(`${name}-rapido`)
    fail(fast.e.sound === 'fast', 'Sem escolher nada, o som deveria ser o rápido.')
    heard(fast, name)
    if (!fastOnly) {
      await way(0)
      fail(!(await js(`!!document.querySelector('video.director-film')`)), 'Trocar o som deveria tirar o filme de antes.')
      const full = await assemble(`${name}-detalhado`)
      fail(full.e.sound === 'best', 'O som detalhado não foi usado.')
      heard(full, name)
      fail(md5(full.file, '0:v') === md5(fast.file, '0:v') && apart(full.file, fast.file) > OTHER, 'O som deveria mudar, e a imagem não.')
    }
    if (quick || name !== names[0]) continue

    // O resto, uma vez, no som rápido.
    await way(1)
    const again = await assemble(`${name}-de-novo`)
    fail(apart(again.file, fast.file) < SAME, `A mesma montagem deu outro som: ${apart(again.file, fast.file).toFixed(1)} dB.`)
    await click('.desk-total')
    await waitFor('tentar outro', `!!document.querySelector('.desk-another')`, 10)
    await click('.desk-another')
    await sleep(500)
    const other = await assemble(`${name}-outro`)
    fail(apart(other.file, fast.file) > OTHER, 'Outra tentativa deu o mesmo som.')
    await click('.desk-total')
    await click('.desk-sound input[type=checkbox]')
    await sleep(500)
    const bare = await assemble(`${name}-sem-musica`)
    fail(apart(bare.file, other.file) > OTHER, 'Sem música deveria soar diferente.')
    await way(2)
    fail(!(await js(`!!document.querySelector('.desk-sound input, .desk-another')`)), 'O som simples não tem música nem outra tentativa.')
    const plain = await assemble(`${name}-simples`)
    fail(plain.e.sound === undefined, 'O som simples não deveria usar modelo.')

    // Cancelar no meio, e o pedido que a tela não faria.
    const doc = (await js('window.api.films()')).find((/** @type {any} */ d) => d.plan.title === `Luta ${name}`)
    const ask = (/** @type {any} */ cut, /** @type {any} */ more = {}) => JSON.stringify({ film: doc.id, title: 'x', clips: doc.clips, studio: 'anime', cut: { plan: doc.plan, captions: [], ...cut }, ...more })
    const count = (await historyNow()).length
    const stop = await js(`(async () => { const id = crypto.randomUUID(); const p = window.api.directorFilm(id, ${ask({ sound: 'best', take: 77 })}).then(() => 'pronto', e => String(e.message)); await new Promise(r => setTimeout(r, 25000)); await window.api.cancel(id); return p })()`)
    fail(/cancel/i.test(stop), `Cancelar no meio respondeu: ${stop}`)
    await sleep(3000)
    fail((await historyNow()).length === count && !inputs().length, 'O filme cancelado deixou coisa para trás.')
    // Uma trilha da pessoa, em MP3 e mais curta que o filme.
    ff(['-y', '-f', 'lavfi', '-i', 'sine=frequency=3000:duration=6', '-b:a', '128k', path.join(data, 'input', 'trilha.mp3')])
    const song = await js(`window.api.directorFilm(crypto.randomUUID(), ${ask({ sound: 'fast' }, { song: { title: 't', audioName: 'trilha.mp3', start: 0, length: 6 } })})`)
    copyFileSync(out(song.file), path.join(keep, `${name}-trilha.mp4`))
    const pitch = (/** @type {number} */ a) => Math.max(...(() => { const raw = ff(['-ss', String(a), '-t', '1', '-i', out(song.file), '-vn', '-ac', '1', '-ar', '16000', '-af', 'bandpass=f=3000:width_type=h:w=40,bandpass=f=3000:width_type=h:w=40', '-f', 's16le', '-']); return Array.from({ length: raw.length / 2 }, (_, i) => Math.abs(raw.readInt16LE(i * 2)) / 32768) })())
    fail(pitch(2) > pitch(8) * 3, `A trilha da pessoa não está no filme: ${pitch(2)} e ${pitch(8)}.`)
    console.log(`  trilha em MP3: ${pitch(2).toFixed(3)} onde ela toca, ${pitch(8).toFixed(3)} depois dela`)
  }

  // Os 8 idiomas na janela mínima.
  const { cdp } = app
  await cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
    await film(names[0])
    await waitFor('escolha do som', `!!document.querySelector('.desk-sound')`, 15)
    const wide = await js(`(() => { const r = document.querySelector('.desk-panel').getBoundingClientRect(); return [...document.querySelectorAll('.desk-sound *')].filter(e => { const b = e.getBoundingClientRect(); return b.right > r.right + 1 || (e.tagName === 'BUTTON' && (e.scrollWidth > e.clientWidth + 1 || b.height > 48)) }).map(e => e.innerText.slice(0, 40) + ' ' + [e.scrollWidth, e.clientWidth, Math.round(e.getBoundingClientRect().height)]) })()`)
    fail(!wide.length, `${lang}: cortado: ${wide.join(' | ')}`)
    await js(`document.querySelector('.desk-sound').scrollIntoView({ block: 'center' })`)
    await sleep(200)
    if (['ru', 'de', 'ja'].includes(lang)) await app.shot(`201-som-${lang}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')

  // O PC sem um dos modelos: o convite para baixar, e a montagem com o som simples, mesmo do filme que pedia o detalhado.
  await app.close()
  await sleep(2500)
  const away = path.join(models, 'loras')
  unlinkSync(away)
  mkdirSync(away)
  await open()
  await film(names[0])
  await waitFor('falta o modelo', `document.querySelector('.desk-sound [data-needs="film:sound"]')?.innerText.includes('GB')`, 20)
  await app.shot('202-som-falta')
  fail((await js(`[...document.querySelectorAll('.desk-sound .tabs button')].map(b => b.disabled).join()`)) === 'true,true,false', 'Sem o modelo, só o som simples deveria estar ligado.')
  const doc = (await js('window.api.films()')).find((/** @type {any} */ d) => d.plan.title === `Luta ${names[0]}`)
  // O filme que veio de outro PC com "detalhado" escolhido também monta aqui, com o som que a tela mostra.
  const simple = await js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: doc.id, title: 'x', clips: doc.clips, studio: 'anime', cut: { plan: doc.plan, captions: [], sound: 'best' } })})`)
  fail(simple.sound === undefined && simple.cuts > 0, `Sem o modelo, o filme saiu com o som ${simple.sound}.`)
  fail(FILM_SOUND_FILES.some(f => f.directory === 'loras'), 'A prova precisa de um modelo em loras.')
  console.log('verify:filmsound: APROVADO')
} catch (err) {
  console.error('verify:filmsound: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha-filmsound').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  await sleep(2000)
  if (existsSync(path.join(models, 'loras')) && !readdirSync(path.join(models, 'loras')).length) rmSync(path.join(models, 'loras'), { recursive: true })
  clean()
}
