import assert from 'node:assert/strict'
import test from 'node:test'
import { bounds, cropPaint, editPlan, editPrompt, fadeEdges, findEdit, over, pastePrompt, roomAround, shrinks } from '../src/engine/edit.mjs'
import { expandPlan } from '../src/engine/expand.mjs'

const [W, H] = [320, 256]
/** Foto de mentira: degradê com textura. */
const photo = () => {
  const data = new Uint8Array(W * H * 4)
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) data.set([90 + x / 4 + ((x * 7 + y * 13) % 5), 110 + y / 5, 140, 255], i * 4)
  return { data, width: W, height: H }
}
const rect = (p, [x0, y0, x1, y1], color) => {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set(color, (y * p.width + x) * 4)
  return p
}
const paintOf = (w, h, [x0, y0, x1, y1]) => {
  const data = new Uint8Array(w * h)
  for (let y = y0; y < y1; y++) data.fill(255, y * w + x0, y * w + x1)
  return { data, width: w, height: h }
}
/** O que o modelo faz com a imagem toda: desloca a cor um pouco. */
const drift = p => {
  for (let i = 0; i < p.data.length; i++) if (i % 4 !== 3) p.data[i] = Math.min(255, p.data[i] + 5)
  return p
}
const at = (list, x, y, n = 1) => list.slice((y * W + x) * n, (y * W + x) * n + n)

test('recorte: em volta da pintura, com folga, dentro da imagem e perto de 1 milhão de pixels', () => {
  const full = editPlan(1344, 768, null)
  assert.deepEqual(full.box, { x: 0, y: 0, width: 1344, height: 768 })
  // Pintura pequena no canto de uma foto grande.
  const p = editPlan(4000, 3000, paintOf(400, 300, [395, 0, 400, 5]))
  assert.deepEqual(p.box, { x: 3552, y: 0, width: 448, height: 448 })
  for (const plan of [full, p, editPlan(6000, 800, null), editPlan(300, 200, paintOf(30, 20, [0, 0, 30, 20]))]) {
    assert.ok(plan.width % 32 === 0 && plan.height % 32 === 0)
    assert.ok(plan.width * plan.height > 900_000 && plan.width * plan.height < 1_200_000, `${plan.width}x${plan.height}`)
    assert.ok(plan.box.x >= 0 && plan.box.y >= 0)
  }
  assert.equal(bounds(paintOf(10, 10, [0, 0, 0, 0])), null)
  // A pintura cai no mesmo lugar quando vista pelo recorte.
  const seen = cropPaint(paintOf(400, 300, [395, 0, 400, 5]), 4000, 3000, p.box, 448, 448)
  assert.deepEqual(bounds(seen), { x: 398, y: 0, width: 50, height: 50 })
})

test('cola só o que mudou encostado na pintura, inteiro, mesmo com a pintura apertada', () => {
  const after = rect(rect(drift(photo()), [100, 80, 180, 160], [220, 30, 30, 255]), [270, 200, 300, 230], [20, 200, 20, 255])
  const got = findEdit(photo(), after, paintOf(W / 2, H / 2, [60, 50, 80, 70]))
  assert.equal(got.whole, false)
  assert.equal(at(got.alpha, 140, 120)[0], 255)
  assert.ok(at(got.alpha, 103, 83)[0] > 200, 'a borda do objeto entra, mesmo fora da pintura')
  assert.equal(at(got.alpha, 285, 215)[0], 0, 'mudança longe da pintura fica de fora')
  assert.equal(at(got.alpha, 20, 20)[0], 0, 'o resto é a original')
})

test('emenda: em volta do que mudou, a cor colada é a da original', () => {
  const before = photo()
  const got = findEdit(before, rect(drift(photo()), [100, 80, 180, 160], [220, 30, 30, 255]), null)
  for (const [x, y] of [[96, 120], [183, 120], [140, 76]]) {
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(at(got.patch, x, y, 4)[k] - at(before.data, x, y, 4)[k]) <= 4, `${x},${y}: ${at(got.patch, x, y, 4)} x ${at(before.data, x, y, 4)}`)
  }
})

test('sem mudança devolve nulo; mudança geral vale a imagem toda', () => {
  assert.equal(findEdit(photo(), drift(photo()), null), null)
  const night = photo()
  for (let i = 0; i < night.data.length; i++) if (i % 4 !== 3) night.data[i] *= 0.3
  assert.equal(findEdit(photo(), night, null).whole, true)
  // Mudou ao lado da pintura: melhor mostrar do que dizer que nada aconteceu.
  assert.ok(findEdit(photo(), rect(photo(), [200, 100, 260, 160], [0, 0, 0, 255]), paintOf(W, H, [10, 10, 40, 40])))
})

