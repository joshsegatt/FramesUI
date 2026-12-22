// Prova do modelo por link no app real, numa pasta de dados à parte (<FRAMES_HOME>-link, apagada no fim).
// Os dois sites são de mentira (servidor local, FRAMES_TEST_LINKS), com arquivos pequenos feitos aqui: nada é baixado da internet.
// Arquivo único e vários, pasta certa, sha256, cancelar e continuar, sair da página no meio, arquivo trocado, login, mesmo nome,
// falta de espaço, link ruim, site fora do ar, pedido de agente sem escolher o arquivo, e os 8 idiomas na janela mínima.
// --live: só lê (sem baixar) uma página de verdade de cada site, para saber se as APIs ainda respondem como o app espera.
// Uso: npm run verify:link [-- --live]
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { hashFile } from '../src/engine/download.mjs'
import { readLink } from '../src/engine/link.mjs'
import { LANGS } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

if (process.argv.includes('--live')) {
  const hf = await readLink('https://huggingface.co/Comfy-Org/z_image_turbo/blob/main/split_files/vae/ae.safetensors')
  fail(hf.files[0]?.size > 1e8 && hf.files[0].sha256 && hf.license, `Hugging Face mudou: ${JSON.stringify(hf)}`)
  const cv = await readLink('https://civitai.com/models/264290?modelVersionId=1558543')
  fail(cv.files[0]?.size > 1e7 && cv.files[0].sha256 && cv.base && cv.words.length && cv.sells !== null, `Civitai mudou: ${JSON.stringify(cv).slice(0, 600)}`)
  console.log('As duas APIs respondem como o app espera.')
}

const real = framesHome()
const home = `${real}-link`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}

/** Um .safetensors com estas camadas [nome, forma] e, se pedido, enchimento. @param {[string, number[]][]} layers @param {number} [extra] @param {number} [fill] */
function tensors(layers, extra = 0, fill = 1) {
  /** @type {Record<string, unknown>} */
  const head = {}
  let at = 0
  for (const [k, shape] of layers) head[k] = { dtype: 'F32', shape, data_offsets: [at, (at += shape.reduce((a, b) => a * b, 4))] }
  if (extra) head.extra = { dtype: 'U8', shape: [extra], data_offsets: [at, (at += extra)] }
  const json = Buffer.from(JSON.stringify(head))
  const size = Buffer.alloc(8)
  size.writeBigUInt64LE(BigInt(json.length))
  return Buffer.concat([size, json, Buffer.alloc(at, fill)])
}
const sha = (/** @type {Buffer} */ b) => createHash('sha256').update(b).digest('hex')
/** LoRA do Z-Image. @param {number} [extra] @param {number} [fill] */
const lora = (extra, fill) => tensors(Array.from({ length: 30 }, (_, i) => /** @type {[string, number[]][]} */ ([[`diffusion_model.layers.${i}.attention.to_q.lora_A.weight`, [4, 3840]], [`diffusion_model.layers.${i}.attention.to_q.lora_B.weight`, [3840, 4]]])).flat(), extra, fill)

