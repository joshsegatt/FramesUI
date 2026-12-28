// Prova da montagem do Studio (Anime e Drama curto) no app real, numa pasta de dados à parte (<FRAMES_HOME>-montage, apagada no fim).
// Da ideia ao filme pela tela, com uma luta e um drama; depois, com os mesmos planos: com cortes, planos inteiros, sem clarões, sem
// legendas, trilha por baixo, cancelar no meio, plano que sumiu e o motor sem os nós (os planos são só juntados, e a tela diz).
// O motor é uma cópia do instalado neste PC (o Python e os modelos por atalho): a pasta do motor de verdade nunca é mexida. Ele tem de ser
// a versão que o app pede; se não for, npm run verify:upgrade -- --keep deixa uma pasta com ela, para usar em FRAMES_HOME.
// Os planos e os filmes ficam em .verify/montage/<luta|drama>, para olhar, ouvir e provar de novo sem filmar (--cuts).
// Uso: npm run verify:montage [-- --only luta,drama] [-- --cuts]
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { ENGINES, enginePaths, engineVersion, framesHome } from '../src/engine/install.mjs'
import { endKey, endOf } from '../src/engine/director.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const args = process.argv.slice(2)
const only = (args.includes('--only') ? args[args.indexOf('--only') + 1] : 'luta,drama').split(',')
const cuts = args.includes('--cuts')
const real = framesHome()
const home = `${real}-montage`
const kind = 'frames'
const { data, engine } = enginePaths(home, kind)
const from = enginePaths(real, kind)
const links = [path.join(engine, '.venv'), path.join(data, 'models')]
const clean = () => {
  // Os atalhos primeiro: o Python e os modelos de verdade ficam.
  for (const link of links) if (existsSync(link)) unlinkSync(link)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
const keep = path.resolve('.verify', 'montage')
const nodes = path.join(engine, 'frames_nodes')
// Outra versão faria o app atualizar o motor da pasta à parte no meio da prova, com o Python de verdade ligado por atalho.
const has = engineVersion(from.engine, kind)
fail(has === ENGINES.frames.tag && existsSync(path.join(from.engine, 'frames_nodes', 'montage.py')), `O motor em ${from.engine} é ${has}, e o app pede ${ENGINES.frames.tag}.`)
clean()
for (const d of [path.join(data, 'output'), path.join(data, 'input'), keep]) mkdirSync(d, { recursive: true })
cpSync(from.engine, engine, { recursive: true, filter: f => !/[\\/](\.venv|\.git|__pycache__)$/.test(f) })
symlinkSync(path.join(from.engine, '.venv'), links[0], 'junction')
symlinkSync(path.join(from.data, 'models'), links[1], 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

const out = (/** @type {string} */ f) => path.join(data, 'output', f)
const probe = (/** @type {string} */ file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }))
const seconds = (/** @type {string} */ file) => Number(probe(file).format.duration)
/** Todo quadro em cinza, 72 de largura. @param {string} file */
const gray = file => {
  const v = probe(file).streams.find((/** @type {any} */ s) => s.codec_type === 'video')
  const [w, h] = [72, Math.round((72 * v.height) / v.width / 2) * 2]
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `scale=${w}:${h}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 29 })
  return Array.from({ length: raw.length / (w * h) }, (_, i) => ({ w, h, px: raw.subarray(i * w * h, (i + 1) * w * h) }))
}
/**
 * Quadros de impacto: só preto e branco puros. Lidos por pontos, sem misturar vizinhos: com a imagem reduzida pela média, a chuva e os traços
 * finos viravam cinza e o impacto sumia (69%; por pontos, 98%, contra no máximo 32% num quadro comum). @param {string} file
 */
const flashes = file => {
  const [w, h] = [180, 180]
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `scale=${w}:${h}:flags=neighbor`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 29 })
  return Array.from({ length: raw.length / (w * h) }, (_, i) => raw.subarray(i * w * h, (i + 1) * w * h)).flatMap((px, i) => {
    const count = { ink: 0, paper: 0 }
    for (const p of px) p < 25 ? count.ink++ : p > 230 && count.paper++
    return (count.ink + count.paper) / px.length > 0.85 && count.ink && count.paper / px.length > 0.05 ? [i] : []
  })
}
/** Clarões no pior segundo: pares de mudança oposta de 10% ou mais da luminância em 25% da tela. O limite para epilepsia é 3. @param {string} file */
const flashRate = file => {
  const [w, h] = [64, 36]
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `fps=24,scale=${w}:${h}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 29 })
  const size = w * h
  const frame = (/** @type {number} */ i) => Float64Array.from({ length: size }, (_, k) => [0.2126, 0.7152, 0.0722].reduce((n, c, j) => n + c * (raw[(i * size + k) * 3 + j] / 255) ** 2.2, 0))
  const [lo, hi, way] = [frame(0), frame(0), new Int8Array(size)]
  /** @type {{ at: number, way: number }[]} */
  const turns = []
  for (let i = 1; i < raw.length / size / 3; i++) {
    const y = frame(i)
    const count = { up: 0, down: 0 }
    for (let k = 0; k < size; k++) {
      if (y[k] - lo[k] >= 0.1 && lo[k] < 0.8 && way[k] !== 1) (count.up++, (way[k] = 1), (lo[k] = hi[k] = y[k]))
      else if (hi[k] - y[k] >= 0.1 && y[k] < 0.8 && way[k] !== -1) (count.down++, (way[k] = -1), (lo[k] = hi[k] = y[k]))
      else ((lo[k] = Math.min(lo[k], y[k])), (hi[k] = Math.max(hi[k], y[k])))
    }
    for (const [n, d] of [[count.up, 1], [count.down, -1]]) if (n >= size / 4 && turns.at(-1)?.way !== d) turns.push({ at: i, way: d })
  }
  return Math.max(0, ...turns.map(t => turns.filter(u => u.at >= t.at && u.at < t.at + 24).length)) / 2
}
/** Um ou dois quadros pretos soltos no meio da imagem. @param {string} file */
const blackouts = file => {
  const lit = gray(file).map(f => f.px.reduce((n, p) => n + p, 0) / f.px.length)
  return lit.flatMap((v, i) => (v < 5 && i && (lit[i - 1] > 15) && (lit[i + 1] > 15 || lit[i + 2] > 15) ? [i] : []))
}
/** O volume a cada 10 ms. @param {string} file */
const loud = file => {
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { maxBuffer: 2 ** 28 })
  return Array.from({ length: Math.floor(raw.length / 320) }, (_, i) => {
    let s = 0
    for (let k = 0; k < 160; k++) s += (raw.readInt16LE(i * 320 + k * 2) / 32768) ** 2
    return Math.sqrt(s / 160)
  })
}

