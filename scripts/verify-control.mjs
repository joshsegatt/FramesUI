// Prova do Guiar por uma foto no app real, numa pasta de dados à parte (<FRAMES_HOME>-control, apagada no fim, com os modelos por
// link). As fotos são feitas no app. Pela tela: escolher a foto, o mapa, as três guias, gerar, variação, Usar ajustes, tirar; o
// download que falta (começa, cancela). Cada guia é medida contra a mesma seed sem guia, lendo o resultado de volta. Pose sem
// ninguém, foto que sumiu, modelo errado, guia com imagem de entrada, LoRA junto, rascunho e os 8 idiomas na janela mínima.
// Uso: npm run verify:control   (precisa do Z-Image Turbo e dos quatro arquivos das guias)
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { controlFiles, controlSize } from '../src/engine/control.mjs'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep, tune } from './cdp.mjs'

const real = framesHome()
const home = `${real}-control`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const realModels = path.join(enginePaths(real, kind).data, 'models')
const TPL = 'image_z_image_turbo_int8'
const DEPTH = controlFiles('depth')[1]
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
for (const d of readdirSync(realModels)) {
  const from = path.join(realModels, d)
  if (!statSync(from).isDirectory()) continue
  mkdirSync(path.join(data, 'models', d), { recursive: true })
  // A profundidade começa faltando, para provar o download.
  for (const f of readdirSync(from)) if (statSync(path.join(from, f)).isFile() && !f.startsWith(DEPTH.name)) linkSync(path.join(from, f), path.join(data, 'models', d, f))
}
// Uma LoRA de ruído na forma do Z-Image, para provar as duas juntas.
{
  /** @type {Record<string, unknown>} */
  const head = { __metadata__: { format: 'pt' } }
  const parts = []
  let [at, seed] = [0, 7]
  for (let i = 0; i < 30; i++)
    for (const [end, shape] of /** @type {const} */ ([['lora_A.weight', [4, 3840]], ['lora_B.weight', [3840, 4]]])) {
      const f = Float32Array.from({ length: 4 * 3840 }, () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 0.12)
      head[`diffusion_model.layers.${i}.attention.to_q.${end}`] = { dtype: 'F32', shape, data_offsets: [at, (at += f.byteLength)] }
      parts.push(Buffer.from(f.buffer))
    }
  const json = Buffer.from(JSON.stringify(head))
  const size = Buffer.alloc(8)
  size.writeBigUInt64LE(BigInt(json.length))
  mkdirSync(path.join(data, 'models/loras'), { recursive: true })
  writeFileSync(path.join(data, 'models/loras/prova_z.safetensors'), Buffer.concat([size, json, ...parts]))
}
writeFileSync(path.join(data, 'frames-history.json'), '[]')
Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_LANG: '', FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })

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
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const press = (/** @type {string} */ text) => js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === ${JSON.stringify(text)} || b.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('Botão sumiu: ${text}'); if (b.disabled) throw new Error('Botão desligado: ${text}'); b.click() })()`)
  const set = (/** @type {string} */ sel, /** @type {string} */ proto, /** @type {string} */ value, /** @type {string} */ event) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('Controle sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('${event}', { bubbles: true })) })()`)
  const history = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  const refused = (/** @type {string} */ call) => js(`${call}.then(() => '', e => String(e.message))`)
  await setLang('pt-BR')
  const base = { prompt: 'x', add: '', negative: '', format: '1:1', quality: 'full', steps: 20, batch: 1, cfg: 6, sampler: 'balanced', seed: 1, model: '', template: TPL }
  const make = async (/** @type {any} */ more) => (await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, ...more })})`))[0]
  // A lista de modelos chega um instante depois do motor: escolher antes dela não escolhe nada.
  const choose = async () => (await waitFor('lista de modelos', `[...document.querySelectorAll('.model-card option')].some(o => o.value === 'tpl:${TPL}')`, 30), await set('.model-card select', 'HTMLSelectElement', `tpl:${TPL}`, 'change'), await sleep(400))

  // O leitor de pose mora em checkpoints e não pode virar modelo de imagem.
  const list = await js(`[...document.querySelectorAll('.model-card option')].map(o => o.value)`)
  fail(list.includes(`tpl:${TPL}`) && !list.some((/** @type {string} */ v) => /sdpose|rt_detr/.test(v)), `Seletor errado: ${list}`)

  const man = await make({ prompt: 'a man in a t-shirt sitting at a wooden desk, chin resting on one hand, the other hand holding a pencil, front view', format: '4:3', seed: 101 })
  const house = await make({ prompt: 'photo of a two-story suburban house with a front porch and a driveway, nobody around', seed: 101 })
  fail(man.width > man.height, `A foto de prova não saiu deitada: ${man.width}x${man.height}`)

  // Pela tela: a foto do PC, o mapa e gerar no contorno.
  await choose()
  const pickFile = (/** @type {string} */ file) =>
    js(`(async () => { const m = new Image(); m.crossOrigin = 'anonymous'; m.src = 'frames://output/' + encodeURIComponent(${JSON.stringify(file)}); await m.decode(); const c = new OffscreenCanvas(m.width, m.height); c.getContext('2d').drawImage(m, 0, 0); const b = await c.convertToBlob(); const t = new DataTransfer(); t.items.add(new File([b], 'minha foto.png', { type: 'image/png' })); const i = document.querySelector('[data-guide] input[type=file]'); if (!i) throw new Error('Campo da guia sumiu'); Object.defineProperty(i, 'files', { value: t.files, configurable: true }); i.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const mapDone = (/** @type {string} */ k) => waitFor(`mapa ${k}`, `!!document.querySelector('[data-guide=${k}] [data-state=done] img')`, 90)
  await pickFile(man.file)
  await mapDone('edges')
  await tune(js)
  const want = controlSize(man.width, man.height)
  fail(await js(`document.querySelector('[data-guide]').innerText.replaceAll('.', '').includes('${want.width} × ${want.height}')`), 'O tamanho da imagem não aparece na guia.')
  fail(await js(`[...document.querySelectorAll('fieldset')].find(f => f.querySelector('.formats'))?.hidden`), 'A proporção deveria sair com a guia ligada.')
  const ask = 'an oil painting of a medieval knight in shining armor sitting at a table in a castle'
  await set('.composer textarea', 'HTMLTextAreaElement', ask, 'input')
  await sleep(300)
  await shot('150-guia-contorno')
  await click('.composer .btn.primary')
  await waitFor('imagem guiada', `window.api.history().then(h => h.length === 3)`, 120)
  const first = history()[0]
  fail(first.width === want.width && first.height === want.height && first.params.request.guide?.imageName && first.params.request.guide.strength === 0.7 && first.graph.guide_on?.inputs.strength === 0.7, `Entrada errada: ${JSON.stringify({ ...first, graph: undefined })}`)
  fail(readdirSync(path.join(data, 'input')).filter(f => f.startsWith('frames_guia')).length === 1, 'A foto foi enviada mais de uma vez.')
  await sleep(800)
  await shot('151-guia-resultado')

  // Profundidade: falta o arquivo. O botão, o começo do download e o cancelar; Gerar fica desligado.
  await click('[data-guide] [data-kind=depth]')
  await waitFor('botão de baixar', `/1[,.]2 GB/.test(document.querySelector('[data-guide-download]')?.innerText ?? '')`, 20)
  // No Início o botão não apaga: sem o arquivo da guia, ele abre os ajustes finos, onde está o Baixar, e nada é gerado.
  await js(`document.querySelector('.composer .btn.primary').click()`)
  await sleep(800)
  fail(await js(`!document.querySelector('.running') && document.querySelector('.reading b').innerText === '0' && (document.querySelector('.composer .btn.primary').disabled || !!document.querySelector('.app[data-tuning]'))`), 'Gerar sem o arquivo da guia deveria só levar aonde se baixa.')
  fail(/arquivos desta guia/.test(await refused(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, guide: { file: man.file, kind: 'depth' } })})`)), 'Gerar sem os arquivos deveria recusar.')
  await click('[data-guide-download]')
  await waitFor('download andando', `!!document.querySelector('[data-guide] .dl')`, 40)
  await sleep(1500)
  await click('[data-guide] .dl button')
  await waitFor('download cancelado', `!!document.querySelector('[data-guide-download]')`, 30)
  const dir = path.join(data, 'models', DEPTH.directory)
  fail(!existsSync(path.join(dir, DEPTH.name)), 'O download cancelado virou arquivo pronto.')
  for (const f of readdirSync(dir)) if (f.startsWith(DEPTH.name)) rmSync(path.join(dir, f), { maxRetries: 10, retryDelay: 200, recursive: true })
  linkSync(path.join(realModels, DEPTH.directory, DEPTH.name), path.join(dir, DEPTH.name))
  await js('location.reload()')
  await sleep(1200)
  await ready()
  await choose()

  // Cada guia contra a mesma seed sem guia: o resultado é lido de volta e comparado com o mapa da foto.
  const alike = (/** @type {string} */ k, /** @type {string} */ a, /** @type {string} */ b) =>
    js(`(async () => {
      const read = async file => {
        const { map } = await window.api.guideMap({ file, kind: ${JSON.stringify(k)} })
        const g = new Float64Array(4096)
        if (!map) return g
        const i = await createImageBitmap(new Blob([map])), c = new OffscreenCanvas(256, 256), x = c.getContext('2d')
        x.drawImage(i, 0, 0, 256, 256)
        const d = x.getImageData(0, 0, 256, 256).data
        for (let p = 0; p < 65536; p++) g[((p >> 8) >> 2) * 64 + ((p & 255) >> 2)] += d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2]
        return g
      }
      const [p, q] = [await read(${JSON.stringify(a)}), await read(${JSON.stringify(b)})]
      const mean = g => g.reduce((s, v) => s + v, 0) / g.length
      const [mp, mq] = [mean(p), mean(q)]
      let [pq, pp, qq] = [0, 0, 0]
      p.forEach((v, i) => ((pq += (v - mp) * (q[i] - mq)), (pp += (v - mp) ** 2), (qq += (q[i] - mq) ** 2)))
      return pp && qq ? pq / Math.sqrt(pp * qq) : 0
    })()`)
  const free = await make({ prompt: ask, format: '4:3' })
  for (const [k, gain] of /** @type {const} */ ([['edges', 0.08], ['depth', 0.12], ['pose', 0.2]])) {
    const got = await make({ prompt: ask, guide: { file: man.file, kind: k } })
    const [yes, no] = [await alike(k, man.file, got.file), await alike(k, man.file, free.file)]
    console.log(`${k}: com guia ${yes.toFixed(2)}, sem guia ${no.toFixed(2)}, ${got.seconds} s`)
    fail(yes > no + gain, `${k}: a guia não mudou a composição (${yes} contra ${no}).`)
  }

  // Com LoRA: as duas valem ao mesmo tempo. Rascunho e lote de 2.
  const diff = (/** @type {string} */ a, /** @type {string} */ b) => (readFileSync(path.join(data, 'output', a)).equals(readFileSync(path.join(data, 'output', b))) ? 0 : 1)
  const g = { file: man.file, kind: 'pose' }
  const [plain, lora] = [await make({ prompt: ask, guide: g }), await make({ prompt: ask, guide: g, loras: [{ name: 'prova_z.safetensors', strength: 1 }] })]
  const loraGraph = history()[0].graph
  fail(diff(plain.file, lora.file) && Object.values(loraGraph).some((/** @type {any} */ n) => /LoraLoader/.test(n.class_type)) && loraGraph.guide_on, 'LoRA e guia juntas não valeram.')
  const small = await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, prompt: ask, batch: 2, quality: 'draft', guide: { ...g, kind: 'edges' } })})`)
  const draft = controlSize(man.width, man.height, true)
  fail(small.length === 2 && small.every((/** @type {any} */ e) => e.width === draft.width && e.height === draft.height), `Rascunho em lote errado: ${JSON.stringify(small.map((/** @type {any} */ e) => [e.width, e.height]))}`)

  // Recusas, sem gastar geração nem deixar entrada no Histórico.
  const count = history().length
  const no = async (/** @type {any} */ more, /** @type {RegExp} */ why) => {
    const said = await refused(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, prompt: ask, ...more })})`)
    fail(why.test(said), `Recusa errada (${why}): ${said}`)
  }
  await no({ guide: { file: house.file, kind: 'pose' } }, /nenhuma pessoa/)
  await no({ guide: { imageName: 'nao-existe.png', width: 10, height: 10, kind: 'edges' } }, /não está mais/)
  await no({ guide: { imageName: '../../frames-history.json', width: 10, height: 10, kind: 'edges' } }, /não está mais/)
  await no({ guide: { file: 'nao-existe.png', kind: 'edges' } }, /./)
  await no({ guide: { kind: 'edges' } }, /Escolha a foto/)
  await no({ guide: { ...g, kind: 'outra' } }, /./)
  await no({ guide: g, imageName: first.params.request.guide.imageName }, /não as duas/)
  await no({ guide: g, template: 'image_mage_flow_turbo_t2i_int8' }, /Z-Image Turbo/)
  fail(history().length === count, 'Um pedido recusado entrou no Histórico.')

  // Pela tela: pose sem ninguém avisa; com a pessoa, a variação e o Usar ajustes trazem a guia de volta.
  await pickFile(house.file)
  await mapDone('edges')
  await click('[data-guide] [data-kind=pose]')
  await waitFor('aviso de ninguém', `!!document.querySelector('[data-nobody]')`, 60)
  await shot('152-guia-ninguem')
  await click('[data-guide-remove]')
  await waitFor('guia vazia', `document.querySelector('[data-guide]').dataset.guide !== 'pose'`, 10)
  fail(!(await js(`[...document.querySelectorAll('fieldset')].find(f => f.querySelector('.formats'))?.hidden`)), 'A proporção não voltou.')
  await pickFile(man.file)
  await mapDone('edges')
  await click('[data-guide] [data-kind=pose]')
  await mapDone('pose')
  await set('.composer textarea', 'HTMLTextAreaElement', ask, 'input')
  await sleep(300)
  // A guia escolhida se distingue das outras, e só ela.
  const looks = await js(`[...document.querySelectorAll('.guide-kinds button')].map(b => [b.dataset.kind, b.ariaPressed, getComputedStyle(b).boxShadow])`)
  const on = looks.filter((/** @type {string[]} */ l) => l[1] === 'true')
  fail(looks.length === 3 && on.length === 1 && on[0][0] === 'pose' && looks.every((/** @type {string[]} */ l) => l[1] === 'true' || l[2] !== on[0][2]), `A guia escolhida não aparece: ${JSON.stringify(looks)}`)
  await shot('153-guia-pose')
  await click('.composer .btn.primary')
  await waitFor('pose pela tela', `window.api.history().then(h => h.length === ${count + 1})`, 120)
  await sleep(1000)
  await click('[data-guide-remove]')
  await press('Variação')
  await waitFor('variação', `window.api.history().then(h => h.length === ${count + 2})`, 120)
  const [again, posed] = history()
  fail(posed.params.request.guide.kind === 'pose' && again.params.request.guide?.imageName === posed.params.request.guide.imageName && again.seed !== posed.seed && again.graph.guide_on, 'A variação perdeu a guia.')
  await sleep(1000)
  await press('Usar ajustes')
  await mapDone('pose')
  fail(await js(`document.querySelector('[data-guide] output').innerText === '100%'`), 'Usar ajustes não trouxe a força.')
  // A foto que sumiu do PC: a variação diz o motivo.
  rmSync(path.join(data, 'input', posed.params.request.guide.imageName))
  await press('Variação')
  await waitFor('motivo da foto que sumiu', `document.body.innerText.includes('A foto de guia daquela geração')`, 30)
  // Usar como guia, no menu do resultado: a imagem gerada vira a foto.
  await press('Usar como guia')
  await mapDone('edges')

  // Gerar com a foto ainda em bytes (antes de o mapa ficar pronto): o resultado guarda os ajustes, com o nome da foto no lugar deles.
  const early = await js(`(async () => {
    const m = new Image(); m.crossOrigin = 'anonymous'; m.src = 'frames://output/' + encodeURIComponent(${JSON.stringify(man.file)}); await m.decode()
    const c = new OffscreenCanvas(m.width, m.height); c.getContext('2d').drawImage(m, 0, 0)
    const image = new Uint8Array(await (await c.convertToBlob()).arrayBuffer())
    const request = { ...${JSON.stringify({ ...base, prompt: ask })}, guide: { image, width: m.width, height: m.height, kind: 'edges', strength: 0.7 } }
    return (await window.api.generate(crypto.randomUUID(), { ...request, image: null, imageName: null, params: { kind: 'image', request, ui: { prompt: 'x', style: '' } } }))[0]
  })()`)
  const kept = early.params?.request
  fail(kept?.prompt === ask && kept.guide?.imageName && !kept.guide.image && existsSync(path.join(data, 'input', kept.guide.imageName)), `Gerar antes do mapa perdeu os ajustes: ${JSON.stringify(early.params)?.slice(0, 300)}`)

  // Uma foto no palco como imagem de entrada: a guia sai, em vez de a escolha ser ignorada.
  await js(`(async () => {
    const m = new Image(); m.crossOrigin = 'anonymous'; m.src = 'frames://output/' + encodeURIComponent(${JSON.stringify(house.file)}); await m.decode()
    const c = new OffscreenCanvas(m.width, m.height); c.getContext('2d').drawImage(m, 0, 0)
    const t = new DataTransfer(); t.items.add(new File([await c.convertToBlob()], 'casa.png', { type: 'image/png' }))
    const to = document.querySelector('.composer'); if (!to) throw new Error('Campo do pedido sumiu')
    for (const type of ['dragover', 'drop']) {
      to.dispatchEvent(new DragEvent(type, { dataTransfer: t, bubbles: true, cancelable: true }))
      await new Promise(ok => setTimeout(ok, 300))
    }
  })()`)
  fail(await js(`!!document.querySelector('[data-guide-remove]')`), 'A guia deveria seguir ligada até a escolha.')
  await waitFor('foto no palco', `[...document.querySelectorAll('button')].some(b => b.innerText.trim() === "Usar como imagem de entrada")`, 20)
  await press("Usar como imagem de entrada")
  await sleep(400)
  fail(!(await js(`!!document.querySelector('[data-guide-remove]')`)), 'A guia ficou ligada junto com a imagem de entrada.')
  await set('.composer textarea', 'HTMLTextAreaElement', 'a house in the snow', 'input')
  await sleep(300)
  const was = history().length
  await click('.composer .btn.primary')
  await waitFor('imagem de entrada usada', `window.api.history().then(h => h.length === ${was + 1})`, 120)
  fail(history()[0].startImage && !history()[0].graph.guide_on, 'A imagem de entrada foi ignorada.')

  // Página Modelos: os leitores em Ferramentas, com para que servem.
  const files = await js(`window.api.modelFiles()`)
  for (const f of controlFiles('pose')) {
    const m = files.find((/** @type {any} */ x) => x.name === f.name)
    fail(m?.objective === 'tools' && m.usedBy.includes('Guiar por uma foto') && !m.use, `Modelos mostra errado ${f.name}: ${JSON.stringify(m)}`)
  }

  // Os 8 idiomas na janela mínima, com a foto escolhida.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await choose()
    await pickFile(man.file)
    await mapDone('edges')
    await js(`document.querySelector('[data-guide]').scrollIntoView({ block: 'center' })`)
    await sleep(300)
    const bad = await js(`(() => {
      const box = document.querySelector('[data-guide]'), edge = box.getBoundingClientRect().right
      return [...box.querySelectorAll('*')].filter(e => !e.closest('svg') && e.offsetParent && e.getBoundingClientRect().right > edge + 1).map(e => 'passou: ' + e.innerText?.slice(0, 30))
        .concat([...box.querySelectorAll('button')].filter(e => e.offsetParent && (e.getBoundingClientRect().height > 46 || e.scrollWidth > e.clientWidth + 1)).map(e => 'apertado: ' + e.innerText))
    })()`)
    fail(!bad.length, `${lang}: ${bad.join(' | ')}`)
    await shot(`154-guia-${lang}`)
  }
  console.log('APROVADO: guiar por uma foto.')
} catch (err) {
  await app?.shot('159-guia-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  await sleep(4000)
  clean()
}
