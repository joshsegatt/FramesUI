import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { appPrompt, appSpec } from '../src/engine/app.mjs'

// Fluxos prontos reais do motor e o catálogo real dele (recorte).
const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8'))
const kinds = spec => spec.controls.map(c => c.kind)
const byType = (prompt, t) => Object.values(prompt).filter(n => n.class_type === t)

test('Z-Image (imagem): descrição, formato e seed; sem "evitar" (o negativo é o positivo zerado)', () => {
  const spec = appSpec(fixture('image_z_image_turbo'), info)
  assert.equal(spec.unsupported, null)
  assert.equal(spec.output, 'image')
  assert.deepEqual(kinds(spec), ['text', 'format', 'seed'])
  const { prompt, seed } = appPrompt(spec, { text: 'um farol', format: '16:9', seed: 7 })
  assert.equal(seed, 7)
  assert.ok(byType(prompt, 'CLIPTextEncode').some(n => n.inputs.text === 'um farol'))
  const [latent] = byType(prompt, 'EmptySD3LatentImage')
  assert.ok(latent.inputs.width > latent.inputs.height, '16:9 deitado')
  assert.equal(latent.inputs.width % 16, 0)
  // A área (pixels) do fluxo original fica parecida.
  assert.ok(Math.abs(latent.inputs.width * latent.inputs.height - spec.size[0] * spec.size[1]) / (spec.size[0] * spec.size[1]) < 0.05)
})

test('SDXL: "evitar" vai para o texto negativo, e o prefixo do arquivo não fala o nome do motor', () => {
  const spec = appSpec(fixture('image_sdxl_simple'), info)
  assert.deepEqual(kinds(spec), ['text', 'negative', 'format', 'seed'])
  const { prompt } = appPrompt(spec, { text: 'gato', negative: 'borrado' })
  assert.deepEqual(byType(prompt, 'CLIPTextEncode').map(n => n.inputs.text).sort(), ['borrado', 'gato'])
  for (const n of byType(prompt, 'SaveImage')) assert.doesNotMatch(n.inputs.filename_prefix, /ComfyUI/)
})

test('Wan 2.2 5B (vídeo): imagem inicial, formato e duração seguindo os quadros do modelo (múltiplo de 4, +1)', () => {
  const spec = appSpec(fixture('video_wan2_2_5B_ti2v'), info)
  assert.equal(spec.output, 'video')
  assert.ok(kinds(spec).includes('duration'))
  const image = spec.controls.find(c => c.kind === 'image')
  const { prompt } = appPrompt(spec, { text: 'uma raposa', seconds: 3, images: image ? { [image.id]: 'minha.png' } : {} })
  const [latent] = byType(prompt, 'Wan22ImageToVideoLatent')
  assert.equal(latent.inputs.length, 3 * spec.fps + 1)
  assert.equal((latent.inputs.length - 1) % spec.frameStep, 0)
  if (image) assert.equal(prompt[image.node].inputs.image, 'minha.png')
  assert.equal(byType(prompt, 'VAEDecode').length, 0, 'montagem em blocos também aqui')
  assert.equal(byType(prompt, 'VAEDecodeTiled').length, 1)
})

