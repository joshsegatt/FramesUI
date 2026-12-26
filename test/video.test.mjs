import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fitClips, joinPrompt } from '../src/engine/director.mjs'
import { extendGraph, extendSize, videoPrompt } from '../src/engine/video.mjs'

// Fluxo pronto real do Wan 2.2 5B e o catálogo real do motor (recorte).
const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
const template = JSON.parse(readFileSync(new URL('./fixtures/comfy/video_wan2_2_5B_ti2v.json', import.meta.url), 'utf8'))
const find = (prompt, type) => Object.values(prompt).find(n => n.class_type === type)

test('texto para vídeo: prompt, tamanho, duração, seed e nome do arquivo', () => {
  const { prompt, width, height, seconds } = videoPrompt(template, info, { prompt: 'a fox running', format: '9:16', quality: 'draft', seconds: 3, seed: 7 })
  const latent = find(prompt, 'Wan22ImageToVideoLatent')
  assert.deepEqual([latent.inputs.width, latent.inputs.height, latent.inputs.length], [480, 832, 73])
  assert.deepEqual([width, height, seconds], [480, 832, 3])
  assert.equal('start_image' in latent.inputs, false)
  assert.equal(find(prompt, 'KSampler').inputs.seed, 7)
  assert.equal(find(prompt, 'SaveVideo').inputs.filename_prefix, 'Frames_video')
  // Montagem final em blocos no espaço, com o tempo inteiro (o nó comum não cabe na placa).
  assert.equal(find(prompt, 'VAEDecode'), undefined)
  const decode = find(prompt, 'VAEDecodeTiled').inputs
  assert.ok(decode.samples && decode.vae)
  assert.ok(decode.tile_size === 256 && decode.temporal_size > 121)
  const texts = Object.values(prompt).filter(n => n.class_type === 'CLIPTextEncode').map(n => n.inputs.text)
  assert.ok(texts.includes('a fox running'))
  assert.equal(JSON.stringify(prompt).includes('ComfyUI'), false)
})

test('o negativo do usuário substitui o do fluxo; vazio mantém o padrão do modelo', () => {
  const negOf = p => {
    const ks = find(p, 'KSampler')
    return p[ks.inputs.negative[0]].inputs.text
  }
  assert.equal(negOf(videoPrompt(template, info, { prompt: 'x', negative: 'blurry', seed: 1 }).prompt), 'blurry')
  assert.notEqual(negOf(videoPrompt(template, info, { prompt: 'x', negative: ' ', seed: 1 }).prompt), ' ')
})

test('imagem para vídeo: a imagem enviada entra como quadro inicial', () => {
  const { prompt } = videoPrompt(template, info, { prompt: 'x', seed: 1, image: 'foto.png' })
  assert.deepEqual(prompt.frames_start, { class_type: 'LoadImage', inputs: { image: 'foto.png' } })
  assert.deepEqual(find(prompt, 'Wan22ImageToVideoLatent').inputs.start_image, ['frames_start', 0])
})

test('duração fica entre 1 e 5 segundos', () => {
  const len = s => find(videoPrompt(template, info, { prompt: 'x', seed: 1, seconds: s }).prompt, 'Wan22ImageToVideoLatent').inputs.length
  assert.equal(len(0), 25)
  assert.equal(len(99), 121)
})

test('avoid soma ao negativo do fluxo (ou ao da pessoa) sem apagar o que ele tinha', () => {
  const negOf = p => {
    const ks = find(p, 'KSampler')
    return p[ks.inputs.negative[0]].inputs.text
  }
  const base = negOf(videoPrompt(template, info, { prompt: 'x', seed: 1 }).prompt)
  const both = negOf(videoPrompt(template, info, { prompt: 'x', avoid: 'scene change', seed: 1 }).prompt)
  assert.ok(base.length > 20)
  assert.ok(both.startsWith(base) && both.endsWith('scene change'))
  assert.equal(negOf(videoPrompt(template, info, { prompt: 'x', negative: 'blurry', avoid: 'scene change', seed: 1 }).prompt), 'blurry，scene change')
  assert.equal(negOf(videoPrompt(template, info, { prompt: 'x', avoid: '  ', seed: 1 }).prompt), base)
})

test('Estender: a proporção do vídeo, até o tamanho do modelo', () => {
  assert.deepEqual(extendSize(1280, 704), [1280, 704])
  assert.deepEqual(extendSize(832, 480), [832, 480])
  assert.deepEqual(extendSize(832, 1088), [832, 1088])
  const [w, h] = extendSize(3840, 2160)
  assert.ok(w * h <= 1280 * 704 * 1.05 && Math.abs(w / h - 16 / 9) < 0.06 && w % 32 === 0 && h % 32 === 0, `${w}x${h}`)
})

test('Estender: o fluxo guardado refaz o vídeo inteiro, sem abrir o arquivo da parte nova, que já foi apagado', () => {
  const { prompt } = videoPrompt(template, info, { prompt: 'she smiles', seconds: 2, seed: 7, image: 'inicio.png', size: [832, 1088] })
  const clip = { file: 'velho.mp4', width: 832, height: 1088, duration: 4, audio: false }
  const part = { ...clip, file: 'novo.mp4', duration: 2 }
  // Partes iguais; e com som e tamanho diferentes, em que a parte nova passa por outros nós antes da junção.
  for (const clips of [[clip, part], [{ ...clip, audio: true }, { ...part, height: 1056 }]]) {
    const whole = extendGraph(prompt, joinPrompt(fitClips(clips)))
    const text = JSON.stringify(whole)
    assert.ok(text.includes('velho.mp4 [output]') && !text.includes('novo.mp4'))
    for (const n of Object.values(whole)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in whole, `${n.class_type} liga em ${v[0]}`)
    const saves = Object.values(whole).filter(n => n.class_type === 'SaveVideo')
    assert.deepEqual(saves.map(n => n.inputs.video[0]), ['join'], 'um resultado só: o vídeo junto')
    // Do que é salvo, voltando pelas ligações, chega-se ao original e ao que gera a parte nova.
    const seen = new Set()
    const walk = id => { if (!seen.has(id)) { seen.add(id); for (const v of Object.values(whole[id].inputs)) if (Array.isArray(v)) walk(v[0]) } }
    walk('save')
    const used = [...seen].map(id => whole[id].class_type)
    for (const t of ['LoadVideo', 'KSampler', 'CreateVideo', 'ConcatenateVideo']) assert.ok(used.includes(t), t)
  }
  assert.ok(find(prompt, 'SaveVideo'), 'o pedido da parte nova não muda')
})
