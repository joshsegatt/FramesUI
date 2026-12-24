// Prova das LoRAs no app real, numa pasta de dados à parte (<FRAMES_HOME>-loras, apagada no fim).
// 1. Pelo caminho da tela: Krea-2 com uma LoRA de verdade (krea2_darkbrush) e o painel (somar, força, aviso de outro modelo, tirar,
//    palavras de ativação, arquivo que sumiu, "Usar ajustes").
// 2. Em cada modelo do PC (Z-Image, FLUX.2 Klein, Mage-Flow, SDXL e o vídeo Wan 2.2 5B), com LoRAs pequenas feitas aqui na forma das
//    camadas de cada um: com a mesma seed, a LoRA muda a imagem, duas mudam diferente de uma, força 0 e LoRA de outro modelo não mudam nada.
// As LoRAs feitas aqui são ruído: provam que o motor aplica, não que ficam bonitas.
// Uso: npm run verify:loras   (precisa dos modelos acima e da krea2_darkbrush.safetensors)
import { existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep, tune } from './cdp.mjs'

const real = framesHome()
const home = `${real}-loras`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const realModels = path.join(enginePaths(real, kind).data, 'models')
const lorasDir = path.join(data, 'models/loras')
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

/** Uma LoRA de ruído (posto 4) nas camadas pedidas: [nome, entrada, saída]. @param {string} name @param {[string, number, number][]} layers @param {Record<string, string>} [meta] @param {[string, string]} [ends] */
function makeLora(name, layers, meta = {}, ends = ['lora_A.weight', 'lora_B.weight']) {
  /** @type {Record<string, unknown>} */
  const head = { __metadata__: { format: 'pt', ...meta } }
  const parts = []
  let at = 0
  let seed = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
  const next = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 0.12
  for (const [k, i, o] of layers)
    for (const [end, shape] of /** @type {const} */ ([[ends[0], [4, i]], [ends[1], [o, 4]]])) {
      const f = Float32Array.from({ length: shape[0] * shape[1] }, next)
      head[`${k}.${end}`] = { dtype: 'F32', shape, data_offsets: [at, (at += f.byteLength)] }
      parts.push(Buffer.from(f.buffer))
    }
  const json = Buffer.from(JSON.stringify(head))
  const size = Buffer.alloc(8)
  size.writeBigUInt64LE(BigInt(json.length))
  writeFileSync(path.join(lorasDir, name), Buffer.concat([size, json, ...parts]))
}
/** @param {number} n @param {(i: number) => [string, number, number][]} of */
const blocks = (n, of) => Array.from({ length: n }, (_, i) => of(i)).flat()

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
for (const d of readdirSync(realModels)) {
  const from = path.join(realModels, d)
  if (!statSync(from).isDirectory() || d === 'loras') continue
  mkdirSync(path.join(data, 'models', d), { recursive: true })
  for (const f of readdirSync(from)) if (statSync(path.join(from, f)).isFile()) linkSync(path.join(from, f), path.join(data, 'models', d, f))
}
mkdirSync(lorasDir, { recursive: true })
const BRUSH = 'krea2_darkbrush.safetensors'
linkSync(path.join(realModels, 'loras', BRUSH), path.join(lorasDir, BRUSH))
const z = (/** @type {number} */ i) => /** @type {[string, number, number][]} */ (['to_q', 'to_v', 'to_out.0'].map(k => [`diffusion_model.layers.${i}.attention.${k}`, 3840, 3840]))
makeLora('zimage_a.safetensors', blocks(30, z), { 'modelspec.trigger_phrase': 'zorgstyle' })
makeLora('zimage_b.safetensors', blocks(30, z))
const k = (/** @type {number} */ i) => /** @type {[string, number, number][]} */ ([[`diffusion_model.single_blocks.${i}.linear1`, 3072, 27648], [`diffusion_model.single_blocks.${i}.linear2`, 12288, 3072]])
makeLora('klein_a.safetensors', blocks(20, k))
makeLora('klein_b.safetensors', blocks(20, k))
const m = (/** @type {number} */ i) => /** @type {[string, number, number][]} */ (['to_q', 'to_v'].map(x => [`diffusion_model.transformer_blocks.${i}.attn.${x}`, 3072, 3072]))
makeLora('mage_a.safetensors', blocks(12, m))
makeLora('mage_b.safetensors', blocks(12, m))
const x = (/** @type {number} */ i) => /** @type {[string, number, number][]} */ ([[`lora_unet_input_blocks_8_1_transformer_blocks_${i}_attn2_to_k`, 2048, 1280], [`lora_unet_input_blocks_8_1_transformer_blocks_${i}_attn1_to_q`, 1280, 1280]])
makeLora('sdxl_a.safetensors', blocks(10, x), {}, ['lora_down.weight', 'lora_up.weight'])
makeLora('sdxl_text.safetensors', [...blocks(10, x), ...blocks(12, i => [[`lora_te1_text_model_encoder_layers_${i}_mlp_fc1`, 768, 3072]])], {}, ['lora_down.weight', 'lora_up.weight'])
const w = (/** @type {number} */ i) => /** @type {[string, number, number][]} */ (['q', 'v', 'o'].map(n => [`diffusion_model.blocks.${i}.self_attn.${n}`, 3072, 3072]))
makeLora('wan_a.safetensors', blocks(30, w))
writeFileSync(path.join(lorasDir, 'estragada.safetensors'), 'isto não é um modelo')
writeFileSync(path.join(data, 'frames-history.json'), '[]')
process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_TEST_LIBRARY = path.join(home, 'resultados')