const FILES = {
  estilo: lora(),
  outro: lora(0, 2), // mesmo nome e tamanho, outro conteúdo
  vae: tensors([['decoder.conv_in.weight', [4, 4]], ['encoder.conv_in.weight', [4, 4]]]),
  misterio: tensors([['coisa.weight', [4, 4]]]),
  grande: lora(60 * 2 ** 20),
}
// Modelo de mais de 1 GB (quase todo vazio no disco): o que está no PC e outro treino, com o mesmo nome e tamanho.
const BIG = 2 ** 30 + 2 ** 20
const bigFile = path.join(models, 'loras/gigante.safetensors')
/** @type {string} */
let bigSum = ''
let slow = false
let down = false
/** @param {string} name @param {Buffer} b @param {string} [sum] */
const sib = (name, b, sum = sha(b)) => ({ rfilename: name, size: b.length, lfs: { size: b.length, sha256: sum } })
const repo = (/** @type {string} */ id, /** @type {unknown[]} */ siblings, cardData = {}) => ({ id, sha: 'a'.repeat(40), siblings, cardData })
/** @type {Record<string, unknown>} */
const PAGES = {
  '/hf/api/models/ana/estilo': repo('ana/estilo', [sib('estilo.safetensors', FILES.estilo)], { license: 'apache-2.0', base_model: 'Tongyi-MAI/Z-Image-Turbo', instance_prompt: 'estilo zorg' }),
  '/hf/api/models/bia/estilo': repo('bia/estilo', [sib('estilo.safetensors', FILES.outro)]),
  '/hf/api/models/ana/varios': repo('ana/varios', [sib('split_files/vae/meu_vae.safetensors', FILES.vae), sib('misterio.safetensors', FILES.misterio), sib('grande.safetensors', FILES.grande)]),
  '/hf/api/models/ana/trocado': repo('ana/trocado', [sib('trocado.safetensors', FILES.estilo, 'd'.repeat(64))]),
  '/hf/api/models/bia/gigante': repo('bia/gigante', [{ rfilename: 'gigante.safetensors', size: BIG, lfs: { size: BIG, sha256: 'b'.repeat(64) } }]),
  '/hf/api/models/ana/enorme': repo('ana/enorme', [{ rfilename: 'enorme.safetensors', size: 9e14, lfs: { size: 9e14, sha256: 'e'.repeat(64) } }]),
  '/civitai/api/v1/models/7': { id: 7, name: 'Estilo do Civitai', type: 'LORA', creator: { username: 'caio' }, allowCommercialUse: ['RentCivit'], modelVersions: [{ id: 70, name: 'v1', baseModel: 'Pony', trainedWords: ['zug'], files: [{ id: 700, name: 'fechado.safetensors', sizeKB: 2000, type: 'Model', primary: true }] }] },
}
/** @type {Record<string, Buffer>} */
const BYTES = { 'ana/estilo': FILES.estilo, 'bia/estilo': FILES.outro, 'ana/trocado': FILES.estilo, 'ana/enorme': FILES.estilo, 'ana/gigante': FILES.estilo, 'bia/gigante': FILES.estilo, 'meu_vae.safetensors': FILES.vae, 'misterio.safetensors': FILES.misterio, 'grande.safetensors': FILES.grande }
const srv = createServer(async (req, res) => {
  const where = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/\/revision\/main$/, '')
  if (down) return void res.writeHead(503).end('{}')
  if (PAGES[where]) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(PAGES[where]))
  if (where.startsWith('/civitai/api/download/')) return void res.writeHead(401).end('{}')
  const m = /^\/hf\/(\w+\/\w+)\/resolve\/a{40}\/(.+)$/.exec(where)
  const b = m && (BYTES[m[1]] ?? BYTES[path.posix.basename(m[2])])
  if (!b) return void res.writeHead(404).end('{}')
  const r = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '')
  const from = Number(r?.[1] ?? 0)
  const to = Math.min(Number(r?.[2] ?? b.length - 1) + 1, b.length)
  res.writeHead(206, { 'content-range': `bytes ${from}-${to - 1}/${b.length}`, etag: '"1"' })
  for (let at = from; at < to && !res.destroyed; at += 2 ** 18) {
    res.write(b.subarray(at, Math.min(to, at + 2 ** 18)))
    if (slow) await sleep(150)
  }
  res.end()
})
await new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(null)))

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models/loras', 'models/checkpoints']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
writeFileSync(bigFile, FILES.estilo)
truncateSync(bigFile, BIG)
bigSum = await hashFile(bigFile)
PAGES['/hf/api/models/ana/gigante'] = repo('ana/gigante', [{ rfilename: 'gigante.safetensors', size: BIG, lfs: { size: BIG, sha256: bigSum } }])
process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_LANG = ''
process.env.FRAMES_TEST_LIBRARY = path.join(home, 'resultados')
process.env.FRAMES_TEST_LINKS = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (srv.address()).port}`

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
  const set = (/** @type {string} */ sel, /** @type {string} */ proto, /** @type {string} */ value, /** @type {string} */ event) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('Controle sumiu: ' + ${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('${event}', { bubbles: true })) })()`)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); if (e.disabled) throw new Error('Botão desligado: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const BOX = '[data-model-link]'
  const GO = `${BOX} footer .btn.primary`
  const text = () => js(`document.querySelector('${BOX}').innerText`)
  /** Cola um link e espera a resposta (cartão ou erro). @param {string} link */
  const look = async link => {
    await set(`${BOX} input`, 'HTMLInputElement', link, 'input')
    await sleep(100)
    await click(`${BOX} button[type=submit]`)
    await sleep(150)
    await waitFor(`resposta de ${link}`, `!!document.querySelector('.model-link-found:not([aria-busy]), ${BOX} .error')`, 30)
  }
  const done = (/** @type {string} */ what) => waitFor(what, `!!document.querySelector('.model-link-done')`, 60)
  const same = (/** @type {string} */ file, /** @type {Buffer} */ b) => existsSync(path.join(models, file)) && sha(readFileSync(path.join(models, file))) === sha(b)

  await setLang('pt-BR')
  await nav('models')
  await waitFor('cartão do link', `!!document.querySelector('${BOX}')`, 20)

  // Um arquivo: o que o site e o arquivo dizem, o download e a lista de LoRAs da aba Imagem sem reabrir nada.
  await look('https://huggingface.co/ana/estilo')
  const first = await text()
  for (const t of ['ana · Hugging Face', 'apache-2.0', 'Tongyi-MAI/Z-Image-Turbo', 'estilo zorg', 'estilo.safetensors']) fail(first.includes(t), `Faltou "${t}" no cartão: ${first}`)
  fail((await js(`document.querySelector('[data-link-folder]').value`)) === 'loras', 'A pasta deveria ser a de LoRAs.')
  await shot('130-link-lido')
  await click(GO)
  await done('LoRA baixada')
  fail(same('loras/estilo.safetensors', FILES.estilo), 'O arquivo baixado não é igual ao do site.')
  await waitFor('LoRA na lista da página', `[...document.querySelectorAll('.model-file')].some(e => e.innerText === 'estilo.safetensors')`, 20)
  fail((await js(`window.api.boot().then(b => b.loras.includes('estilo.safetensors'))`)) === true, 'O motor não vê a LoRA nova.')

  // Outro arquivo com o mesmo nome e tamanho não é confundido com o que já está no PC, nem o troca.
  await look('bia/estilo')
  fail((await text()).includes('estilo-2.safetensors') && !(await js(`!!document.querySelector('.model-link-done')`)), `Confundiu dois arquivos de mesmo nome: ${await text()}`)
  await click(GO)
  await done('segundo arquivo de mesmo nome')
  fail(same('loras/estilo-2.safetensors', FILES.outro) && same('loras/estilo.safetensors', FILES.estilo), 'Um arquivo trocou o outro.')
  await look('ana/estilo')
  fail(await js(`!!document.querySelector('.model-link-done')`), 'O que já está no PC deveria aparecer assim.')

  // O mesmo acima de 1 GB: só o sha256 diz se é este o arquivo.
  await look('bia/gigante')
  fail((await text()).includes('gigante-2.safetensors') && !(await js(`!!document.querySelector('.model-link-done')`)), `Outro treino de mais de 1 GB passou por já baixado: ${await text()}`)
  await look('ana/gigante')
  fail(await js(`!!document.querySelector('.model-link-done')`), 'O modelo de mais de 1 GB que já está no PC deveria aparecer assim.')

  // Vários arquivos: escolher primeiro; o que não diz o tipo pede o tipo.
  await look('https://huggingface.co/ana/varios')
  fail(!(await js(`!!document.querySelector('${GO}')`)), 'Com vários arquivos, nada deveria estar pronto para baixar.')
  await shot('131-link-varios')
  await set('[data-link-file]', 'HTMLSelectElement', 'misterio.safetensors', 'change')
  await waitFor('arquivo sem tipo', `document.querySelector('[data-link-folder]')?.value === '' && document.querySelector('${GO}')?.disabled`, 20)
  await set('[data-link-file]', 'HTMLSelectElement', 'split_files/vae/meu_vae.safetensors', 'change')
  await waitFor('VAE reconhecido', `document.querySelector('[data-link-folder]')?.value === 'vae' && !document.querySelector('${GO}').disabled`, 20)
  await click(GO)
  await done('VAE baixado')
  fail(same('vae/meu_vae.safetensors', FILES.vae), 'O VAE não foi para a pasta dele.')

  // Cancelar, continuar, sair da página no meio e voltar.
  slow = true
  await set('[data-link-file]', 'HTMLSelectElement', 'grande.safetensors', 'change')
  await waitFor('arquivo grande', `document.querySelector('[data-link-folder]')?.value === 'loras' && !document.querySelector('${GO}').disabled`, 20)
  await click(GO)
  const pct = () => js(`Number(document.querySelector('.model-link-run [role=progressbar]')?.getAttribute('aria-valuenow') ?? -1)`)
  await waitFor('andamento', `Number(document.querySelector('.model-link-run [role=progressbar]')?.getAttribute('aria-valuenow')) >= 10`, 60)
  await shot('132-link-baixando')
  await click('.model-link-run .btn')
  await waitFor('cancelado', `!document.querySelector('.model-link-run') && /cancelado/i.test(document.querySelector('${BOX} .error')?.innerText ?? '')`, 20)
  fail(!existsSync(path.join(models, 'loras/grande.safetensors')) && existsSync(path.join(models, 'loras/grande.safetensors.part.json')), 'Cancelar deveria guardar só o pedaço.')
  await click(GO)
  await waitFor('continuando', `!!document.querySelector('.model-link-run')`, 20)
  await sleep(1500)
  const again = await pct()
  fail(again >= 10, `Continuar recomeçou do zero: ${again}%`)
  await nav('templates')
  await sleep(500)
  await nav('models')
  await waitFor('andamento depois de sair e voltar', `!!document.querySelector('.model-link-run [role=progressbar]')`, 20)
  slow = false
  await waitFor('grande pronto', `!document.querySelector('.model-link-run') && [...document.querySelectorAll('.model-file')].some(e => e.innerText === 'grande.safetensors')`, 120)
  fail(same('loras/grande.safetensors', FILES.grande), 'O arquivo continuado não é igual ao do site.')

  // O que dá errado.
  await look('ana/trocado')
  await click(GO)
  await waitFor('arquivo trocado recusado', `/corrompid/i.test(document.querySelector('${BOX} .error')?.innerText ?? '')`, 30)
  fail(!existsSync(path.join(models, 'loras/trocado.safetensors')) && !existsSync(path.join(models, 'loras/trocado.safetensors.part')), 'O arquivo trocado ficou no disco.')
  await look('https://civitai.com/models/7')
  const locked = await text()
  fail(locked.includes('O autor não permite') && locked.includes('zug') && (await js(`!!document.querySelector('[data-locked]')`)) && !(await js(`!!document.querySelector('${GO}')`)), `O aviso de login não apareceu: ${locked}`)
  await shot('133-link-login')
  await look('ana/enorme')
  fail(await js(`!!document.querySelector('[data-space]')`), 'Sem espaço no disco, faltou o aviso.')
  for (const [link, want] of [['https://example.com/x', /Cole o link/], ['ana/nada', /não tem um modelo público/]]) {
    await look(String(link))
    fail(/** @type {RegExp} */ (want).test(await js(`document.querySelector('${BOX} .error').innerText`)), `Mensagem errada para ${link}`)
  }
  down = true
  await look('ana/fora')
  fail(/503/.test(await js(`document.querySelector('${BOX} .error').innerText`)), 'Site fora do ar sem mensagem.')
  down = false

  // Direto na ação, como um agente chamaria: sem escolher, com arquivo que não existe e com página de outro site.
  const refused = (/** @type {string} */ call) => js(`${call}.then(() => '', e => String(e.message))`)
  fail(await refused(`window.api.linkDownload({ link: 'ana/varios' })`), 'Sem escolher o arquivo, deveria recusar.')
  fail(await refused(`window.api.linkDownload({ link: 'ana/varios', pick: '../../x.safetensors' })`), 'Arquivo fora do link deveria ser recusado.')
  fail(await refused(`window.api.linkDownload({ link: 'ana/estilo', folder: '../..' })`), 'Pasta desconhecida deveria ser recusada.')
  fail(await refused(`window.api.linkOpen('https://example.com/')`), 'Só as páginas dos dois sites abrem.')

  // Os 8 idiomas na janela mínima: nada passa da caixa, nenhum botão quebra em duas linhas.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of Object.keys(LANGS)) {
    await setLang(lang)
    await nav('models')
    await waitFor('cartão do link', `!!document.querySelector('${BOX}')`, 20)
    for (const link of ['ana/varios', 'https://civitai.com/models/7', 'ana/enorme']) {
      await look(link)
      const bad = await js(`(() => {
        const box = document.querySelector('${BOX}'), edge = box.getBoundingClientRect().right - 20
        return [...box.querySelectorAll('*')].filter(e => !e.closest('select, svg') && e.getBoundingClientRect().right > edge).map(e => 'passou: ' + e.className + ' ' + e.innerText?.slice(0, 30))
          .concat([...box.querySelectorAll('.btn')].filter(e => e.getBoundingClientRect().height > 46 || e.scrollWidth > e.clientWidth + 1).map(e => 'apertado: ' + e.innerText))
      })()`)
      fail(!bad.length, `${lang}, ${link}: ${bad.join(' | ')}`)
    }
    await shot(`134-link-${lang}`)
  }
  console.log('APROVADO: modelo por link.')
} finally {
  app?.close()
  srv.closeAllConnections()
  srv.close()
  await sleep(3000)
  clean()
}
