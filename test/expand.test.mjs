import assert from 'node:assert/strict'
import test from 'node:test'
import { EXPAND_FORMATS, expandPlan, expandPrompt, sameShape } from '../src/engine/expand.mjs'
import { LIGHT_NAMES, LIGHTS, relightPrompt } from '../src/engine/relight.mjs'

/** Todo nó liga em nós que existem no pedido. @param {Record<string, { class_type: string, inputs: Record<string, unknown> }>} p */
const linked = p => {
  for (const n of Object.values(p)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in p, `${n.class_type} liga em ${v[0]}`)
}

test('expandir: a tela tem o formato pedido, a original inteira no meio e no tamanho dela quando cabe', () => {
  for (const format of EXPAND_FORMATS) {
    const { width, height, box } = expandPlan(1344, 768, format)
    assert.equal(width % 16, 0)
    assert.equal(height % 16, 0)
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, `${format}: a original cabe`)
    assert.ok(Math.abs(box.width / box.height - 1344 / 768) < 0.01, `${format}: a original não é esticada`)
    assert.ok(width * height <= 2_200_000, `${format}: até perto de 2 megapixels`)
    assert.ok(width * height > box.width * box.height * 1.3, `${format}: há área nova`)
    // No meio: as sobras dos dois lados diferem no máximo um ponto.
    assert.ok(Math.abs(width - box.width - 2 * box.x) <= 1 && Math.abs(height - box.height - 2 * box.y) <= 1, `${format}: no meio`)
  }
  assert.deepEqual(expandPlan(1344, 768, '1:1'), { width: 1344, height: 1344, anchor: 'center', box: { x: 0, y: 288, width: 1344, height: 768 }, full: null })
  const tall = expandPlan(1344, 768, '9:16')
  assert.ok(Math.abs(tall.width / tall.height - 9 / 16) < 0.02)
  // Imagem pequena sobe para perto de 1 megapixel; o formato que já é o dela vira mais espaço.
  assert.ok(expandPlan(512, 512, '16:9').width * expandPlan(512, 512, '16:9').height >= 1024 * 1024 * 0.98)
  assert.ok(sameShape(1344, 768, '16:9') && !sameShape(1344, 768, '1:1') && !sameShape(1344, 768, 'more'))
  const more = expandPlan(1344, 768, '16:9')
  assert.ok(more.box.x > 0 && more.box.y > 0, 'mais espaço cresce dos quatro lados')
})

test('expandir: o miolo fica preso à original, só a borda é gerada e a original volta por cima', () => {
  const plan = expandPlan(1024, 1024, '16:9')
  const p = expandPrompt({ image: 'a.png', encoder: 'e', text: 'a small fishing village on the left. ', seed: 7, plan })
  linked(p)
  assert.match(p.text.inputs.text, /^Zoom out: .* In the new areas: a small fishing village on the left\. Keep the content of image 1 identical/)
  assert.ok(!/In the new areas/.test(expandPrompt({ image: 'a.png', encoder: 'e', text: ' ', seed: 7, plan }).text.inputs.text))
  assert.ok(!/mask|white|gr[ae]y/i.test(p.text.inputs.text), 'o texto não fala da borda: o modelo a copiaria')
  const { left, top, right, bottom } = /** @type {Record<string, number>} */ (p.pad.inputs)
  assert.equal(left + right + plan.box.width, plan.width)
  assert.equal(top + bottom + plan.box.height, plan.height)
  assert.equal(p.start.class_type, 'SetLatentNoiseMask')
  assert.deepEqual(p.padLatent.inputs.pixels, ['xCrop', 0], 'nada de cinza encostado na foto')
  assert.deepEqual(p.photoLatent.inputs.pixels, ['fit', 0], 'a referência é a original, sem a borda')
  assert.deepEqual(p.paste.inputs.source, ['fit', 0])
  // A emenda some só nos lados que cresceram: em 16:9 a partir do quadrado, esquerda e direita.
  assert.deepEqual([p.soft.inputs.left, p.soft.inputs.top, p.soft.inputs.right, p.soft.inputs.bottom].map(v => Number(v) > 0), [true, false, true, false])
  assert.equal(p.save.class_type, 'SaveImage')
})

