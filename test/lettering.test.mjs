import assert from 'node:assert/strict'
import test from 'node:test'
import { letteringPrompt, MAX_TRIES, readText, textOk, textScore } from '../src/engine/lettering.mjs'
import { changedMask, editPlan, editPrompt, paintedPatch } from '../src/engine/edit.mjs'

test('modo Texto: o pedido diz o texto literal, uma vez, e sem outro texto', () => {
  const { ask, rules } = letteringPrompt('  Café   Aberto ', 'a hand-painted wooden sign')
  assert.equal(ask, 'Write the text "Café Aberto" as a hand-painted wooden sign')
  assert.match(rules, /read exactly "Café Aberto", verbatim/)
  assert.doesNotMatch(rules, /C-a-f/, 'soletrar com hífen deixava os hífens na placa')
  assert.match(rules, /It appears once\. Add no other letters, words, numbers or logos\./)
  assert.match(letteringPrompt('OPEN').ask, /clean, legible lettering/, 'sem estilo: letra limpa que combina com a cena')
  assert.doesNotMatch(letteringPrompt('diga "oi"').ask, /""/, 'aspas da pessoa não quebram o pedido')
  assert.equal(MAX_TRIES, 3)
})

test('modo Texto: o pedido entra no Editar depois do lugar da pintura', () => {
  const plan = editPlan(1024, 1024, null)
  const { ask, rules } = letteringPrompt('SALE')
  const g = editPrompt({ image: 'a.png', mask: 'm.png', room: 'r.png', encoder: 'enc', text: ask, rules, seed: 1, plan })
  assert.match(g.text.inputs.text, /^Write the text "SALE" .* in image 1, at the place and size shown by image 2\. .* The text must read exactly "SALE"/)
  const plain = editPrompt({ image: 'a.png', mask: null, room: null, encoder: 'enc', text: 'remove the car', seed: 1, plan })
  assert.equal(plain.text.inputs.text, 'remove the car. Change only what was asked.', 'sem regras, o pedido de sempre')
})

test('modo Texto: lê a resposta do modelo e compara sem ligar para caixa e pontuação', () => {
  assert.equal(readText('{"text": "CAFÉ ABERTO"}'), 'CAFÉ ABERTO')
  assert.equal(readText('<think>hm</think>{"text":"Open\\nDaily"}'), 'Open\nDaily')
  assert.equal(readText('não sei'), null)
  assert.ok(textOk('Café Aberto', 'CAFÉ ABERTO!'))
  assert.ok(textOk('Café Aberto', 'MENU  café aberto  8h'), 'outra placa na cena não atrapalha')
  assert.ok(!textOk('Café Aberto', 'CAFE ABERTO'), 'acento faz parte da grafia')
  assert.equal(textScore('ABERTO', 'ABIRTO'), 1 - 1 / 6)
  assert.equal(textScore('SALE', ''), 0)
})

test('o que mudou: a área do recorte volta para a imagem inteira, no máximo 1024 de lado', () => {
  const plan = { box: { x: 1000, y: 0, width: 1000, height: 1000 }, width: 100, height: 100 }
  const alpha = new Uint8Array(100 * 100).fill(255)
  const m = changedMask(alpha, plan, 2000, 1000)
  assert.deepEqual([m.width, m.height], [1024, 512])
  assert.equal(m.data[10 * 1024 + 100], 0, 'fora do recorte: não mudou')
  assert.equal(m.data[10 * 1024 + 900], 255, 'dentro: mudou')
})

test('fundo novo: o assunto volta com os pixels do recorte; a cena só gera o fundo', async () => {
  const { backdropPrompt, colorInt } = await import('../src/engine/backdrop.mjs')
  assert.equal(colorInt('#1C1C1F'), 0x1c1c1f)
  assert.equal(colorInt('vermelho'), 0xffffff, 'cor que não serve vira branco')
  const color = backdropPrompt({ kind: 'color', cut: 'Frames_cutout_00001_.png', color: '#000000', width: 800, height: 600 })
  assert.equal(color.cut.inputs.image, 'Frames_cutout_00001_.png [output]')
  assert.deepEqual(color.back.inputs, { width: 800, height: 600, batch_size: 1, color: 0 })
  assert.deepEqual(color.paste.inputs.source, ['cut', 0], 'o assunto por cima, com a borda do recorte')
  assert.deepEqual(color.paste.inputs.mask, ['keep', 0])
  assert.throws(() => backdropPrompt({ kind: 'blur', cut: 'c.png', width: 8, height: 8 }), /fillBlur/)
  const blur = backdropPrompt({ kind: 'blur', cut: 'c.png', blurred: 'frames_desfoque_1.png', width: 800, height: 600 })
  assert.equal(blur.soft.inputs.image, 'frames_desfoque_1.png')
  assert.deepEqual([blur.back.inputs.width, blur.back.inputs.height], [800, 600])
  const scene = backdropPrompt({ kind: 'scene', cut: 'c.png', text: 'a marble kitchen counter.', encoder: 'enc', seed: 7, width: 800, height: 600 })
  assert.match(scene.text.inputs.text, /^Put the subject of image 1 in a new setting: a marble kitchen counter\. Keep the subject exactly as it is/)
  assert.match(scene.text.inputs.text, /show it only once/, 'a xícara voltava em dobro na praia')
  assert.equal(scene.start.class_type, 'SetLatentNoiseMask', 'só o fundo é gerado')
  assert.deepEqual(scene.back.inputs.image, ['decode', 0])
  assert.equal(scene.noise.inputs.noise_seed, 7)
})

