import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { txt2img } from '../src/engine/client.mjs'
import { addGuide, anyPeople, canGuide, CONTROL_KINDS, CONTROL_STRENGTH, CONTROL_TEMPLATES, controlDownload, controlFiles, controlOf, controlSize, guideNodes, MIN_STRENGTH, peoplePrompt, READER_FILES } from '../src/engine/control.mjs'
import { checkModelFile } from '../src/engine/download.mjs'
import { IMAGE_TEMPLATES, imagePrompt } from '../src/engine/image.mjs'
import { addLoras, loraTarget } from '../src/engine/loras.mjs'

const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
const zimage = JSON.parse(readFileSync(new URL('./fixtures/comfy/image_z_image_turbo.json', import.meta.url), 'utf8'))
const fresh = () => imagePrompt(structuredClone(zimage), info, { prompt: 'x', width: 1024, height: 1024, batch: 1, seed: 1 }).prompt
const guide = { kind: 'edges', image: 'foto.png', width: 1024, height: 1024, strength: 0.7 }
/** Toda ligação do pedido aponta para um nó que existe. */
const whole = prompt => {
  for (const [id, n] of Object.entries(prompt)) for (const v of Object.values(n.inputs)) if (Array.isArray(v) && typeof v[1] === 'number' && typeof v[0] === 'string') assert.ok(prompt[v[0]], `${id} lê ${v[0]}`)
}

for (const kind of CONTROL_KINDS)
  test(`${kind}: a guia entra entre o modelo e o amostrador, e só ali`, () => {
    const [before, prompt] = [fresh(), fresh()]
    assert.equal(addGuide(prompt, { ...guide, kind }), true)
    whole(prompt)
    const [id, sampler] = Object.entries(prompt).find(([, n]) => n.class_type === 'KSampler')
    assert.deepEqual(sampler.inputs.model, ['guide_on', 0])
    assert.deepEqual(prompt.guide_on.inputs.model, before[id].inputs.model, 'o modelo de antes passa pela guia')
    assert.equal(prompt.guide_on.inputs.strength, 0.7)
    for (const [k, n] of Object.entries(before)) if (k !== id) assert.deepEqual(prompt[k], n, `${k} não muda`)
    // Os arquivos que o pedido carrega são exatamente os que a guia baixa.
    const used = Object.values(prompt).flatMap(n => Object.values(n.inputs)).filter(v => controlFiles(kind).some(f => f.name === v))
    assert.deepEqual(used.sort(), controlFiles(kind).map(f => f.name).sort())
  })

test('com LoRA: a guia fica depois dela, e a LoRA continua no caminho do modelo', () => {
  const prompt = fresh()
  addLoras(prompt, [{ name: 'a.safetensors', strength: 1 }])
  assert.ok(addGuide(prompt, guide))
  assert.match(prompt[prompt.guide_on.inputs.model[0]].class_type, /Lora|ModelSampling/)
  assert.ok(loraTarget(prompt), 'o leitor de pose e as outras peças não confundem quem procura o modelo da LoRA')
  whole(prompt)
})

test('sem um amostrador só, não mexe no pedido', () => {
  const prompt = fresh()
  prompt.outro = structuredClone(Object.values(prompt).find(n => n.class_type === 'KSampler'))
  const before = structuredClone(prompt)
  assert.equal(addGuide(prompt, guide), false)
  assert.deepEqual(prompt, before)
  assert.equal(addGuide({}, guide), false)
  assert.ok(addGuide(txt2img({ ckpt: 'a', prompt: 'x', negative: '', width: 8, height: 8, steps: 1, cfg: 1, seed: 1, batch: 1, sampler: 'euler', scheduler: 'normal' }), guide))
})

test('tamanho: proporção da foto, perto de 1 MP, múltiplo de 16, com teto de 3:1 e rascunho menor', () => {
  for (const [w, h] of [[4032, 3024], [3024, 4032], [1000, 1000], [1920, 1080], [37, 41], [10_000, 100], [100, 10_000]]) {
    const s = controlSize(w, h)
    assert.ok(s.width % 16 === 0 && s.height % 16 === 0, `${w}x${h}`)
    assert.ok(Math.abs(s.width * s.height - 1024 * 1024) < 60_000, `${w}x${h}: ${s.width}x${s.height}`)
    const want = Math.min(3, Math.max(1 / 3, w / h))
    assert.ok(Math.abs(s.width / s.height / want - 1) < 0.03, `${w}x${h}: ${s.width}x${s.height}`)
  }
  assert.deepEqual(controlSize(500, 500), { width: 1024, height: 1024 })
  assert.deepEqual(controlSize(500, 500, true), { width: 768, height: 768 })
})

test('pose: só vale com alguém na foto', () => {
  const { guide_seen, ...rest } = peoplePrompt('f.png', 1024, 1024)
  assert.deepEqual(guide_seen.inputs.source, ['guide_find', 0])
  assert.ok(!Object.values(rest).some(n => /SDPose|Checkpoint/.test(n.class_type)), 'o leitor de pose não carrega para isso')
  whole({ ...rest, guide_seen })
  assert.equal(anyPeople('[\n    [\n        {\n            "x": 1.5,\n            "width": 20\n        }\n    ]\n]'), true)
  for (const none of ['[\n    []\n]', '[]', '', 'None', undefined]) assert.equal(anyPeople(none), false, String(none))
})

test('arquivos: endereço aceito pelo download, uma guia não pede os da outra, e o nome do download volta à guia', () => {
  for (const kind of CONTROL_KINDS) {
    for (const f of controlFiles(kind)) {
      checkModelFile(f)
      assert.ok(f.url.endsWith(f.name) && f.size > 1e8)
    }
    assert.equal(controlOf(controlDownload(kind)), kind)
    assert.ok(CONTROL_STRENGTH[kind] >= MIN_STRENGTH && CONTROL_STRENGTH[kind] <= 1)
  }
  assert.deepEqual([controlFiles('edges').length, controlFiles('depth').length, controlFiles('pose').length], [1, 2, 3])
  for (const no of ['edges', 'control:', 'control:x', null, undefined, {}]) assert.equal(controlOf(no), null)
  // Os que moram em pastas de modelo de imagem ficam fora do seletor.
  const inImageFolders = controlFiles('pose').filter(f => ['checkpoints', 'diffusion_models'].includes(f.directory)).map(f => f.name)
  assert.deepEqual(inImageFolders.sort(), [...READER_FILES].sort())
})

test('só modelos da aba Imagem, e só com os nós no motor', () => {
  for (const t of CONTROL_TEMPLATES) assert.ok(IMAGE_TEMPLATES.includes(t), t)
  const all = Object.fromEntries(CONTROL_KINDS.flatMap(k => { const p = fresh(); addGuide(p, { ...guide, kind: k }); return Object.values(p).map(n => [n.class_type, {}]) }))
  assert.equal(canGuide(all), true)
  const { RTDETR_detect, ...old } = all
  assert.ok(RTDETR_detect)
  assert.equal(canGuide(old), false)
  assert.equal(guideNodes('edges', 'f', 8, 8).guide_map.class_type, 'Canny')
})