test('trocar a luz: a foto inteira, a luz pronta ou a da pessoa, e o resto igual', () => {
  assert.equal(LIGHT_NAMES.length, 6)
  const p = relightPrompt({ image: 'a.png', encoder: 'e', light: 'golden', text: '', seed: 3, width: 1344, height: 768 })
  linked(p)
  assert.equal(p.text.inputs.text, `Relight this photo with ${LIGHTS.golden}. Keep everything else identical: the same subjects, faces, poses, objects, materials, composition and camera angle. Change only the lighting, shadows and reflections.`)
  assert.equal(p.start.class_type, 'EmptyFlux2LatentImage')
  assert.ok(!('before' in p))
  assert.equal(p.after.class_type, 'SaveImage')
  const own = relightPrompt({ image: 'a.png', encoder: 'e', light: null, text: 'the red glow of a fireplace on the left.', seed: 3, width: 1344, height: 768 })
  assert.match(own.text.inputs.text, /^Relight this photo with the red glow of a fireplace on the left\. Keep/)
  // Sem luz e sem texto, a de estúdio (nunca um pedido vazio).
  assert.match(relightPrompt({ image: 'a.png', encoder: 'e', light: null, text: ' ', seed: 3, width: 800, height: 600 }).text.inputs.text, /softbox/)
})

test('expandir com âncora: a original vai para a borda ou o canto pedido, e a área nova para o outro lado', async () => {
  const { expandPlan, expandPrompt, EXPAND_ANCHORS } = await import('../src/engine/expand.mjs')
  const top = expandPlan(1344, 768, '1:1', 'top')
  assert.deepEqual(top.box, { x: 0, y: 0, width: 1344, height: 768 }, 'em cima: tudo de novo fica embaixo')
  const corner = expandPlan(1024, 1024, 'more', 'bottom-right')
  assert.equal(corner.box.x + corner.box.width, corner.width)
  assert.equal(corner.box.y + corner.box.height, corner.height)
  for (const a of EXPAND_ANCHORS) {
    const p = expandPlan(1024, 768, 'more', a)
    assert.ok(p.box.x >= 0 && p.box.y >= 0 && p.box.x + p.box.width <= p.width && p.box.y + p.box.height <= p.height, `${a}: a original cabe na tela`)
  }
  const graph = expandPrompt({ image: 'a.png', encoder: 'e', text: '', seed: 1, plan: corner })
  assert.match(graph.text.inputs.text, /at the bottom right\.$/, 'o pedido diz onde a original está')
  assert.equal(graph.pad.inputs.right, 0)
  assert.equal(graph.pad.inputs.bottom, 0)
})

test('trocar a luz com direção: uma frase a mais no pedido; sem direção, o pedido de antes', async () => {
  const { relightPrompt } = await import('../src/engine/relight.mjs')
  const base = { image: 'a.png', encoder: 'e', light: 'studio', text: '', seed: 1, width: 1024, height: 1024 }
  assert.match(relightPrompt({ ...base, from: 'left' }).text.inputs.text, /The main light comes from the left\.$/)
  assert.match(relightPrompt({ ...base, from: 'behind' }).text.inputs.text, /behind the subject\.$/)
  assert.doesNotMatch(relightPrompt(base).text.inputs.text, /main light comes from/)
})

