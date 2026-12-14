import assert from 'node:assert/strict'
import test from 'node:test'
import { checkModelFile } from '../src/engine/download.mjs'
import { cutoutPrompt } from '../src/engine/cutout.mjs'
import { upscalePrompt } from '../src/engine/upscale.mjs'

const types = p => Object.values(p).map(n => n.class_type)

test('ampliar: 4x são dois passos de 2x em sequência, e toda ligação aponta para um nó que existe', () => {
  for (const [factor, passes] of [[2, 1], [4, 2]]) {
    const p = upscalePrompt({ image: 'foto.png', factor, seed: 7 })
    assert.equal(types(p).filter(t => t === 'KSampler').length, passes)
    assert.equal(p.save.inputs.images[0], `out${passes}`)
    for (const n of Object.values(p)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in p, `${n.class_type} liga em ${v[0]}`)
  }
  const four = upscalePrompt({ image: 'foto.png', factor: 4, seed: 7 })
  const cut = upscalePrompt({ image: 'recorte.png', factor: 2, seed: 7, alpha: true })
  assert.deepEqual([cut.save.inputs.images[0], cut.cut.inputs.alpha], ['cut', ['in', 1]], 'recorte continua transparente')
  assert.deepEqual(four.big2.inputs.input, ['out1', 0], 'o segundo passo parte do resultado do primeiro')
})

test('baixar: pastas de apoio do motor são aceitas (remover fundo, profundidade...), as inventadas não', () => {
  const file = directory => ({ name: 'm.safetensors', url: 'https://huggingface.co/x/m.safetensors', directory })
  for (const d of ['background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow']) checkModelFile(file(d))
  assert.throws(() => checkModelFile(file('custom_nodes')), /Unknown model folder/)
})

test('remover fundo: o recorte usa a máscara invertida do assunto e toda ligação aponta para um nó que existe', () => {
  const p = cutoutPrompt('foto.png')
  for (const n of Object.values(p)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in p, `${n.class_type} liga em ${v[0]}`)
  assert.equal(p[p.cut.inputs.alpha[0]].class_type, 'InvertMask')
  assert.equal(p.save.inputs.images[0], 'cut')
})