test('LTX 2.3 (vídeo com som): tamanho e duração que o fluxo calcula mudam na origem da conta', () => {
  const spec = appSpec(fixture('video_ltx2_3_t2v'), info)
  assert.deepEqual(kinds(spec), ['text', 'format', 'duration', 'seed'])
  assert.deepEqual(spec.size, [1280, 720])
  assert.equal(spec.controls.find(c => c.kind === 'duration').value, 5)
  const { prompt, size, seconds } = appPrompt(spec, { text: 'uma raposa', format: '9:16', seconds: 3 })
  assert.deepEqual(size, [704, 1280])
  assert.equal(seconds, 3)
  // O latente continua ligado na conta; mudaram os valores de onde ela parte.
  const [latent] = byType(prompt, 'EmptyLTXVLatentVideo')
  assert.ok(Array.isArray(latent.inputs.width) && Array.isArray(latent.inputs.length))
  const numbers = byType(prompt, 'PrimitiveInt').map(n => n.inputs.value)
  for (const v of [704, 1280, 3]) assert.ok(numbers.includes(v), `faltou ${v}`)
  assert.equal(byType(prompt, 'VAEDecodeTiled')[0].inputs.tile_size, 768, 'a montagem do próprio fluxo não muda')
  assert.equal(byType(prompt, 'SaveVideo')[0].inputs.filename_prefix, 'LTX_2.3_t2v', 'sem subpasta: a tela lê direto da pasta de saída')
  // A chave que manda a descrição para outro modelo reescrever fica desligada, com o texto do usuário do outro lado.
  const [rewrite] = byType(prompt, 'ComfySwitchNode')
  assert.equal(prompt[rewrite.inputs.switch[0]].inputs.value, false)
  assert.equal(prompt[rewrite.inputs.on_false[0]].inputs.value, 'uma raposa')
})

test('fluxo com chave de reescrever: a descrição é o texto que ela recebe, não o primeiro campo longo (SenseNova caía no negativo)', () => {
  const template = fixture('video_ltx2_3_t2v')
  // Sem a prévia do texto, o campo negativo passa a ser o primeiro texto longo do pedido, como no SenseNova.
  for (const g of template.definitions.subgraphs) g.nodes = g.nodes.filter(n => n.type !== 'PreviewAny')
  const { prompt } = appPrompt(appSpec(template, info), { text: 'uma raposa' })
  const [rewrite] = byType(prompt, 'ComfySwitchNode')
  assert.equal(prompt[rewrite.inputs.on_false[0]].inputs.value, 'uma raposa')
})

test('Qwen-Image 2.1 Turbo salva com SaveImageAdvanced: é fluxo de imagem, não "áudio, 3D ou texto"', () => {
  const spec = appSpec(fixture('image_qwen_image_2_1_turbo_t2i'), info)
  assert.equal(spec.output, 'image')
  assert.doesNotMatch(String(spec.unsupported), /audio/)
})
test('Causal Forcing (vídeo autorregressivo): formato e duração pelo ARVideoI2V, com o teto de 5 s que a conta do fluxo impõe', () => {
  const spec = appSpec(fixture('video_causal_forcing_i2v'), info)
  assert.equal(spec.unsupported, null)
  assert.equal(spec.output, 'video')
  assert.deepEqual(spec.size, [832, 480])
  const duration = spec.controls.find(c => c.kind === 'duration')
  assert.equal(duration?.max, 5, 'min(a * 16 + 1, 81): no máximo 81 quadros, 5 s a 16 por segundo')
  assert.ok(kinds(spec).includes('format') && kinds(spec).includes('image'))
  const image = spec.controls.find(c => c.kind === 'image')
  const { prompt, size } = appPrompt(spec, { text: 'praia', images: { [image.id]: 'x.png' }, format: '4:5', seconds: 3, seed: 1 })
  assert.deepEqual(size, [560, 704])
  // Pedido de fora da tela (MCP, CLI) com mais que o teto: sai com o teto, e é ele que vai para o Histórico.
  assert.equal(appPrompt(spec, { text: 'praia', images: { [image.id]: 'x.png' }, seconds: 10 }).seconds, 5)
  const [ar] = byType(prompt, 'ARVideoI2V')
  const width = Number(prompt[ar.inputs.width?.[0]]?.inputs.value ?? ar.inputs.width)
  assert.equal(width, 560)
})

