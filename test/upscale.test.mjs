import assert from 'node:assert/strict'
import test from 'node:test'
import { checkModelFile } from '../src/engine/download.mjs'
import { cutoutPrompt } from '../src/engine/cutout.mjs'
import { exact1440, ganPrompt, gluePrompt, onVideo, upscalePrompt, videoParts, wholeVideo } from '../src/engine/upscale.mjs'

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

test('ampliar vídeo: as partes cobrem o vídeo inteiro sem buraco nem repetição, e a última leva a sobra', () => {
  for (const seconds of [0.3, 2, 2.042, 4.4, 5.8, 59.9])
    for (const gan of [true, false]) {
      const parts = videoParts({ width: 1280, height: 704, seconds, factor: 2, gan })
      parts.forEach((p, i) => i && assert.equal(p.start, parts[i - 1].start + parts[i - 1].duration))
      const last = parts.at(-1)
      assert.ok(last.duration === 0 && last.start < seconds, `${seconds}: ${JSON.stringify(last)}`)
    }
  assert.deepEqual(videoParts({ width: 1280, height: 704, seconds: 5.8, factor: 2, gan: false }), [{ start: 0, duration: 2 }, { start: 2, duration: 2 }, { start: 4, duration: 0 }])
  assert.equal(videoParts({ width: 1280, height: 704, seconds: 5, factor: 2, gan: true })[0].duration, 0.5, 'o Real-ESRGAN passa por 4x')
})

test('ampliar vídeo: toda ligação aponta para um nó que existe, sem imagem de entrada, e o som é o do original', () => {
  const part = { start: 2, duration: 2 }
  const graphs = [2, 4].flatMap(factor => [onVideo(upscalePrompt({ image: '', factor, seed: 7 }), 'v.mp4', part, 'a1'), onVideo(ganPrompt({ image: '', factor }), 'v.mp4', part, 'a1')])
  const glued = gluePrompt(['a.mp4', 'b.mp4'], 'v.mp4', 4)
  const many = gluePrompt(Array.from({ length: 239 }, (_, i) => `${i}.mp4`), 'v.mp4', 60)
  const joins = Object.values(many).filter(n => n.class_type === 'ConcatenateVideo').map(n => Object.values(n.inputs).filter(v => /^part/.test(v[0])).map(v => many[v[0]].inputs.file))
  assert.ok(joins.every(j => j.length <= 100), 'o nó aceita até 100')
  assert.deepEqual(joins.flat(), Array.from({ length: 239 }, (_, i) => `${i}.mp4 [output]`), 'na ordem')
  assert.match(graphs[0].save.inputs.filename_prefix, /a1$/, 'nome novo a cada pedido')
  for (const p of [...graphs, glued, many, gluePrompt(['a.mp4'], null, 2)]) {
    assert.ok(!types(p).includes('LoadImage'))
    for (const n of Object.values(p)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in p, `${n.class_type} liga em ${v[0]}`)
  }
  assert.equal(types(graphs[2]).filter(t => t === 'SeedVR2TemporalMerge').length, 2)
  assert.equal(glued.sound.inputs.audio, 'v.mp4 [output]')
  assert.equal(gluePrompt(['a.mp4'], null, 2).film.inputs.complete_audio, undefined)
})

test('ampliar vídeo: o fluxo guardado é o do vídeo inteiro, com o som', () => {
  const base = ganPrompt({ image: '', factor: 2 })
  const whole = wholeVideo(base, 'v.mp4')
  assert.deepEqual([whole.part.inputs.start_time, whole.part.inputs.duration], [0, 0])
  assert.deepEqual(whole.made.inputs.audio, ['in', 1])
  assert.equal(whole.save.inputs.filename_prefix, 'Frames_upscaled')
})

test('1440p: o vídeo que os modelos filmam sai no tamanho exato, e outra proporção ou vídeo já grande não', () => {
  assert.deepEqual(exact1440(704, 1280), { factor: 2, width: 1440, height: 2560 })
  assert.deepEqual(exact1440(1280, 704), { factor: 2, width: 2560, height: 1440 })
  assert.deepEqual(exact1440(480, 832), { factor: 4, width: 1440, height: 2560 })
  assert.deepEqual(exact1440(1080, 1920), { factor: 2, width: 1440, height: 2560 })
  for (const [w, h] of [[832, 1088], [1024, 1024], [1440, 2560], [2160, 3840], [320, 576], [0, 0]]) assert.equal(exact1440(w, h), null, `${w}×${h}`)
  const part = onVideo(ganPrompt({ image: '', factor: 2 }), 'v.mp4', { start: 0, duration: 1 }, 'x', exact1440(704, 1280))
  assert.deepEqual(part.made.inputs.images, ['sized', 0])
  assert.deepEqual([part.sized.inputs.image, part.sized.inputs.width, part.sized.inputs.height], [['half', 0], 1440, 2560])
  assert.equal(onVideo(ganPrompt({ image: '', factor: 2 }), 'v.mp4', { start: 0, duration: 1 }, 'x').sized, undefined)
})
