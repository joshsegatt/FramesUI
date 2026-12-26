// Prova do Trocar a luz no tamanho da foto, no app real, numa pasta à parte (<FRAMES_HOME>-relight, apagada no fim, com os modelos por link):
// uma imagem grande do Histórico pela tela, uma foto de celular gravada deitada, um WebP e uma imagem pequena. Cada resultado sai do
// tamanho da foto como a pessoa a vê, de pé, com as cores no lugar, com o detalhe dela e com o pedido ao motor dentro do arquivo.
// O Expandir, na mesma imagem grande: a tela sai com ela no tamanho e com os pixels dela.
// Os resultados ficam em .verify/relight-*.png e .verify/expand.png: olhar (no Expandir, a nitidez dos dois lados da emenda). Uso: npm run verify:relight [-- --ui] [-- --only luz|editar|expandir]
// (precisa do ffmpeg e do Editar baixado; --ui só confere o menu, nos 8 idiomas, sem usar a placa)
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { EDIT_ENCODERS, KLEIN_MODEL, KLEIN_VAE } from '../src/engine/edit.mjs'
import { expandPlan } from '../src/engine/expand.mjs'
import { graphInFile } from '../src/engine/history.mjs'
import { engineKind, enginePaths, engineVersion, ENGINES, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-relight`
const kind = engineKind(process.env, real)
const { data, engine } = enginePaths(home, kind)
const models = path.join(enginePaths(real, kind).data, 'models')
const out = path.join(data, 'output')
const historyFile = path.join(data, 'frames-history.json')
const clean = () => {
  if (existsSync(engine)) unlinkSync(engine) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''
fail(['', 'luz', 'editar', 'expandir'].includes(only), '--only: luz, editar ou expandir.')
const part = (/** @type {string} */ name) => !only || only === name

mkdirSync('.verify', { recursive: true })
const has = engineVersion(enginePaths(real, kind).engine, kind)
fail(has === ENGINES[kind].tag, `O motor (${ENGINES[kind].name}) deste PC é ${has}, e o app pede ${ENGINES[kind].tag}.`)
clean()
for (const d of [out, path.join(data, 'input'), ...['vae', 'text_encoders', 'diffusion_models'].map(d => path.join(data, 'models', d))]) mkdirSync(d, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engine, 'junction')
const encoder = EDIT_ENCODERS.find(f => existsSync(path.join(models, 'text_encoders', f)))
fail(encoder, 'Falta o modelo de texto do Editar.')
for (const f of [['diffusion_models', KLEIN_MODEL], ['vae', KLEIN_VAE], ['text_encoders', String(encoder)]]) linkSync(path.join(models, ...f), path.join(data, 'models', ...f))

// As fotos: a mesma casa, em cada formato, com uma trama de 1 pixel por cima: ela some quando a foto vai a ~1 MP, então só está no
// resultado se o detalhe da foto voltou (a casa sozinha foi esticada e não tem detalhe tão fino).
const WEAVE = `format=gbrp,geq=${['r', 'g', 'b'].map(c => `${c}='clip(${c}(X,Y)+10*(1-2*mod(X+Y,2)),0,255)'`).join(':')}`
const art = 'src/renderer/assets/styles/casa.jpg'
const photo = (/** @type {string} */ file, /** @type {string} */ filter) => {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', art, '-vf', `${filter},${WEAVE}`, '-q:v', file.endsWith('.webp') ? '95' : '2', '-frames:v', '1', '-update', '1', path.join(home, file)])
  return path.join(home, file)
}
const BIG = 'Frames_grande.png'
copyFileSync(photo('grande.png', 'scale=2400:1600:force_original_aspect_ratio=increase,crop=2400:1600'), path.join(out, BIG))
// Celular em pé: os pixels deitados e a marca de girar (EXIF 6).
const lying = readFileSync(photo('celular.jpg', 'scale=1600:2400:force_original_aspect_ratio=increase,crop=1600:2400,transpose=2'))
const turn = Buffer.from('ffe10022' + '457869660000' + '4d4d002a00000008' + '0001' + '0112000300000001' + '00060000' + '00000000', 'hex')
const phone = Buffer.concat([lying.subarray(0, 2), turn, lying.subarray(2)])
const webp = readFileSync(photo('foto.webp', 'scale=1800:1800:force_original_aspect_ratio=increase,crop=1800:1800'))
const small = readFileSync(photo('pequena.png', 'scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024'))
writeFileSync(historyFile, JSON.stringify([{ file: BIG, prompt: 'casa', seed: 1, steps: 0, cfg: 0, width: 2400, height: 1600, model: 'Z-Image Turbo', seconds: 5, at: Date.now() }]))
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind })
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))

/** @type {any} */
let app
const start = async () => {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  await app.js(`document.querySelector('.nav-item:has([data-icon=history])').click()`)
  await app.waitFor('Histórico', `[...document.querySelectorAll('.tiles li')].some(l => l.innerHTML.includes('${BIG}'))`, 10)
  await app.js(`[...document.querySelectorAll('.tiles li')].find(l => l.innerHTML.includes('${BIG}')).querySelector('button').click()`)
  await app.waitFor('imagem aberta', `document.querySelector('.result')?.innerHTML.includes('${BIG}')`, 10)
  // Pelo botão em português; nos outros idiomas, o menu direto.
  await app.js(`(() => { document.querySelector('[popovertarget="result-more"]').click(); const b = [...document.querySelectorAll('#result-more button')].find(b => b.innerText.trim() === 'Trocar a luz'); if (b) b.click(); else if (document.documentElement.lang.startsWith('pt')) throw new Error('O Trocar a luz sumiu do menu.'); else { document.getElementById('result-more').hidePopover(); document.getElementById('relight').showPopover() } })()`)
  await app.waitFor('menu do Trocar a luz', '!!document.querySelector("#relight:popover-open [data-light=night]")', 5)
  await sleep(300)
}
try {
  if (process.argv.includes('--ui')) {
    for (const lang of ['en', 'pt-BR', 'es', 'fr', 'de', 'ru', 'ja', 'zh-CN']) {
      process.env.FRAMES_LANG = lang
      await start()
      const menu = await app.js(`(() => { const m = document.querySelector('#relight'); return { text: m.querySelector('p').innerText, cut: [...m.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').length } })()`)
      console.log(lang, JSON.stringify(menu))
      fail(!/\d/.test(menu.text) && !menu.cut, `${lang}: o menu ainda fala em tamanho ou corta texto.`)
      await app.shot(`relight-menu-${lang}`)
      // O Expandir: nada de ↓ numa imagem de 4 MP, e os botões dizem o tamanho de verdade.
      await app.js(`document.getElementById('relight').hidePopover(); document.getElementById('expand').showPopover()`)
      await sleep(300)
      const sizes = await app.js(`(() => { const m = document.querySelector('#expand'); return { text: m.querySelector('p').innerText + [...m.querySelectorAll('.retouch-grid button')].map(b => ' | ' + b.innerText.replace(/\\s+/g, ' ')).join(''), cut: [...m.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').length } })()`)
      console.log(lang, JSON.stringify(sizes))
      const more = expandPlan(2400, 1600, 'more').full
      fail(!sizes.text.includes('↓') && sizes.text.includes(`${more?.width}×${more?.height}`) && !sizes.cut, `${lang}: o menu do Expandir mostra o tamanho errado ou corta texto.`)
      await app.shot(`expand-menu-${lang}`)
      app.close()
      await sleep(2000)
    }
    console.log('APROVADO: os menus do Trocar a luz e do Expandir nos 8 idiomas.')
  } else {
    process.env.FRAMES_LANG = 'pt-BR'
    await start()
    // Compara no navegador, que abre a foto como a pessoa a vê: tamanho, cor média, desenho no lugar e detalhe fino.
    await app.js(`window.__look = async (after, before) => {
      const open = async u => { const b = await createImageBitmap(await (await fetch(u)).blob()); const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0); return { b, w: b.width, h: b.height, px: c.getImageData(0, 0, b.width, b.height).data } }
      const [a, o] = [await open(after), await open(before)]
      const grid = p => { const c = new OffscreenCanvas(48, 48).getContext('2d'); c.drawImage(p.b, 0, 0, 48, 48); return c.getImageData(0, 0, 48, 48).data }
      const [ga, go] = [grid(a), grid(o)]
      const mean = g => [0, 1, 2].map(k => g.reduce((s, v, i) => s + (i % 4 === k ? v : 0), 0) / 2304)
      const luma = g => Array.from({ length: 2304 }, (_, i) => g[i * 4] + g[i * 4 + 1] + g[i * 4 + 2])
      const [la, lo] = [luma(ga), luma(go)]; const [ma, mo] = [la, lo].map(l => l.reduce((s, v) => s + v, 0) / 2304)
      let [x, y, z] = [0, 0, 0]; la.forEach((v, i) => { x += (v - ma) * (lo[i] - mo); y += (v - ma) ** 2; z += (lo[i] - mo) ** 2 })
      const fine = p => { let s = 0; for (let i = 4; i < p.px.length - 4; i += 4) s += Math.abs(2 * p.px[i + 1] - p.px[i - 3] - p.px[i + 5]) / (p.px[i + 1] + 16); return s / (p.w * p.h) }
      return { size: [a.w, a.h], was: [o.w, o.h], after: mean(ga).map(Math.round), before: mean(go).map(Math.round), same: +(x / Math.sqrt(y * z)).toFixed(2), detail: +(fine(a) / fine(o)).toFixed(2) }
    }`)
    /** Espera o resultado novo e confere. @param {string} name @param {number} total @param {[number, number]} size @param {string} light */
    const check = async (name, total, size, light) => {
      for (let i = 0; i < 600 && history().length === total; i++) {
        await sleep(300)
        const error = await app.js(`document.querySelector('.stage .error')?.innerText`)
        if (error) throw new Error(`${name}: ${error}`)
      }
      const made = history()[0]
      fail(history().length === total + 1 && made.tool === 'relight', `${name}: o resultado não entrou no Histórico.`)
      const file = path.join(out, made.file)
      copyFileSync(file, `.verify/relight-${name}.png`)
      const look = await app.js(`__look('frames://output/${made.file}', 'frames://input/${encodeURIComponent(made.startImage)}')`)
      console.log(`${name}: ${JSON.stringify(look)} | ${(statSync(file).size / 2 ** 20).toFixed(1)} MB, ${made.seconds} s`)
      fail(String([made.width, made.height]) === String(size) && String(look.size) === String(size) && String(look.was) === String(size), `${name}: deveria sair em ${size.join('x')}.`)
      fail(look.same > 0.4, `${name}: o desenho saiu do lugar.`)
      if (light === 'golden') fail(look.after[0] > look.after[2] + 15, `${name}: a luz dourada deveria puxar para o vermelho (cores trocadas?).`)
      else fail(look.after.reduce((/** @type {number} */ s, /** @type {number} */ v) => s + v) < look.before.reduce((/** @type {number} */ s, /** @type {number} */ v) => s + v) * 0.85, `${name}: à noite deveria ficar mais escura.`)
      // Sem carryLight a trama some: 0,03 e 0,04 (medido em 2026-12-26); com ela voltando, de 0,40 a 1,06.
      if (name !== 'pequena') fail(look.detail > 0.15, `${name}: o detalhe da foto não voltou.`)
      const graph = graphInFile(readFileSync(file))
      fail(graph && Object.values(graph).some((/** @type {any} */ n) => n.class_type === 'LoadImage'), `${name}: o pedido ao motor sumiu do arquivo.`)
      return made
    }
    if (part('luz')) {
      await app.shot('relight-menu')
      await app.js('document.querySelector("#relight [data-light=night]").click()')
      const first = await check('grande', 1, [2400, 1600], 'night')
      await sleep(1500)
      await app.shot('relight-pronto')
      /** @type {[string, Buffer, [number, number], string][]} */
      const rest = [['celular', phone, [1600, 2400], 'golden'], ['webp', webp, [1800, 1800], 'golden'], ['pequena', small, [1024, 1024], 'night']]
      for (const [name, bytes, size, light] of rest) {
        const total = history().length
        await app.js(`window.api.relight(crypto.randomUUID(), { image: Uint8Array.from(atob('${bytes.toString('base64')}'), c => c.charCodeAt(0)), name: '${name}', width: ${size[0]}, height: ${size[1]}, light: '${light}', text: '' }).then(() => true)`)
        await check(name, total, size, light)
      }
      const total = history().length
      await app.js(`window.api.relight(crypto.randomUUID(), { again: '${first.file}' }).then(() => true)`)
      await check('variacao', total, [2400, 1600], 'night')
    }
    // Editar sem pintura: em preto e branco o desenho continua, e o detalhe da foto volta sem a cor dela; o anime é outro desenho, e nada volta.
    // Sem grão: com grão de filme por cima o sameDrawing não reconhece o desenho, e vale o arquivo do motor (2026-12-26).
    if (part('editar')) for (const [name, text] of [['pb', 'turn it into a clean black and white photo with no film grain'], ['anime', 'turn it into an anime drawing with flat colors and clean lines']]) {
      const before = history().length
      const made = await app.js(`window.api.edit(crypto.randomUUID(), { file: '${BIG}', text: '${text}', paint: null })`)
      copyFileSync(path.join(out, made.file), `.verify/edit-${name}.png`)
      const seen = await app.js(`__look('frames://output/${made.file}', 'frames://output/${BIG}')`)
      const colour = await app.js(`(async () => {
        const b = await createImageBitmap(await (await fetch('frames://output/${made.file}')).blob()); const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
        const d = c.getImageData(0, 0, b.width, b.height).data; let n = 0
        for (let i = 0; i < d.length; i += 4) if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 12) n++
        return +(n / (d.length / 4)).toFixed(4)
      })()`)
      console.log(`editar ${name}: ${JSON.stringify(seen)}, com cor ${colour}, ${made.seconds} s, ${made.changed ? 'mudou uma parte' : 'mudou inteira'}`)
      fail(history().length === before + 1 && String(seen.size) === '2400,1600' && String([made.width, made.height]) === '2400,1600', `editar ${name}: deveria sair em 2400x1600.`)
      fail(!made.changed, `editar ${name}: deveria mudar a imagem toda; sem isso, a prova não passou pelo caminho novo.`)
      if (name === 'pb') fail(seen.detail > 0.15 && colour < 0.01, 'editar pb: o detalhe da foto não voltou, ou voltou com cor.')
      else fail(seen.detail < 0.15, 'editar anime: a textura da foto apareceu no desenho.')
      fail(graphInFile(readFileSync(path.join(out, made.file))), `editar ${name}: o pedido ao motor sumiu do arquivo.`)
    }
    if (part('expandir')) {
      // Expandir: cada ponto do miolo da foto tem de ser o dela.
      const { width, height, box } = expandPlan(2400, 1600, 'more').full ?? expandPlan(2400, 1600, 'more')
      const made = await app.js(`window.api.expand(crypto.randomUUID(), { file: '${BIG}', format: 'more', text: '' })`)
      copyFileSync(path.join(out, made.file), `.verify/expand.png`)
      const off = await app.js(`(async () => {
        const open = async u => { const b = await createImageBitmap(await (await fetch(u)).blob()); const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0); return c }
        const [a, o] = [await open('frames://output/${made.file}'), await open('frames://output/${BIG}')]
        const [p, q] = [a.getImageData(${box.x} + 100, ${box.y} + 100, 2200, 1400).data, o.getImageData(100, 100, 2200, 1400).data]
        return { size: [a.canvas.width, a.canvas.height], off: p.reduce((n, v, i) => n + (Math.abs(v - q[i]) > 1 ? 1 : 0), 0) }
      })()`)
      console.log(`expandir: ${JSON.stringify(off)}, ${made.seconds} s`)
      fail(String(off.size) === String([width, height]) && String([made.width, made.height]) === String(off.size), `expandir: deveria sair em ${width}x${height}.`)
      fail(!off.off, `expandir: ${off.off} pontos da foto mudaram.`)
    }
    console.log(`APROVADO${only ? ` (só ${only})` : ''}: no tamanho da foto. Olhar .verify/relight-*.png, edit-*.png e .verify/expand.png.`)
  }
} finally {
  app?.close()
  await sleep(2500)
  clean()
}