test('expandir: a foto grande volta com o tamanho dela, encostada onde estava', () => {
  assert.equal(expandPlan(1024, 1024, '16:9').full, null)
  for (const [w, h] of [[4000, 3000], [3024, 4032], [1344, 768], [2401, 1599]])
    for (const format of EXPAND_FORMATS)
      for (const anchor of /** @type {const} */ (['center', 'top-left', 'bottom-right'])) {
        const { full, width, height, box } = expandPlan(w, h, format, anchor)
        if (!full) continue
        const b = full.box
        const name = `${w}x${h} ${format} ${anchor}`
        assert.deepEqual([b.width, b.height], [w, h], name)
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + w <= full.width && b.y + h <= full.height, name)
        // O mesmo enquadramento em que o modelo gerou: até um ponto de diferença.
        const [kx, ky] = [w / box.width, h / box.height]
        for (const [big, little, k] of [[b.x, box.x, kx], [b.y, box.y, ky], [full.width, width, kx], [full.height, height, ky]]) assert.ok(Math.abs(big - little * k) <= 1, `${name}: ${big} e ${little * k}`)
        assert.equal(b.x === 0, box.x === 0, name)
        assert.equal(b.x + w === full.width, box.x + box.width === width, name)
        assert.equal(b.y + h === full.height, box.y + box.height === height, name)
      }
  const huge = expandPlan(8000, 6000, 'more').full
  assert.ok(huge && huge.width * huge.height <= 50_000_000 && huge.box.width < 8000)
  // O resultado tem de abrir nas outras ferramentas (até 50 megapixels), e o motor recusa lado acima de 16384.
  for (const [w, h] of [[8000, 6000], [7071, 7071], [12000, 900], [900, 12000], [16000, 500]]) {
    for (const format of EXPAND_FORMATS) {
      const { full } = expandPlan(w, h, format)
      assert.ok(!full || (Math.max(full.width, full.height) <= 16384 && full.width * full.height <= 50_000_000), `${w}x${h} ${format}`)
    }
  }
})

test('expandir: a borda é a própria foto espelhada, e cobre a tela em qualquer formato', () => {
  for (const [w, h] of [[2400, 1600], [896, 512], [12000, 900], [900, 12000], [16000, 50], [11000, 100]])
    for (const format of EXPAND_FORMATS)
      for (const anchor of /** @type {const} */ (['center', 'top-left', 'bottom-right'])) {
        const plan = expandPlan(w, h, format, anchor)
        const p = expandPrompt({ image: 'a.png', encoder: 'e', text: '', seed: 1, plan })
        linked(p)
        const { box } = plan
        const name = `${w}x${h} ${format} ${anchor}`
        for (const [axis, size, at, whole] of /** @type {const} */ ([['x', box.width, box.x, plan.width], ['y', box.height, box.y, plan.height]])) {
          const crop = /** @type {Record<string, number> | undefined} */ (p[`${axis}Crop`]?.inputs)
          assert.equal(!!crop, whole > size, name)
          if (!crop) continue
          const copies = Math.max(...Object.keys(p).map(k => Number(k.match(`^${axis}(\\d+)$`)?.[1] ?? 0)))
          const turned = /** @type {any} */ (p[`${axis}2`].inputs).image1[0] === `${axis}Flip` // a primeira cópia é a virada
          assert.equal((crop[axis] + at) % (2 * size), turned ? size : 0, `${name}: no lugar da foto fica ela, sem virar`)
          assert.ok(crop[axis] <= size && crop[axis] <= 16384, `${name}: o motor só corta até 16384`)
          assert.ok(crop[axis] + whole <= copies * size, `${name}: cobre a tela`)
        }
        assert.ok(Object.keys(p).length < 50, `${name}: foto fina não vira centenas de nós`)
      }
})

test('expandir: a foto grande entra por cima da tela ampliada', () => {
  const p = expandPrompt({ image: 'a.png', encoder: 'e', text: '', seed: 1, plan: expandPlan(4000, 3000, 'more') })
  linked(p)
  assert.deepEqual([p.paste.inputs.destination, p.paste.inputs.source], [['canvas', 0], ['whole', 0]])
  assert.deepEqual([p.whole.inputs.width, p.whole.inputs.height, p.solid.inputs.width], [4000, 3000, 4000])
  assert.deepEqual(p.canvas.inputs.image, ['decode', 0])
})