test('modo Texto: cola a área pintada inteira, com a borda suave', () => {
  const after = { data: new Uint8Array(400 * 400 * 4).fill(200), width: 400, height: 400 }
  const paint = { data: new Uint8Array(200 * 200), width: 200, height: 200 }
  for (let y = 80; y < 120; y++) for (let x = 50; x < 150; x++) paint.data[y * 200 + x] = 255
  const { alpha, whole } = paintedPatch(after, paint)
  assert.equal(whole, false)
  assert.equal(alpha[200 * 400 + 200], 255, 'meio da placa: cola inteiro')
  assert.equal(alpha[20 * 400 + 20], 0, 'longe da placa: a original fica')
  assert.ok(alpha[200 * 400 + 96] > 0 && alpha[200 * 400 + 96] < 255 || alpha[200 * 400 + 92] > 0, 'a borda é suave')
})

test('fundo desfocado: o lugar do assunto se enche com o fundo, sem a cor dele vazar', async () => {
  const { fillBlur } = await import('../src/engine/backdrop.mjs')
  const [w, h] = [120, 80]
  const photo = { data: new Uint8Array(w * h * 4), width: w, height: h }
  const alpha = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const [x, y] = [i % w, Math.floor(i / w)]
    const subject = x >= 50 && x < 70 && y >= 30 && y < 50
    // Fundo verde, assunto azul forte.
    photo.data.set(subject ? [0, 0, 255, 255] : [0, 200, 0, 255], i * 4)
    alpha[i * 4 + 3] = subject ? 255 : 0
  }
  const out = fillBlur(photo, alpha)
  const at = (x, y) => [...out.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)]
  assert.deepEqual(at(60, 40), [0, 200, 0], 'no lugar do assunto: o verde do fundo, nada do azul')
  assert.deepEqual(at(46, 40), [0, 200, 0], 'em volta do assunto: sem halo')
})

test('modo Texto: a letra que passa da borda pintada entra junto (o que mudou encostado nela)', () => {
  const after = { data: new Uint8Array(400 * 400 * 4).fill(200), width: 400, height: 400 }
  const paint = { data: new Uint8Array(200 * 200), width: 200, height: 200 }
  for (let y = 80; y < 120; y++) for (let x = 50; x < 150; x++) paint.data[y * 200 + x] = 255
  const also = new Uint8Array(400 * 400)
  for (let y = 170; y < 230; y++) for (let x = 300; x < 340; x++) also[y * 400 + x] = 255
  const { alpha } = paintedPatch(after, paint, also)
  assert.equal(alpha[200 * 400 + 320], 255, 'fora da pintura, mas mudou encostado nela: entra')
  assert.equal(alpha[20 * 400 + 20], 0)
})

test('Ampliar leve: Real-ESRGAN amplia 4x (2x é a metade) e é o padrão nas placas pequenas', async () => {
  const { ganPrompt, upscalerFor } = await import('../src/engine/upscale.mjs')
  const four = ganPrompt({ image: 'a.png', factor: 4 })
  assert.equal(four.model.inputs.model_name, 'RealESRGAN_x4plus.safetensors')
  assert.deepEqual(four.save.inputs.images, ['up', 0])
  const two = ganPrompt({ image: 'a.png', factor: 2, alpha: true })
  assert.equal(two.half.inputs.scale_by, 0.5)
  assert.deepEqual(two.cut.inputs.alpha, ['in', 1], 'o recorte continua transparente')
  assert.equal(upscalerFor({ vramGb: 6, seedvr2: true, gan: true }), 'gan')
  assert.equal(upscalerFor({ vramGb: 16, seedvr2: true, gan: true }), 'seedvr2')
  assert.equal(upscalerFor({ vramGb: 16, seedvr2: false, gan: true }), 'gan', 'só o leve no PC: ele')
  assert.equal(upscalerFor({ vramGb: 6, seedvr2: true, gan: false }), 'seedvr2')
})