const FILMS = /** @type {Record<string, { studio: string, at: number, idea: string, seconds: string }>} */ ({
  luta: { studio: 'anime', at: 1, idea: 'uma espadachim de cabelo branco enfrenta um demônio de fogo no topo de um templo na chuva', seconds: '15' },
  drama: { studio: 'drama', at: 2, idea: 'Helena descobre que a melhor amiga vai casar com o ex-marido dela', seconds: '20' },
})

/** @type {any} */
let app
/** Abre o app e espera o motor. */
const open = async () => {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await app.js(`window.api.setLang('pt-BR')`)
  await app.js('location.reload()')
  await sleep(1500)
  await app.waitFor('app em português', `!!document.querySelector(".foot .ready") && document.documentElement.lang === 'pt-BR'`, 60)
}
/** Põe na pasta da prova os planos guardados de uma rodada anterior. @param {string} key */
const restore = key => {
  const dir = path.join(keep, key)
  fail(existsSync(path.join(dir, 'doc.json')), `Sem planos guardados em ${dir}: rode sem --cuts primeiro.`)
  const { doc, entries } = JSON.parse(readFileSync(path.join(dir, 'doc.json'), 'utf8'))
  for (const e of entries) copyFileSync(path.join(dir, 'planos', e.file), out(e.file))
  const file = path.join(data, 'frames-history.json')
  writeFileSync(file, JSON.stringify([...entries, ...JSON.parse(readFileSync(file, 'utf8'))]))
  mkdirSync(path.join(data, 'films'), { recursive: true })
  writeFileSync(path.join(data, 'films', `${doc.id}.json`), JSON.stringify({ ...doc, cut: { ...doc.cut, sound: 'simple' }, film: undefined, at: Date.now() }))
}