test('vídeo de entrada: o fluxo que transforma o vídeo inteiro abre no modo simples, e diz quando usa só o começo', () => {
  const smooth = appSpec(fixture('utility_video_frame_interpolation'), info)
  assert.equal(smooth.unsupported, null)
  assert.deepEqual(kinds(smooth), ['video'], 'a conta do fluxo não vira descrição')
  const [clip] = smooth.controls
  assert.equal(clip.max, undefined)
  assert.equal(appPrompt(smooth, { images: { [clip.id]: 'meu.mp4' } }).prompt[clip.node].inputs.file, 'meu.mp4')
  const names = [0, 0].map(seed => byType(appPrompt(smooth, { seed }).prompt, 'SaveVideo')[0].inputs.filename_prefix)
  assert.notEqual(names[0], names[1], 'sem seed, o motor devolveria do cache o arquivo de antes')
  const depth = appSpec(fixture('utility_depth_anything3_video_depth_estimation'), info)
  assert.deepEqual([kinds(depth), depth.controls[0].max], [['video'], 5])
})

test('vídeo de entrada: ampliar vai para o botão Ampliar, e quem gera um vídeo novo continua nos nós', () => {
  assert.match(appSpec(fixture('utility-gan_upscaler'), info).unsupported, /click Upscale/)
  assert.match(appSpec(fixture('video_wan2_2_5B_fun_control'), info).unsupported, /makes a new video/)
})

test('fluxo de 3D com prévias em imagem, e o que troca uma pessoa numa foto, ficam nos nós', () => {
  const solid = { ...info, Save3D: { input: { required: { image: ['IMAGE'] } }, output: [], output_node: true } }
  const graph = { 1: { class_type: 'LoadImage', inputs: { image: 'a.png' } }, 2: { class_type: 'PreviewImage', inputs: { images: ['1', 0] } }, 3: { class_type: 'Save3D', inputs: { image: ['1', 0] } } }
  assert.match(appSpec(graph, solid).unsupported, /3D/)
  const swap = { ...graph, 3: { class_type: 'SaveImage', inputs: { images: ['1', 0], filename_prefix: 'image_character_swap' } } }
  assert.match(appSpec(swap, info).unsupported, /in the place of another/)
})

test('a chave de reescrever com o texto escrito nela mesma: é ele que a pessoa muda', () => {
  const swaps = { ...info, TextGenerateX: { input: { required: { prompt: ['STRING', { multiline: true }] } }, output: ['STRING'] } }
  const graph = structuredClone(appSpec(fixture('image_z_image_turbo'), info).prompt)
  const [id, text] = Object.entries(graph).find(([, n]) => n.class_type === 'CLIPTextEncode')
  graph.gen = { class_type: 'TextGenerateX', inputs: { prompt: 'x' } }
  graph.pick = { class_type: 'ComfySwitchNode', inputs: { switch: true, on_false: 'a castle', on_true: ['gen', 0] } }
  text.inputs.text = ['pick', 0]
  const spec = appSpec(graph, swaps)
  assert.deepEqual([spec.unsupported, spec.controls.find(c => c.kind === 'text')?.value], [null, 'a castle'])
  const { prompt } = appPrompt(spec, { text: 'um farol' })
  assert.ok(prompt[id])
  assert.deepEqual([prompt.pick.inputs.on_false, prompt.pick.inputs.switch], ['um farol', false])
  // Sem um amostrador para dizer qual é o texto, outro campo longo do fluxo não toma o lugar do que está na chave.
  const loose = { note: { class_type: 'TextGenerateX', inputs: { prompt: 'you rewrite prompts' } }, pick: { class_type: 'ComfySwitchNode', inputs: { switch: true, on_false: 'a castle', on_true: ['note', 0] } }, out: { class_type: 'SaveImage', inputs: { images: ['pick', 0], filename_prefix: 'x' } } }
  const open = appSpec(loose, swaps)
  assert.deepEqual(open.controls.filter(c => c.kind === 'text').map(c => [c.node, c.value]), [['pick', 'a castle']])
  assert.equal(appPrompt(open, { text: 'um farol' }).prompt.pick.inputs.on_false, 'um farol')
})
