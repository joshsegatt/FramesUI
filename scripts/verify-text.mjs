// Prova dos modelos de texto por nível de PC no app real, numa pasta de dados à parte (a do usuário não é tocada; os modelos entram
// por link do disco):
// 1. Ajustes > Desempenho mostra a lista, o Automático usa o Gemma E4B e o E2B, que falta, tem o botão de baixar.
// 2. Baixar pelo botão (só os 40 MB finais, o resto já está lá), cancelar no meio e continuar; baixar não troca a escolha.
// 3. Escolher o E2B vale no Carrossel e não no Agente, e o plano feito diz isso no registro; apagado do disco, volta ao automático.
// 4. Melhorar o prompt em português: com o Upsampler, com texto entre aspas (vai no de sempre), com estilo, e na escolha "tradução".
// 5. Reabrindo como placa de 8 GB, o Automático fica com os leves.
// 6. Só com o E2B, vindo da pasta "clip" de outra instalação, a tela diz que o Carrossel tem modelo e o Agente e o Studio não; sem o Upsampler, a parte dele some.
// Uso: npm run verify:text   (precisa do motor, do Z-Image Turbo Int8, do Qwen3-VL 4B, dos dois Gemma e do Upsampler no PC)
import { closeSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { PROMPT_MODELS, TEXT_MODELS } from '../src/engine/textmodels.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-text`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(enginePaths(real, kind).data, 'models')
const settingsFile = path.join(data, 'frames-settings.json')
const file = (/** @type {string} */ id) => /** @type {any} */ ([...TEXT_MODELS, ...PROMPT_MODELS].find(m => m.id === id)).file
const clean = () => {
  if (existsSync(engineLink)) unlinkSync(engineLink) // só o atalho: o motor de verdade fica
  rmSync(home, { recursive: true, force: true })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input', 'models/vae', 'models/text_encoders', 'models/diffusion_models']) mkdirSync(path.join(data, d), { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
const E2B = path.join(data, 'models/text_encoders', file('gemma-e2b'))
for (const f of ['text_encoders/qwen_3_4b_fp8_mixed.safetensors', 'diffusion_models/z_image_turbo_int8_convrot.safetensors', 'vae/ae.safetensors', ...['qwen3vl-4b', 'gemma-e4b', 'flux3-upsampler'].map(id => `text_encoders/${file(id)}`)]) linkSync(path.join(models, f), path.join(data, 'models', f))
{
  // O E2B sem os 40 MB do fim, como um download que parou.
  const from = path.join(models, 'text_encoders', file('gemma-e2b'))
  const [a, b] = [openSync(from, 'r'), openSync(`${E2B}.part`, 'w')]
  const buf = Buffer.alloc(16 * 2 ** 20)
  for (let left = statSync(from).size - 40 * 2 ** 20; left > 0; ) {
    const n = readSync(a, buf, 0, Math.min(left, buf.length), null)
    writeSync(b, buf, 0, n)
    left -= n
  }
  closeSync(a)
  closeSync(b)
}

process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
const log = () => (existsSync(path.join(data, 'logs', 'frames.log')) ? readFileSync(path.join(data, 'logs', 'frames.log'), 'utf8') : '')
const saved = () => JSON.parse(readFileSync(settingsFile, 'utf8'))

/** @type {Awaited<ReturnType<typeof launch>> | undefined} */
let app
/** Abre o app e a parte de modelos de texto em Ajustes. */
async function open(rows = 6) {
  app = await launch()
  await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await settings(rows)
}
async function settings(rows = 6) {
  const { js, waitFor } = /** @type {NonNullable<typeof app>} */ (app)
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Ajustes'); if (!b) throw new Error('Item da lateral sumiu: Ajustes'); b.click() })()`)
  await waitFor('Ajustes', `!!document.querySelector('.set-tabs [data-tab=performance]')`, 20)
  await js(`document.querySelector('.set-tabs [data-tab=performance]').click()`)
  await waitFor('lista de modelos de texto', `document.querySelectorAll('[data-model]').length >= ${rows}`, 20)
  await js(`document.querySelector('[data-model=auto][data-group=text]').scrollIntoView({ block: 'center' })`)
  await sleep(500)
}
const row = (/** @type {string} */ id) => `document.querySelector('[data-model=${JSON.stringify(id)}]')`
/** A linha "Em uso agora" de um grupo: textos ou pedido de imagem (entre os dois fica a de quem confere os quadros). */
const status = (group = 'text') => /** @type {any} */ (app).js(`document.querySelector('.set-card:has([data-group=${group}]) .set-status').innerText`)

try {
  await open()
  let { js, shot, waitFor } = /** @type {NonNullable<typeof app>} */ (app)

  // 1. A lista.
  console.log('textos:', await status(), '| pedido:', await status('prompt'))
  fail(/Gemma 4 E4B no Agente, Gemma 4 E4B no Carrossel, Qwen3-VL 4B no Estúdio/.test(await status()), 'Com 12 GB ou mais, o Automático deveria usar o Gemma 4 E4B no Agente e no Carrossel.')
  fail(/FLUX 3 Prompt Upsampler/.test(await status('prompt')), 'O Automático deveria melhorar o pedido com o Upsampler.')
  fail(await js(`${row('gemma-e2b')}.tagName === 'DIV' && /Baixar/.test(${row('gemma-e2b')}.innerText)`), 'O E2B falta: deveria ter o botão de baixar e não o rádio.')
  await shot('120-modelos-de-texto')

  // 2. Baixar, cancelar e continuar.
  const get = `[...${row('gemma-e2b')}.querySelectorAll('button')][0]`
  await js(`${get}.click()`)
  await waitFor('download começou', `/Cancelar/.test(${row('gemma-e2b')}.innerText)`, 10)
  await js(`${get}.click()`)
  await waitFor('download cancelado', `/Baixar/.test(${row('gemma-e2b')}.innerText) || ${row('gemma-e2b')}.tagName === 'BUTTON'`, 30)
  if (await js(`${row('gemma-e2b')}.tagName === 'DIV'`)) {
    fail(/continuar de onde parou/.test(await js(`${row('gemma-e2b')}.innerText`)), 'Cancelado, o aviso deveria aparecer na linha do modelo.')
    await js(`${get}.click()`)
    await waitFor('andamento do download', `/%/.test(${row('gemma-e2b')}.innerText) || ${row('gemma-e2b')}.tagName === 'BUTTON'`, 60)
    if (await js(`${row('gemma-e2b')}.tagName === 'DIV'`)) await shot('121-baixando')
    await waitFor('E2B baixado', `${row('gemma-e2b')}.tagName === 'BUTTON'`, 600)
  }
  fail(statSync(E2B).size === TEXT_MODELS[0].size, 'O arquivo baixado não tem o tamanho da lista.')
  fail(/Gemma 4 E4B no Agente, Gemma 4 E4B no Carrossel, Qwen3-VL 4B no Estúdio/.test(await status()), 'Baixar o E2B não deveria trocar o que está em uso.')

  // 3. A escolha.
  await js(`${row('gemma-e2b')}.click()`)
  await waitFor('E2B escolhido', `${row('gemma-e2b')}.getAttribute('aria-checked') === 'true'`, 10)
  console.log('com o E2B:', await status())
  fail(/E4B no Agente, Gemma 4 E2B no Carrossel, Qwen3-VL 4B no Estúdio/.test(await status()), 'O E2B deveria valer só no Carrossel.')
  fail(saved().textModel === 'gemma-e2b', 'A escolha não foi gravada.')
  await shot('122-escolhido')
  const plan = () => js(`window.api.carouselPlan({ brief: 'como guardar café em casa', slides: 5, format: '4:5', anchors: [] }).then(p => p.slides.length)`)
  fail((await plan()) === 5, 'O plano deveria ter 5 slides.')
  fail(/Carousel: plan with 5 slides.*\(Gemma 4 E2B\)/.test(log()), 'O plano deveria ter saído do E2B.')
  unlinkSync(E2B)
  await js(`document.querySelector('.set-tabs [data-tab=general]').click()`)
  await settings()
  fail((await plan()) === 5, 'Com o escolhido apagado, o plano deveria sair do automático.')
  fail(/Carousel: plan with 5 slides.*\(Gemma 4 E4B\)/.test(log()), 'Com o E2B apagado, o plano deveria ter saído do E4B.')
  await js(`document.querySelector('[data-model=auto][data-group=text]').click()`)
  await waitFor('automático de volta', `document.querySelector('[data-model=auto][data-group=text]').getAttribute('aria-checked') === 'true'`, 10)

  // Valor que não existe vale como automático.
  fail((await js(`window.api.setTextModel('qwen4').then(() => window.api.textModels()).then(i => i.text)`)) === 'auto', 'Modelo que não existe deveria valer como automático.')

  // 4. Melhorar o prompt, pela mesma ação da aba Imagem.
  const generate = (/** @type {string} */ prompt, extra = {}) =>
    js(`window.api.generate(crypto.randomUUID(), ${JSON.stringify({ template: 'image_z_image_turbo_int8', prompt, format: '1:1', quality: 'draft', batch: 1, enhance: true, ...extra })}).then(r => ({ english: r[0].english, enhanced: r[0].enhanced }))`)
  const by = () => [...log().matchAll(/Improve prompt: rewritten by (.+)\./g)].at(-1)?.[1]
  const cups = await generate('três xícaras azuis e uma vermelha numa mesa de madeira')
  console.log('Upsampler:', cups.english)
  fail(cups.enhanced && by() === 'FLUX 3 Prompt Upsampler' && /three blue/i.test(cups.english), 'O pedido em português deveria sair do Upsampler, em inglês e com a mesma contagem.')
  // Pedido em que ele costuma inventar uma manchete: a resposta é recusada e o reescritor de sempre assume; aceita, não tem palavras inventadas.
  const fox = await generate('uma raposa lendo jornal num banco de praça')
  console.log('jornal, por', by() + ':', fox.english)
  fail(fox.enhanced && /\bfox\b/i.test(fox.english) && !/"[^"]*[a-z]{2}/i.test(fox.english), 'O pedido do jornal deveria sair melhorado e sem manchete inventada.')
  const art = await generate('um farol na tempestade', { add: 'watercolor painting, soft washes' })
  console.log('com estilo:', art.english)
  fail(by() === 'FLUX 3 Prompt Upsampler' && !/photograph/i.test(art.english), 'Com o estilo aquarela, a descrição não deveria falar em fotografia.')
  const sign = await generate('uma padaria com uma placa escrito "PÃO QUENTE"')
  console.log('com texto:', sign.english)
  fail(by() === 'Qwen3-VL 4B' && sign.english.includes('PÃO QUENTE'), 'Pedido com texto entre aspas deveria ir no reescritor de sempre, com o texto igual.')
  await js(`document.querySelector('[data-model=text]').click()`)
  await waitFor('tradução escolhida', `document.querySelector('[data-model=text]').getAttribute('aria-checked') === 'true'`, 10)
  await generate('um gato preto em cima de um piano')
  fail(by() === 'Qwen3-VL 4B', 'Com "O modelo da tradução", o Upsampler não deveria rodar.')
  await js(`document.querySelector('[data-model=auto][data-group=prompt]').click()`)
  await sleep(500)

  // A busca acha a parte por outro nome.
  await js(`(() => { const i = document.querySelector('.set-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'gemma'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await sleep(400)
  fail(await js(`${row('gemma-e4b')}.offsetParent !== null && document.querySelector('[data-model=text]').offsetParent === null`), 'A busca por "gemma" deveria mostrar só a lista de quem escreve.')
  await shot('123-busca')

  // 5. Como uma placa de 8 GB: os leves.
  linkSync(path.join(models, 'text_encoders', file('gemma-e2b')), E2B)
  app?.close()
  await sleep(4000)
  process.env.FRAMES_VRAM_GB = '8'
  await open()
  ;({ js, shot, waitFor } = /** @type {NonNullable<typeof app>} */ (app))
  console.log('em 8 GB:', await status(), '|', await status('prompt'))
  fail(/Qwen3-VL 4B no Agente, Gemma 4 E2B no Carrossel, Qwen3-VL 4B no Estúdio/.test(await status()), 'Em 8 GB, o Automático deveria ficar com os leves.')
  fail(/Qwen3-VL 4B/.test(await status('prompt')), 'Em 8 GB, quem melhora o pedido deveria ser o de sempre.')
  fail(/12 GB ou mais/.test(await js(`${row('gemma-e4b')}.innerText`)), 'Em 8 GB, o E4B deveria avisar que é para placas maiores.')
  await shot('124-placa-de-8gb')

  // 6. PC só com o Gemma E2B (sem outro leitor nem o Upsampler).
  app?.close()
  await sleep(4000)
  for (const f of ['qwen_3_4b_fp8_mixed.safetensors', ...['qwen3vl-4b', 'gemma-e4b', 'flux3-upsampler'].map(file)]) unlinkSync(path.join(data, 'models/text_encoders', f))
  // O E2B vem de outra instalação, pela pasta "clip" (o nome antigo de text_encoders), em lista de várias linhas.
  const other = path.join(home, 'outra')
  mkdirSync(path.join(other, 'models/clip'), { recursive: true })
  linkSync(E2B, path.join(other, 'models/clip', file('gemma-e2b')))
  unlinkSync(E2B)
  writeFileSync(path.join(home, 'extra_model_paths.yaml'), `comfyui:\n  base_path: ${other.replaceAll('\\', '/')}\n  clip: |\n    models/nada\n    models/clip\n`)
  await open(4)
  ;({ js, shot, waitFor } = /** @type {NonNullable<typeof app>} */ (app))
  console.log('só o E2B:', await status())
  fail(/Nenhum no Agente, Gemma 4 E2B no Carrossel, Nenhum no Estúdio/.test(await status()), 'Só com o E2B, o Carrossel tem modelo e o Agente e o Studio não.')
  fail(await js(`!document.querySelector('[data-group=prompt]')`), 'Sem o Upsampler e sem endereço para baixar, a parte dele não deveria aparecer.')
  fail((await js(`window.api.carouselPlan({ brief: 'como guardar café em casa', slides: 5, format: '4:5', anchors: [] }).then(p => p.slides.length)`)) === 5, 'O motor deveria escrever com o E2B da outra instalação.')
  await shot('125-so-o-e2b')
  console.log('Modelos de texto: tudo certo.')
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  console.error(log().split('\n').slice(-15).join('\n'))
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(4000)
  writeFileSync('.verify/text-log.txt', log())
  clean()
}
