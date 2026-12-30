import assert from 'node:assert/strict'
import test from 'node:test'
import { BRAIN_INFO, BRAINS } from '../src/engine/agent.mjs'
import { checkModelFile } from '../src/engine/download.mjs'
import { parseSettings } from '../src/engine/settings.mjs'
import { brainsFor, chosenFile, EYE_MODELS, FILM_EYES, pickBrain, PROMPT_MODELS, promptModelNow, studioEyes, TEXT_MODELS, textDownload } from '../src/engine/textmodels.mjs'
import { hasLettering, NO_LETTERING, readUpsampled, UPSAMPLER_RULES, upsampleGraph } from '../src/engine/upsampler.mjs'

const file = id => [...TEXT_MODELS, ...PROMPT_MODELS].find(m => m.id === id).file
const E2B = file('gemma-e2b')
const Q4B = file('qwen3vl-4b')
const E4B = file('gemma-e4b')
const UP = file('flux3-upsampler')
const pick = (use, have, vram, choice = 'auto') => pickBrain(brainsFor(use), have, vram, chosenFile(choice, use))?.label

test('automático: o melhor instalado que cabe na placa, por função', () => {
  const all = [E2B, Q4B, E4B]
  assert.equal(pick('agent', all, 16), 'Gemma 4 E4B')
  assert.equal(pick('agent', all, 12), 'Gemma 4 E4B')
  assert.equal(pick('agent', all, 8), 'Qwen3-VL 4B', 'placa pequena não carrega o E4B sozinha')
  assert.equal(pick('carousel', all, 8), 'Gemma 4 E2B')
  assert.equal(pick('carousel', all, 16), 'Gemma 4 E4B')
  assert.equal(pick('director', all, 8), 'Qwen3-VL 4B')
  assert.equal(pick('director', all, 16), 'Qwen3-VL 4B', 'o E4B não passou no Diretor')
  assert.equal(pick('director', all, 16, 'gemma-e4b'), 'Qwen3-VL 4B', 'nem escolhido')
  assert.equal(pick('agent', [Q4B], 16), 'Qwen3-VL 4B', 'quem não baixou nada novo continua como estava')
  assert.equal(pick('agent', [E4B], 8), 'Gemma 4 E4B', 'só há um: vale ele')
  assert.equal(pick('agent', [E2B], 16), undefined, 'o E2B nunca planeja no Agente')
  assert.equal(pick('agent', [], 16), undefined)
})

test('escolha da pessoa: passa por cima da placa, só nas funções medidas e só com o arquivo no PC', () => {
  const all = [E2B, Q4B, E4B]
  assert.equal(pick('agent', all, 8, 'gemma-e4b'), 'Gemma 4 E4B')
  assert.equal(pick('carousel', all, 16, 'gemma-e2b'), 'Gemma 4 E2B')
  assert.equal(pick('agent', all, 16, 'gemma-e2b'), 'Gemma 4 E4B', 'E2B não foi aprovado no Agente: fica o automático')
  assert.equal(pick('agent', [Q4B], 16, 'gemma-e4b'), 'Qwen3-VL 4B', 'escolhido foi apagado do disco')
  assert.equal(pickBrain(brainsFor('agent'), ['sub/' + E4B], 16).name, 'sub/' + E4B, 'o nome volta como o motor lista')
})

test('Melhorar o prompt: Upsampler no automático só com placa para ele; "text" fica no de sempre', () => {
  assert.equal(promptModelNow('auto', [UP], 16)?.name, UP)
  assert.equal(promptModelNow('auto', [UP], 8), null)
  assert.equal(promptModelNow('flux3-upsampler', [UP], 8)?.name, UP)
  assert.equal(promptModelNow('text', [UP], 16), null)
  assert.equal(promptModelNow('flux3-upsampler', [E4B], 16), null)
})

test('lista: cada modelo tem nome, tamanho e endereço que o download aceita; sem endereço não vira download', () => {
  for (const m of [...TEXT_MODELS, ...PROMPT_MODELS]) {
    assert.ok(m.size > 1e9 && m.label)
    if (m.url) {
      checkModelFile({ name: m.file, url: m.url, directory: 'text_encoders' })
      assert.ok(m.url.endsWith('/' + m.file))
      assert.equal(textDownload('text:' + m.id), m)
    } else assert.equal(textDownload('text:' + m.id), undefined)
  }
  for (const m of TEXT_MODELS) {
    assert.equal(BRAIN_INFO[m.file].label, m.label)
    assert.equal(BRAIN_INFO[m.file].minVram ?? 0, m.minVram)
    for (const use of ['agent', 'carousel', 'director']) assert.equal(brainsFor(use).some(([f]) => f === m.file), m.uses.includes(use), m.id + ' em ' + use)
  }
  assert.ok(!BRAINS.some(([f]) => f === E2B))
  assert.equal(textDownload('text:../../x'), undefined)
  assert.equal(textDownload('image_z_image_turbo'), undefined)
})

test('ajustes: escolha desconhecida volta ao automático', () => {
  const s = parseSettings(JSON.stringify({ textModel: 'gemma-e4b', promptModel: 'text' }), {})
  assert.deepEqual([s.textModel, s.promptModel], ['gemma-e4b', 'text'])
  const odd = parseSettings(JSON.stringify({ textModel: 'qwen4', promptModel: 3 }), {})
  assert.deepEqual([odd.textModel, odd.promptModel], ['auto', 'auto'])
})