try {
  if (cuts) for (const key of only) restore(key)
  await open()
  const js = (/** @type {string} */ code) => app.js(code)
  const waitFor = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ c) => app.waitFor(a, b, c)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const type = (/** @type {string} */ sel, /** @type {string} */ value) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, ${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })()`)
  const films = () => js('window.api.films()')
  const history = () => js('window.api.history()')
  const errorText = () => js(`document.querySelector('.director .error')?.innerText ?? ''`)
  const toStudio = async () => {
    await click('[data-studio]')
    await sleep(500)
    await js(`document.querySelector('.studio-back')?.click()`)
    await sleep(600)
    await waitFor('entrada do Studio', `document.querySelectorAll('.studio-card').length === 5`, 15)
  }
  const next = (/** @type {string} */ text) => `document.querySelector('.desk-next')?.innerText.includes(${JSON.stringify(text)}) && !document.querySelector('.desk-next').disabled`

  for (const key of only) {
    const f = FILMS[key]
    const dir = path.join(keep, key)
    if (!cuts) {
      await toStudio()
      await js(`document.querySelectorAll('.studio-card')[${f.at}].click()`)
      await waitFor(`studio ${key}`, `!!document.querySelector('.director-start[data-kind=${f.studio}] .studio-composer')`, 15)
      await type('.director-start .studio-composer textarea', f.idea)
      await js(`[...document.querySelectorAll('.studio-composer .tabs button')].find(b => /^${f.seconds}/.test(b.innerText)).click()`)
      await sleep(200)
      await click('.director-start .studio-write')
      await waitFor(`roteiro ${key}`, `document.querySelectorAll('.desk-shots > li').length >= 2 || !!document.querySelector('.director .error')`, 300)
      fail(!(await errorText()), `O roteiro falhou: ${await errorText()}`)
      for (const [now, then, wait] of /** @type {[string, string, number][]} */ ([['Fazer o elenco', 'Fazer o storyboard', 900], ['Fazer o storyboard', 'Filmar os planos', 1200], ['Filmar os planos', 'Montar o filme', 3600]])) {
        const t = Date.now()
        await waitFor(now, next(now), 60)
        await click('.desk-next')
        await waitFor(then, `${next(then)} || !!document.querySelector('.director .error')`, wait)
        fail(!(await errorText()), `${now} falhou: ${await errorText()}`)
        console.log(`${key}, ${now}: ${Math.round((Date.now() - t) / 1000)} s`)
      }
      await sleep(1200)
      const doc = (await films()).find((/** @type {any} */ d) => d.plan.studio === f.studio)
      if (f.studio === 'anime') {
        // Cada plano com o fim escrito tem a resposta guardada, e o vídeo foi filmado até o desenho dela.
        const all = await history()
        const ends = doc.ends ?? []
        fail(doc.plan.shots.every((/** @type {any} */ s) => s.end), 'Plano sem o fim escrito.')
        const wants = new Set(doc.plan.shots.map((/** @type {any} */ _, /** @type {number} */ i) => endKey(doc, i)).filter(Boolean))
        fail(wants.size && ends.length === wants.size, `${ends.length} desenhos do fim para ${wants.size} pedidos.`)

        const drawn = ends.filter((/** @type {any} */ e) => e.file)
        console.log(`  fim desenhado em ${drawn.length} de ${ends.length} planos; quadros: ${[...new Set(doc.frames.map((/** @type {string} */ x) => all.find((/** @type {any} */ e) => e.file === x)?.model))].join(', ')}`)
        const graphs = await Promise.all(doc.clips.map((/** @type {string} */ c) => js(`window.api.entryGraph(${JSON.stringify(c)})`)))
        const reached = graphs.filter(g => g?.last?.inputs?.image && drawn.some((/** @type {any} */ e) => g.last.inputs.image.startsWith(e.file))).length
        fail(reached === drawn.length, `Só ${reached} vídeos foram filmados até o desenho do fim, de ${drawn.length}.`)
      }
      const used = new Set([...doc.clips, ...doc.frames, ...(doc.ends ?? []).flatMap((/** @type {any} */ e) => e.file ?? []), ...Object.values(doc.sheets)])
      const entries = (await js('window.api.history()')).filter((/** @type {any} */ e) => used.has(e.file))
      rmSync(dir, { recursive: true, force: true })
      mkdirSync(path.join(dir, 'planos'), { recursive: true })
      for (const e of entries) copyFileSync(out(e.file), path.join(dir, 'planos', e.file))
      writeFileSync(path.join(dir, 'doc.json'), JSON.stringify({ doc, entries }, null, 1))
    }
    await toStudio()
    const doc = (await films()).find((/** @type {any} */ d) => d.plan.studio === f.studio)
    console.log(`${key}: "${doc.plan.title}", ${doc.plan.shots.map((/** @type {any} */ s) => `${s.seconds}s ${s.fx ?? (s.line ? `"${s.line.text}"` : s.size)}`).join(' | ')}`)
    // O filme aberto pela entrada, como a pessoa faz.
    await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes(${JSON.stringify(doc.plan.title)}))`, 15)
    await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes(${JSON.stringify(doc.plan.title)})).click()`)
    await waitFor('mesa', `!!document.querySelector('.desk-next')`, 15)
    const panel = async () => {
      await click('.desk-total')
      await waitFor('painel do filme', `!!document.querySelector('.desk-cut')`, 10)
    }
    const whole = doc.clips.reduce((/** @type {number} */ n, /** @type {string} */ c) => n + seconds(out(c)), 0)
    /** Monta pelo botão e devolve a entrada do Histórico. @param {string} name */
    const assemble = async name => {
      const old = new Set((await history()).map((/** @type {any} */ e) => e.file))
      await waitFor('montar ligado', `/Montar/.test(document.querySelector('.desk-next')?.innerText ?? '') && !document.querySelector('.desk-next').disabled`, 60)
      const t = Date.now()
      await click('.desk-next')
      await sleep(400)
      await waitFor('filme pronto', `(!!document.querySelector('video.director-film') && !document.querySelector('.desk-next').disabled) || !!document.querySelector('.director .error')`, 600)
      fail(!(await errorText()), `A montagem falhou: ${await errorText()}`)
      const e = (await history()).find((/** @type {any} */ x) => !old.has(x.file))
      fail(e?.director === doc.id, 'O filme não entrou no Histórico.')
      copyFileSync(out(e.file), path.join(dir, `${name}.mp4`))
      const real = seconds(out(e.file))
      fail(Math.abs(real - e.duration) < 0.15, `${name}: o Histórico diz ${e.duration} s e o arquivo tem ${real}.`)
      console.log(`  ${name}: ${real.toFixed(2)} s, ${e.cuts ?? 'sem'} cortes, montado em ${((Date.now() - t) / 1000).toFixed(1)} s`)
      await sleep(900)
      return { e, file: out(e.file), real }
    }

    await panel()
    await app.shot(`190-${key}-painel`)
    const edited = await assemble('com-cortes')
    fail(edited.e.cuts >= doc.clips.length - 1, `Só ${edited.e.cuts} cortes.`)
    fail(edited.real < whole * 0.97 && edited.real > whole * 0.4, `O filme com cortes tem ${edited.real} s, e os planos somam ${whole}.`)
    fail(probe(edited.file).streams.some((/** @type {any} */ s) => s.codec_type === 'audio'), 'O filme com cortes saiu sem som.')
    fail(!readdirSync(path.join(data, 'input')).some(n => n.startsWith('frames_legenda')), 'As legendas ficaram na pasta de entrada.')
    await app.shot(`191-${key}-filme`)
    const again = await assemble('de-novo')
    // Imagem e som, não o arquivo: o pedido que o motor grava dentro dele traz o nome das legendas, novo a cada vez.
    const sum = (/** @type {string} */ file) => execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-map', '0', '-f', 'md5', '-'], { encoding: 'utf8' })
    fail(sum(again.file) === sum(edited.file), 'A mesma montagem deu outro filme.')

    await panel()
    await js(`document.querySelectorAll('.desk-cut .tabs button')[1].click()`)
    await sleep(300)
    fail(!(await js(`!!document.querySelector('video.director-film')`)), 'Trocar a montagem deveria tirar o filme de antes.')
    const plain = await assemble('planos-inteiros')
    fail(Math.abs(plain.real - whole) < 0.4 && plain.e.cuts === undefined, `Planos inteiros: ${plain.real} s de ${whole}.`)
    fail(!(await js(`!!document.querySelector('.desk-cut .desk-missing')`)), 'Planos inteiros por escolha não é aviso.')
    await panel()
    await js(`document.querySelectorAll('.desk-cut .tabs button')[0].click()`)
    await sleep(300)

    if (key === 'luta') {
      const beats = doc.plan.shots.map((/** @type {any} */ s) => s.fx).filter(Boolean)
      fail(beats.includes('strike'), `A luta não tem golpe: ${beats}`)
      const [worst, holes] = [flashRate(edited.file), blackouts(edited.file)]
      console.log(`  clarões no pior segundo: ${worst} (limite 3); quadros pretos soltos: ${holes.length}`)
      fail(worst <= 3, `Clarões demais: ${worst} num segundo.`)
      fail(!holes.length, `Quadro preto solto no filme: ${holes}.`)
      const hot = flashes(edited.file)
      fail(hot.length >= 2, 'A luta deveria ter quadro de impacto.')
      const starts = hot.filter((x, i) => x - (hot[i - 1] ?? -99) > 6)
      starts.forEach((x, i) => i && fail((x - starts[i - 1]) / 24 >= 1, `Clarões perto demais: quadros ${starts}`))
      console.log(`  impactos nos quadros ${starts.join(', ')}; nos planos inteiros: ${flashes(plain.file).length}`)
      await js(`document.querySelector('.desk-cut input[type=checkbox]').click()`)
      await sleep(300)
      const calm = await assemble('sem-claroes')
      fail(flashes(calm.file).length <= flashes(plain.file).length, 'Sem clarões ainda tem quadro de impacto.')
      // O momento da luta trocado na mesa muda o corte sem refazer nada.
      await js(`document.querySelectorAll('.desk-card')[0].click()`)
      await waitFor('momento da luta', `!!document.querySelector('.desk-fx select')`, 5)
      await app.shot('192-luta-momento')
      // Como o plano termina: o texto do roteiro e, com a câmera do Anime, o desenho até onde ele foi filmado.
      const said = await js(`document.querySelector('#desk-end')?.value ?? null`)
      fail(said && said === (doc.plan.shots[0].end ?? ''), `A mesa deveria mostrar como o plano termina: ${said}`)
      const drawn = !!endOf(doc, 0)?.file
      fail((await js(`!!document.querySelector('.desk-end-pic img')?.naturalWidth`)) === drawn, 'O desenho do fim deveria aparecer na mesa.')
      await js(`document.querySelector('.desk-end').scrollIntoView({ block: 'center' })`)
      await sleep(400)
      await app.shot('192-luta-fim')
      await type('.desk-fx select', 'aftermath')
      await sleep(1200)
      const now = (await films()).find((/** @type {any} */ d) => d.id === doc.id)
      fail(now.plan.shots[0].fx === 'aftermath' && now.clips.join() === doc.clips.join() && now.frames.join() === doc.frames.join() && !now.film, 'Trocar o momento da luta deveria guardar os planos e pedir outra montagem.')
    } else {
      const said = doc.plan.shots.filter((/** @type {any} */ s) => s.line).length
      await js(`document.querySelector('.desk-cut input[type=checkbox]').click()`)
      await sleep(300)
      const bare = await assemble('sem-legendas')
      const [a, b] = [gray(edited.file), gray(bare.file)]
      fail(a.length === b.length, `As legendas mudaram o tamanho do filme: ${a.length} e ${b.length} quadros.`)
      // As legendas mudam só a faixa delas, e só enquanto alguém fala.
      const diff = a.map((f, i) => {
        let [band, rest] = [0, 0]
        f.px.forEach((p, k) => {
          const d = Math.abs(p - b[i].px[k])
          const y = Math.floor(k / f.w) / f.h
          if (y > 0.6 && y < 0.8) band = Math.max(band, d)
          else rest = Math.max(rest, d)
        })
        return { band, rest }
      })
      const seen = diff.filter(d => d.band > 60).length
      fail(seen > said * 10 && seen < a.length * 0.95, `Legenda em ${seen} de ${a.length} quadros, para ${said} falas.`)
      fail(diff.every(d => d.rest < 40), 'A legenda saiu da faixa dela.')
      // Palavra por palavra: a legenda fica inteira, e uma palavra por vez acende em amarelo, da esquerda para a direita.
      await panel()
      await js(`document.querySelector('.desk-cut input[type=checkbox]').click()`)
      await sleep(300)
      await click('.caption-styles button:nth-child(4)')
      await sleep(300)
      const words = await assemble('palavra-por-palavra')
      const [w, h] = [176, 320]
      const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', words.file, '-vf', `scale=${w}:${h}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 29 })
      /** Onde está o amarelo em cada quadro com legenda, de 0 a 1; null: nenhum. */
      const lit = Array.from({ length: raw.length / (w * h * 3) }, (_, i) => {
        let [n, sum] = [0, 0]
        for (let y = Math.round(h * 0.62); y < h * 0.85; y++) for (let x = 0; x < w; x++) {
          const k = (i * w * h + y * w + x) * 3
          if (raw[k] > 190 && raw[k + 1] > 150 && raw[k + 2] < 110) (n++, (sum += x))
        }
        return n > 8 ? sum / n / w : null
      })
      const shown = lit.flatMap(x => x ?? []) // na troca, a cor leva uns quadros para entrar
      const yellow = shown.length
      const moves = shown.filter((x, i) => i && Math.abs(x - shown[i - 1]) > 0.05).length
      fail(words.e.captions?.length === edited.e.captions?.length, 'O arquivo de legendas mudou com o desenho.')
      fail(yellow > seen * 0.8 && yellow < a.length * 0.95 && moves >= said, `Palavra acesa em ${yellow} de ${seen} quadros com legenda, ${moves} trocas.`)
      console.log(`  palavra acesa em ${yellow} quadros, ${moves} trocas`)
      const v = loud(edited.file)
      fail(Math.max(...v) > 0.05, 'O drama saiu mudo.')
      // A trilha (um tom só, do disco) por baixo: baixa quando alguém fala, e o filme com o mesmo tamanho.
      const tone = path.join(data, 'input', 'tom.wav')
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=9000:duration=40', '-af', 'volume=6dB', tone])
      const scored = await js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify({ film: doc.id, title: 'x', clips: doc.clips, studio: 'drama', song: { title: 't', audioName: 'tom.wav', start: 0, length: 40 }, cut: { plan: doc.plan, captions: [] } })})`)
      copyFileSync(out(scored.file), path.join(dir, 'com-trilha.mp4'))
      const low = (/** @type {string} */ file) => { // só a trilha: o tom de 9000 Hz, longe das vozes
        const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '24000', '-af', 'bandpass=f=9000:width_type=h:w=60,bandpass=f=9000:width_type=h:w=60', '-f', 's16le', '-'], { maxBuffer: 2 ** 28 })
        return Array.from({ length: Math.floor(raw.length / 9600) }, (_, i) => Math.max(...Array.from({ length: 4800 }, (_, k) => Math.abs(raw.readInt16LE(i * 9600 + k * 2) / 32768))))
      }
      const music = low(out(scored.file)).slice(2, -5)
      fail(Math.abs(seconds(out(scored.file)) - edited.real) < 0.1 && Math.min(...music) < Math.max(...music) * 0.6 && Math.max(...music) > 0.02, `A trilha não baixa na fala: de ${Math.min(...music).toFixed(3)} a ${Math.max(...music).toFixed(3)}.`)
      fail(Math.max(...low(edited.file).slice(2, -5)) < Math.max(...music) * 0.4, 'O tom da trilha já estava no filme sem ela.')
      console.log(`  trilha: ${Math.max(...music).toFixed(3)} sozinha, ${Math.min(...music).toFixed(3)} sob a fala`)
      console.log(`  legendas em ${seen} de ${a.length} quadros, ${said} falas; volume máximo ${Math.max(...v).toFixed(2)}`)
    }

    // Cancelar no meio, noutra ordem (a mesma montagem viria pronta do cache do motor): nada no Histórico, nada na pasta temporária, e dá para montar depois.
    const films0 = () => (existsSync(path.join(data, 'temp')) ? readdirSync(path.join(data, 'temp')).filter(n => n.startsWith('frames_film')).length : 0)
    const before = films0()
    const count = (await history()).length
    const stop = await js(`(async () => { const id = crypto.randomUUID(); const p = window.api.directorFilm(id, ${JSON.stringify({ film: doc.id, title: 'x', clips: [...doc.clips].reverse(), studio: f.studio, cut: { plan: { ...doc.plan, shots: [...doc.plan.shots].reverse() }, calm: true, captions: [] } })}).then(() => 'pronto', e => String(e.message)); await new Promise(r => setTimeout(r, 4000)); await window.api.cancel(id); return p })()`)
    fail(/cancel/i.test(stop), `Cancelar no meio respondeu: ${stop}`)
    await sleep(1500)
    fail((await history()).length === count, 'O filme cancelado entrou no Histórico.')
    fail(films0() === before, 'Sobrou arquivo do filme cancelado.')
    const refused = (/** @type {any} */ input) => js(`window.api.directorFilm(crypto.randomUUID(), ${JSON.stringify(input)}).then(() => '', e => String(e.message))`)
    fail(await refused({ film: doc.id, title: 'x', clips: doc.clips.slice(1), studio: f.studio, cut: { plan: doc.plan } }), 'Plano faltando deveria ser recusado.')
    fail(/Histórico/.test(await refused({ film: doc.id, title: 'x', clips: [...doc.clips.slice(1), 'sumiu.mp4'], studio: f.studio, cut: { plan: doc.plan } })), 'Vídeo que sumiu deveria dizer o motivo.')
  }

  // Os 8 idiomas na janela mínima, no painel da montagem.
  const { cdp } = app
  await cdp('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await js(`window.api.setLang(${JSON.stringify(lang)})`)
    await js('location.reload()')
    await sleep(1200)
    await waitFor('app de volta', `!!document.querySelector(".foot .ready") && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
    for (const d of (await films()).filter((/** @type {any} */ x) => ['anime', 'drama'].includes(x.plan.studio))) {
      await toStudio()
      await waitFor('filme na lista', `[...document.querySelectorAll('.page button')].some(b => b.innerText.includes(${JSON.stringify(d.plan.title)}))`, 15)
      await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes(${JSON.stringify(d.plan.title)})).click()`)
      await waitFor('painel da montagem', `!!document.querySelector('.desk-cut')`, 15)
      const wide = await js(`(() => { const r = document.querySelector('.desk-panel').getBoundingClientRect(); return [...document.querySelectorAll('.desk-cut *')].filter(e => { const b = e.getBoundingClientRect(); return b.right > r.right + 1 || (e.tagName === 'BUTTON' && (e.scrollWidth > e.clientWidth + 1 || b.height > 48)) }).map(e => e.innerText.slice(0, 40)) })()`)
      const big = await js(`[...document.querySelectorAll('.desk-card')].filter(c => c.querySelector('.desk-media').getBoundingClientRect().right > c.getBoundingClientRect().right).length`)
      fail(!big, `${lang} ${d.plan.studio}: ${big} imagem(ns) para fora do cartão.`)
      fail(!wide.length, `${lang} ${d.plan.studio}: cortado: ${wide.join(' | ')}`)
    }
    if (lang === 'ru' || lang === 'ja') await app.shot(`193-montagem-${lang}`)
  }
  await cdp('Emulation.clearDeviceMetricsOverride')

  // O motor sem os nós (o de antes): o filme sai com os planos juntados, e a tela diz.
  const last = FILMS[only[only.length - 1]]
  await app.close()
  await sleep(2500)
  for (const f of ['nodes_frames.py']) {
    const file = path.join(nodes, f)
    writeFileSync(file, readFileSync(file, 'utf8').replace(', FramesMeasureShots, FramesEditFilm]', ']'))
  }
  await open()
  const old = (await films()).find((/** @type {any} */ d) => d.plan.studio === last.studio)
  await toStudio()
  await js(`[...document.querySelectorAll('.page button')].find(b => b.innerText.includes(${JSON.stringify(old.plan.title)})).click()`)
  await waitFor('painel da montagem', `!!document.querySelector('.desk-cut')`, 15)
  await click('.desk-next')
  await waitFor('filme juntado', `!!document.querySelector('video.director-film') || !!document.querySelector('.director .error')`, 300)
  fail(!(await errorText()), `Motor sem os nós: ${await errorText()}`)
  await waitFor('aviso do motor', `/motor/.test(document.querySelector('.desk-cut .desk-missing')?.innerText ?? '')`, 10)
  await app.shot('194-motor-antigo')
  console.log('verify:montage: APROVADO')
} catch (err) {
  console.error('verify:montage: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha-montage').catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close()
  await sleep(2000)
  clean()
}