/** @type {any} */
let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 300)
  /** @param {string} selector @param {string} proto @param {string} value @param {string} event */
  const set = (selector, proto, value, event) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Controle sumiu: ' + ${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('${event}', { bubbles: true })) })()`)
  const click = (/** @type {string} */ sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('Botão sumiu: ' + ${JSON.stringify(sel)}); e.click() })()`)
  const history = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
  const rows = () => js(`[...document.querySelectorAll('.lora')].map(r => r.dataset.lora + ' ' + r.querySelector('output').innerText + (r.querySelector('.warn') ? ' !' : ''))`)
  const add = (/** @type {string} */ name) => set('[data-loras] select', 'HTMLSelectElement', name, 'change').then(() => sleep(200))

  // ---- 2. Cada modelo, pela mesma ação da tela
  /** Diferença média por ponto (0 a 255) entre dois arquivos; vídeo, pelo primeiro quadro. */
  const diff = (/** @type {string} */ a, /** @type {string} */ b) =>
    js(`(async () => {
      const read = async f => {
        const url = 'frames://output/' + encodeURIComponent(f)
        const c = new OffscreenCanvas(256, 256), g = c.getContext('2d')
        if (/\\.png$/.test(f)) { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = url; await i.decode(); g.drawImage(i, 0, 0, 256, 256) }
        else { const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.src = url; await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('vídeo')) }); v.currentTime = 0.5; await new Promise(ok => { v.onseeked = ok }); g.drawImage(v, 0, 0, 256, 256) }
        return g.getImageData(0, 0, 256, 256).data
      }
      const [p, q] = [await read(${JSON.stringify(a)}), await read(${JSON.stringify(b)})]
      let sum = 0
      for (let i = 0; i < p.length; i++) sum += Math.abs(p[i] - q[i])
      return Math.round(sum / p.length * 1e6) / 1e6
    })()`)
  const base = { prompt: 'a red fox sitting in fresh snow, photo', add: '', negative: '', format: '1:1', quality: 'full', steps: 20, batch: 1, cfg: 6, sampler: 'balanced', seed: 77 }
  const image = async (/** @type {any} */ of, /** @type {any[]} */ loras) => (await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, model: '', ...of, loras })})`))[0]
  const one = (/** @type {string} */ name, strength = 1) => [{ name: `${name}.safetensors`, strength }]
  for (const [title, of, a, b] of /** @type {const} */ ([
    ['Z-Image', { template: 'image_z_image_turbo_int8' }, 'zimage_a', 'zimage_b'],
    ['FLUX.2 Klein', { template: 'image_flux2_klein_text_to_image' }, 'klein_a', 'klein_b'],
    ['Mage-Flow', { template: 'image_mage_flow_turbo_t2i_int8' }, 'mage_a', 'mage_b'],
    ['SDXL', { model: 'juggernautXL_v8Rundiffusion.safetensors' }, 'sdxl_a', 'sdxl_text'],
  ])) {
    const list = await js(`window.api.loras(${JSON.stringify(of)})`)
    const fits = list.loras.filter((/** @type {any} */ l) => l.fits === 'fits').map((/** @type {any} */ l) => l.name).sort()
    fail(fits.join() === `${a}.safetensors,${b}.safetensors`, `${title}: as LoRAs dele deveriam ser só as duas feitas para ele: ${JSON.stringify(list)}`)
    fail(list.loras.find((/** @type {any} */ l) => l.name === 'estragada.safetensors')?.fits === 'unknown', `${title}: arquivo estragado deveria ficar sem conferir.`)
    const plain = await image(of, [])
    const wrong = await image(of, one(title === 'Z-Image' ? 'klein_a' : 'zimage_a'))
    const zero = await image(of, one(a, 0))
    const first = await image(of, one(a))
    const both = await image(of, [...one(a), ...one(b)])
    const again = await image(of, [])
    const d = { outro: await diff(plain.file, wrong.file), zero: await diff(plain.file, zero.file), uma: await diff(plain.file, first.file), duas: await diff(first.file, both.file), depois: await diff(plain.file, again.file) }
    console.log(`${title}:`, JSON.stringify(d), `| ${plain.seconds} s sem, ${first.seconds} s com a primeira, ${both.seconds} s com duas`)
    fail(d.outro < 0.5 && d.zero < 0.5, `${title}: LoRA de outro modelo ou com força 0 mudou a imagem.`)
    fail(d.uma > 1 && d.duas > 1, `${title}: a LoRA não mudou a imagem.`)
    fail(d.depois < 0.5, `${title}: tirar a LoRA deveria voltar à imagem de antes.`)
  }
  const clip = { prompt: base.prompt, add: '', negative: '', format: '1:1', quality: 'draft', seconds: 2, steps: 10, seed: 77, image: null }
  const video = async (/** @type {any[]} */ loras) => js(`window.api.generateVideo(crypto.randomUUID(), ${JSON.stringify({ ...clip, loras })})`)
  const [v0, v1] = [await video([]), await video(one('wan_a'))]
  const moved = await diff(v0.file, v1.file)
  console.log('Wan 2.2 5B:', moved, `| ${v0.seconds} s sem, ${v1.seconds} s com`)
  fail(moved > 1, 'Wan 2.2 5B: a LoRA não mudou o vídeo.')
  const refused = await js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ ...base, model: '', template: 'image_z_image_turbo_int8', loras: one('nao_existe') })}).then(() => '', e => e.message)`)
  fail(/nao_existe/.test(refused), `LoRA que não existe deveria ser recusada pelo nome: ${refused}`)

  // ---- 1. A tela, com a LoRA de verdade
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await waitFor('aba Imagem', `!!document.querySelector('.panel select[aria-label="Modelo"]')`, 20)
  await set('.panel select[aria-label="Modelo"]', 'HTMLSelectElement', 'tpl:image_z_image_turbo_int8', 'change')
  await tune(js)
  await js(`[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === 'Avançado').click()`)
  await waitFor('lista de LoRAs', `!!document.querySelector('[data-loras] select')`, 20)
  const groups = await js(`[...document.querySelectorAll('[data-loras] optgroup')].map(g => g.label + ': ' + g.children.length)`)
  console.log('grupos:', groups.join(' | '))
  fail(groups[0] === 'Para este modelo: 2' && groups.length === 3, `Os grupos da lista: ${groups}`)
  await add('zimage_a.safetensors')
  await add(BRUSH)
  fail((await rows()).join() === `zimage_a.safetensors 1,00,${BRUSH} 1,00 !`, `As linhas: ${await rows()}`)
  await click('.lora-words')
  await sleep(200)
  fail((await js(`document.querySelector('.composer textarea').value`)).includes('zorgstyle') && !(await js(`!!document.querySelector('.lora-words')`)), 'As palavras de ativação deveriam ir para o pedido e o botão sair.')
  await js(`document.querySelector('[data-loras]').scrollIntoView({ block: 'center' })`)
  await shot('120-loras-aviso')
  // Cada modelo com as suas.
  await tune(js)
  await js(`[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === 'Básico').click()`)
  await waitFor('aviso no Básico', `/2 LoRAs/.test(document.querySelector('[data-lora-chip]')?.innerText ?? '')`, 5)
  await shot('121-loras-basico')
  await set('.panel select[aria-label="Modelo"]', 'HTMLSelectElement', 'tpl:image_krea2_turbo_t2i_int8', 'change')
  await sleep(400)
  fail(!(await js(`!!document.querySelector('[data-lora-chip]')`)), 'Trocar de modelo não deveria levar as LoRAs.')
  await tune(js)
  await js(`[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === 'Avançado').click()`)
  await waitFor('lista do Krea-2', `document.querySelector('[data-loras] optgroup')?.label === 'Para este modelo'`, 20)
  await set('.composer textarea', 'HTMLTextAreaElement', 'um castelo numa colina ao entardecer', 'input')
  await js(`(() => { const i = document.querySelector('.panel input[aria-label="Seed"]'); if (!i) throw new Error('Seed sumiu'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '5'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const make = async () => {
    const before = history().length
    await click('.composer .btn.primary')
    for (let i = 0; i < 300 && history().length === before; i++) {
      if (await js(`!!document.querySelector('.error')`)) throw new Error(`Gerar falhou: ${await js(`document.querySelector('.error').innerText`)}`)
      await sleep(1000)
    }
    fail(history().length > before, 'A imagem não ficou pronta.')
    await sleep(1500)
    return history()[0]
  }
  const plain = await make()
  await shot('122-krea-sem-lora')
  await add(BRUSH)
  fail((await rows()).join() === `${BRUSH} 1,00`, `A LoRA do Krea-2 não deveria ter aviso: ${await rows()}`)
  await set('.lora input[type=range]', 'HTMLInputElement', '0.8', 'input')
  await sleep(200)
  const brushed = await make()
  await js(`document.querySelector('[data-loras]').scrollIntoView({ block: 'center' })`)
  await shot('123-krea-com-lora')
  console.log('Krea-2 com darkbrush 0,8:', await diff(plain.file, brushed.file), `| ${plain.seconds} s sem, ${brushed.seconds} s com`)
  fail((await diff(plain.file, brushed.file)) > 3, 'A darkbrush não mudou a imagem do Krea-2.')
  fail(JSON.stringify(brushed.params.request.loras) === JSON.stringify([{ name: BRUSH, strength: 0.8 }]) && brushed.graph.frames_lora1?.inputs.strength_model === 0.8, 'A LoRA e a força deveriam ficar guardadas no resultado.')

  // Tirar, e "Usar ajustes" traz de volta.
  await click('.lora-head button')
  await sleep(200)
  fail((await rows()).length === 0, 'Remover deveria tirar a linha.')
  await js(`(() => { const b = [...document.querySelectorAll('button')].find(b => /^Usar (ajustes|configurações)/.test(b.innerText.trim())); if (!b) throw new Error('Usar ajustes sumiu'); b.click() })()`)
  await waitFor('LoRA de volta', `document.querySelector('.lora')?.dataset.lora === ${JSON.stringify(BRUSH)}`, 10)
  fail((await rows()).join() === `${BRUSH} 0,80`, `Usar ajustes deveria trazer a força: ${await rows()}`)

  // Arquivo que sai da pasta: a linha avisa quando a janela volta ao foco, e gerar diz o motivo.
  // No Z-Image, que guardou as suas: a darkbrush é arquivo do próprio fluxo do Krea-2, e sem ela o modelo inteiro fica incompleto.
  await tune(js)
  await js(`[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === 'Básico').click()`)
  await sleep(300)
  await set('.panel select[aria-label="Modelo"]', 'HTMLSelectElement', 'tpl:image_z_image_turbo_int8', 'change')
  await tune(js)
  await js(`[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === 'Avançado').click()`)
  await sleep(400)
  fail((await rows())[0] === 'zimage_a.safetensors 1,00', `O Z-Image deveria guardar as LoRAs dele: ${await rows()}`)
  renameSync(path.join(lorasDir, 'zimage_a.safetensors'), path.join(home, 'zimage_a.safetensors'))
  await js(`window.dispatchEvent(new Event('focus'))`)
  await waitFor('aviso de arquivo que sumiu', `!!document.querySelector('[data-lora="zimage_a.safetensors"] .warn')`, 15)
  fail(await js(`!document.querySelector('.composer .btn.primary').disabled`), 'Gerar deveria continuar ligado.')
  await click('.composer .btn.primary')
  await waitFor('motivo ao gerar', `/zimage_a/.test(document.querySelector('.error')?.innerText ?? '')`, 20)
  await shot('124-lora-sumiu')

  // Aba Vídeo e Modo App têm o mesmo painel.
  await js('document.querySelectorAll(".top .tabs button")[1].click()')
  await waitFor('aba Vídeo', `!!document.querySelector('select[aria-label="Modelo de vídeo"]')`, 20)
  await waitFor('LoRAs no vídeo', `[...document.querySelectorAll('[data-loras] optgroup')][0]?.label === 'Para este modelo' && document.querySelector('[data-loras] optgroup').children[0]?.value === 'wan_a.safetensors'`, 20)
  await set('select[aria-label="Modelo de vídeo"]', 'HTMLSelectElement', 'video_causal_forcing_i2v', 'change')
  await waitFor('LoRAs no Modo App', `!!document.querySelector('.app-head') && !!document.querySelector('[data-loras] select')`, 30)
  await js(`document.querySelector('[data-loras]').scrollIntoView({ block: 'center' })`)
  await shot('125-loras-modo-app')
  console.log('APROVADO: LoRAs em cada modelo e no painel.')
} finally {
  app?.close()
  await sleep(3000)
  clean()
}