test('ponto transparente do modelo mostra a original, e não um buraco preto', () => {
  const hole = rect(photo(), [100, 80, 180, 160], [0, 0, 0, 0])
  assert.deepEqual(over(hole, photo()).data, photo().data)
  assert.equal(findEdit(photo(), over(hole, photo()), null), null, 'para o usuário, nada mudou')
  // Meio transparente: metade de cada (a cor chega já multiplicada).
  const half = { data: new Uint8Array([100, 0, 0, 128]), width: 1, height: 1 }
  assert.deepEqual([...over(half, { data: new Uint8Array([200, 200, 200, 255]), width: 1, height: 1 }).data], [200, 100, 100, 255])
})

test('recorte que mudou inteiro some nas bordas de dentro da imagem, não nas da imagem', () => {
  const alpha = new Uint8Array(W * H).fill(255)
  fadeEdges(alpha, W, H, { x: 0, y: 50, width: W, height: H }, W, 50 + H)
  assert.equal(at(alpha, 100, 0)[0], 0, 'em cima continua a imagem')
  assert.equal(at(alpha, 0, 128)[0], 255)
  assert.equal(at(alpha, 100, H - 1)[0], 255)
})

test('folga em volta da pintura: larga, arredondada e dentro da imagem', () => {
  const room = roomAround(paintOf(400, 300, [180, 130, 220, 170]))
  const b = bounds(room)
  assert.deepEqual(b, { x: 144, y: 94, width: 112, height: 112 }, '36 pontos para cada lado')
  assert.equal(room.data[(130 - 34) * 400 + 180 - 34], 0, 'o canto é arredondado')
})

test('os pedidos ao motor só ligam em nós que existem', () => {
  const plan = editPlan(1344, 768, null)
  const all = [
    editPrompt({ image: 'a.png', mask: null, room: null, encoder: 'e', text: 'Remove the bike.', seed: 1, plan }),
    editPrompt({ image: 'a.png', mask: 'm.png', room: 'r.png', encoder: 'e', text: 'Remove the bike.', seed: 1, plan }),
    pastePrompt({ image: 'a.png', patch: 'p.png', alpha: 'q.png', box: plan.box, transparent: true }),
  ]
  for (const p of all) for (const n of Object.values(p)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) assert.ok(v[0] in p, `${n.class_type} liga em ${v[0]}`)
  assert.match(all[0].text.inputs.text, /^Remove the bike\. Change only/)
  assert.match(all[1].text.inputs.text, /^Remove the bike in image 1, at the place and size shown by image 2\./)
  assert.ok(!/mask|white/i.test(all[1].text.inputs.text), '"mask" vira máscara no rosto, "white" desenha a pintura na foto')
  assert.equal(all[0].start.class_type, 'EmptyFlux2LatentImage')
  assert.equal(all[1].start.class_type, 'SetLatentNoiseMask')
})

test('edição da imagem toda volta ao tamanho da original (antes saía com ~1 MP e a proporção do modelo)', () => {
  const plan = editPlan(4000, 3000, null)
  assert.ok(plan.width * plan.height < 4000 * 3000 / 4, 'o modelo trabalha menor')
  const p = pastePrompt({ image: 'a.png', patch: 'p.png', alpha: 'q.png', box: plan.box, transparent: true })
  assert.deepEqual([p.patchFit.inputs.width, p.patchFit.inputs.height], [4000, 3000])
  assert.equal(p.paste.inputs.destination[0], 'in')
  assert.deepEqual(p.save.inputs.images, ['cut', 0], 'a transparência da original volta')
})

test('seleção: máscara sólida serve; vazia ou com ruído espalhado, não', async () => {
  const { maskLooksBad } = await import('../src/renderer/mask.ts')
  const W = 200
  const H = 200
  const img = fill => {
    const d = new Uint8ClampedArray(W * H * 4)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(y * W + x) * 4] = fill(x, y) ? 255 : 0
    return d
  }
  assert.equal(maskLooksBad(img((x, y) => (x - 100) ** 2 + (y - 100) ** 2 < 60 ** 2), W, H), false, 'um objeto inteiro')
  assert.equal(maskLooksBad(img(() => false), W, H), true, 'nada selecionado')
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  assert.equal(maskLooksBad(img(() => rand() < 0.3), W, H), true, 'pontinhos espalhados')
})

test('aviso de resultado menor: só quando a imagem grande encolhe de verdade', () => {
  assert.equal(shrinks(4000, 3000, editPlan(4000, 3000, null)), true)
  assert.equal(shrinks(1024, 1024, editPlan(1024, 1024, null)), false)
  assert.equal(shrinks(1040, 1040, editPlan(1040, 1040, null)), false)
  assert.equal(shrinks(512, 512, editPlan(512, 512, null)), false)
  // Expandir a 16:9 do app: o quadrado guarda a original no tamanho dela; o vertical, não.
  assert.equal(shrinks(1344, 768, expandPlan(1344, 768, '1:1').box), false)
  assert.equal(shrinks(1344, 768, expandPlan(1344, 768, '9:16').box), true)
})