test('hasLettering: aspas de qualquer tipo; apóstrofo não é aspas', () => {
  for (const t of ['a sign that says "OPEN"', 'placa “ABERTO”', 'Ein Schild mit „OFFEN“', 'szyld „OTWARTE”', '看板「営業中」', '看板『営業中』', "the word 'START' on a shirt", "'KEEP OFF THE GRASS'"]) assert.ok(hasLettering(t), t)
  for (const t of ["a dog's bowl and the cat's bed", 'a red fox', "the 90s' cars at the owners' club", 'rock ’n’ roll singer’s jacket']) assert.ok(!hasLettering(t), t)
})

test('upsampleGraph: regras do fabricante mais a do app, e o estilo escolhido', () => {
  const g = upsampleGraph(UP, 'stable_diffusion', 'a  fox\nin snow', 'watercolor')
  assert.equal(g.rules.inputs.value, UPSAMPLER_RULES + '\n\n' + NO_LETTERING)
  assert.equal(g.write.inputs.prompt, 'a fox in snow\nStyle: watercolor')
  assert.equal(upsampleGraph(UP, 'x', 'a fox').write.inputs.prompt, 'a fox')
})

test('readUpsampled: aceita a descrição inteira e recusa cortada, em outro alfabeto ou com palavras inventadas', () => {
  const good = 'Full-color outdoor photograph of a red fox standing in deep snow at dawn.'
  assert.equal(readUpsampled('<think>x</think>\n' + good + '\n', 'a fox'), good)
  assert.equal(readUpsampled(good.slice(0, -1), 'a fox'), null, 'cortada')
  assert.equal(readUpsampled('', 'a fox'), null)
  assert.equal(readUpsampled('A fox.', 'a fox'), null)
  assert.equal(readUpsampled('赤いキツネ '.repeat(10) + '.', 'a fox'), null)
  assert.equal(readUpsampled('word '.repeat(600) + 'end.', 'a fox'), null)
  assert.equal(readUpsampled('Indoor photograph of a subway car, a poster on the wall reads "NEXT STOP" in white letters.', 'a subway train'), null)
  assert.equal(readUpsampled('Fotografia de uma raposa vermelha sentada na neve, com a luz da manhã e um fundo de floresta.', 'uma raposa na neve'), null, 'em português')
  const sign = 'Street photograph of a bakery door with a wooden sign that reads "OPEN" in white paint.'
  assert.equal(readUpsampled(sign, 'a bakery door with a sign saying open'), sign, 'palavra pedida sem aspas fica')
  const calc = 'Close-up photograph of a hedgehog on a desk using a calculator whose display shows "128" in black digits.'
  assert.equal(readUpsampled(calc, 'a hedgehog using a calculator'), calc)
  assert.equal(readUpsampled('A plain white wall in a quiet room with the sentence "The raft floated down the river sank" on it.', 'The raft floated down the river sank.'), null, 'o pedido escrito na parede')
})

test('quem confere os quadros do Studio: o Gemma 12B quando cabe na placa, senão os de sempre; ele não escreve nada', () => {
  const [m] = EYE_MODELS
  const Q8 = 'qwen3vl_8b_int8_convrot.safetensors'
  assert.equal(pickBrain(FILM_EYES, [m.file, Q8], 16)?.name, m.file)
  assert.equal(pickBrain(FILM_EYES, [m.file, Q8], 12)?.name, Q8)
  assert.equal(pickBrain(FILM_EYES, [Q8], 16)?.name, Q8)
  assert.equal(pickBrain(FILM_EYES, [], 16), null)
  assert.equal(textDownload('text:' + m.id), m)
  checkModelFile({ name: m.file, url: /** @type {string} */ (m.url), directory: 'text_encoders' })
  for (const use of ['agent', 'carousel', 'director']) assert.ok(!brainsFor(use).some(([f]) => f === m.file))
})

test('Studio: o Gemma 4 12B sozinho confere os quadros; produto e quem sai de cena esperam um dos de sempre', () => {
  const Q8 = 'qwen3vl_8b_int8_convrot.safetensors'
  const g = EYE_MODELS[0].file
  const names = (/** @type {string[]} */ have, vram = 16) => { const { sharp, usual } = studioEyes(have, vram); return [sharp?.name ?? null, usual?.name ?? null] }
  assert.deepEqual(names([g]), [g, null])
  assert.deepEqual(names([g, Q8]), [g, Q8])
  assert.deepEqual(names([Q8]), [Q8, Q8])
  assert.deepEqual(names([g, Q8], 12), [Q8, Q8])
  assert.deepEqual(names([]), [null, null])
  // O leitor que o Klein traz escreve o roteiro e não vê: não conta como quem confere.
  assert.deepEqual(names(['qwen_3_4b_fp4_flux2.safetensors']), [null, null])
})

test('roteiro: o Qwen3.8 27B vem antes no Studio quando está no PC e cabe; nas outras funções não entra nem escolhido', () => {
  const big = file('qwen38-27b')
  const all = [big, Q4B, E4B]
  assert.equal(pick('director', all, 16), 'Qwen3.8 27B')
  assert.equal(pick('director', all, 12), 'Qwen3-VL 4B')
  assert.equal(pick('director', all, 12, 'qwen38-27b'), 'Qwen3.8 27B', 'a escolha da pessoa passa por cima da placa')
  assert.equal(pick('director', [Q4B], 16, 'qwen38-27b'), 'Qwen3-VL 4B', 'apagado do disco')
  assert.equal(pick('agent', all, 16, 'qwen38-27b'), 'Gemma 4 E4B')
  assert.equal(pick('carousel', all, 16, 'qwen38-27b'), 'Gemma 4 E4B')
})
