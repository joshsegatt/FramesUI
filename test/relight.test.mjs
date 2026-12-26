// @ts-check
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { graphInFile, withTextOf } from '../src/engine/history.mjs'
import { carryLight, relightPrompt } from '../src/engine/relight.mjs'

/** Imagem de 4 bytes por pixel. @param {number} width @param {number} height @param {(x: number, y: number) => number} value */
const pic = (width, height, value) => ({ width, height, data: Uint8Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : value((i >> 2) % width, Math.floor((i >> 2) / width)))) })
const at = (/** @type {{ data: Uint8Array | Buffer, width: number }} */ p, /** @type {number} */ x, /** @type {number} */ y) => p.data[(y * p.width + x) * 4]

test('a luz nova vai para a foto inteira com o detalhe da original', () => {
  // Riscas de um pixel, que somem ao diminuir, e a luz nova com metade do brilho.
  const photo = pic(120, 80, x => (x % 2 ? 140 : 100))
  const out = carryLight(photo, pic(30, 20, () => 60))
  assert.deepEqual([out.width, out.height, out.data.length], [120, 80, 120 * 80 * 4])
  assert.ok(at(out, 45, 30) - at(out, 44, 30) > 14, 'as riscas voltaram')
  assert.ok(at(out, 45, 30) - at(out, 44, 30) < 26, 'com a força da luz nova, que é metade')
  let sum = 0
  for (let i = 0; i < out.data.length; i += 4) sum += out.data[i]
  assert.ok(Math.abs(sum / (120 * 80) - 60) < 1.5, 'o brilho médio é o da luz nova')
})

test('onde a luz nova escondeu a cena, o detalhe antigo não volta', () => {
  // Quadrados grandes, que o modelo vê, com riscas finas por cima; na metade direita a luz nova é névoa lisa.
  const big = (/** @type {number} */ x, /** @type {number} */ y) => ((x >> 3) + (y >> 3)) % 2 ? 160 : 80
  const photo = pic(192, 96, (x, y) => big(x, y) + (x % 2 ? 15 : -15))
  const out = carryLight(photo, pic(96, 48, (x, y) => (x < 48 ? big(x * 2, y * 2) : 120)))
  const lines = (/** @type {number} */ from) => {
    let sum = 0
    for (let y = 16; y < 80; y++) for (let x = from; x < from + 48; x += 2) sum += at(out, x + 1, y) - at(out, x, y)
    return sum / (64 * 24)
  }
  assert.ok(lines(16) > 24, `na cena, as riscas voltam (${lines(16)})`)
  assert.ok(lines(128) < 3, `na névoa, não (${lines(128)})`)
})

test('sem luz nova a foto volta igual, e tamanhos que não dividem certo não falham', () => {
  const photo = pic(97, 61, (x, y) => 40 + x + y)
  const same = carryLight(photo, pic(97, 61, (x, y) => 40 + x + y))
  assert.deepEqual([...same.data], [...photo.data])
  assert.equal(carryLight(photo, pic(32, 32, () => 0)).data.length, 97 * 61 * 4)
})

test('foto que não é múltiplo do resultado: a textura fina volta como era', () => {
  // De 192 para 100 (1,92 vez): juntando um ponto aqui e dois ali, a foto diminuída serrilhava e o detalhe voltava errado.
  let s = 7
  const noise = Array.from({ length: 192 * 96 }, () => 60 + ((s = (s * 1103515245 + 12345) % 2147483648) % 140))
  const photo = pic(192, 96, (x, y) => noise[y * 192 + x])
  /** A média exata: 25 por 25 amostras em cada ponto do menor. */
  const lit = pic(100, 50, (x, y) => {
    let sum = 0
    for (let j = 0; j < 25; j++) for (let i = 0; i < 25; i++) sum += noise[Math.floor(((y + (j + 0.5) / 25) * 96) / 50) * 192 + Math.floor(((x + (i + 0.5) / 25) * 192) / 100)]
    return Math.round(sum / 625)
  })
  for (const redrawn of [false, true]) {
    const out = carryLight(photo, lit, redrawn)
    assert.ok(out, 'é o mesmo desenho')
    const off = out.data.reduce((n, v, i) => n + Math.abs(v - photo.data[i]), 0) / out.data.length
    assert.ok(off < 1.5, `redesenhada ${redrawn}: ${off.toFixed(2)} níveis de erro`)
  }
})

test('na imagem redesenhada, o grão que o modelo põe não esconde o desenho', () => {
  let s = 7
  const rand = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  // Formas de poucos pixels do resultado, a trama fina que só a foto tem, e 15 níveis de grão por cima do resultado.
  const shapes = (/** @type {number} */ x, /** @type {number} */ y) => 120 + 30 * Math.sin(x / 1.4) * Math.sin(y / 1.8)
  const photo = pic(384, 192, (x, y) => shapes(x / 2, y / 2) + ((x + y) % 2 ? 12 : -12))
  const grain = () => 15 * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
  const noise = Array.from({ length: 192 * 96 }, grain)
  const grainy = (/** @type {typeof shapes} */ of) => pic(192, 96, (x, y) => Math.min(255, Math.max(0, of(x, y) + noise[y * 192 + x])))
  assert.ok(carryLight(photo, grainy(shapes), true), 'o mesmo desenho, com grão')
  assert.equal(carryLight(photo, grainy((x, y) => 120 + 30 * Math.sin(x / 2.1 + 2) * Math.sin(y / 1.1)), true), null, 'outro desenho, com o mesmo grão')
})

test('na imagem redesenhada, a foto só de textura fina e fraca (areia, tecido) também recebe o detalhe', () => {
  let s = 7
  const sand = Array.from({ length: 192 * 96 }, () => 110 + ((s = (s * 1103515245 + 12345) % 2147483648) % 18))
  const photo = pic(384, 192, (x, y) => sand[(y >> 1) * 192 + (x >> 1)] + ((x + y) % 2 ? 6 : -6))
  assert.ok(carryLight(photo, pic(192, 96, (x, y) => sand[y * 192 + x]), true))
  assert.equal(carryLight(photo, pic(192, 96, (x, y) => sand[(95 - y) * 192 + 191 - x]), true), null, 'outra textura')
})

test('foto sem detalhe fino: o resultado do modelo é ampliado sem perder a nitidez', () => {
  // Ondas de 5 pontos do resultado sobre uma foto lisa: tudo o que sai é o resultado ampliado, e as ondas têm de chegar com a altura delas.
  const wave = (/** @type {number} */ x) => 120 + 60 * Math.sin((2 * Math.PI * (x + 0.5)) / 5)
  const out = carryLight(pic(200, 80, () => 120), pic(100, 40, wave))
  let off = 0
  for (let x = 20; x < 180; x++) off += Math.abs(at(out, x, 40) - wave((x + 0.5) / 2 - 0.5)) / 160
  assert.ok(off < 5, `${off.toFixed(1)} níveis de erro`)
  // Contorno duro, do preto ao branco: a curva passa do limite e tem de parar nele.
  const edge = carryLight(pic(200, 80, () => 120), pic(100, 40, x => (x < 50 ? 0 : 255)))
  assert.deepEqual([at(edge, 0, 0), at(edge, 96, 40), at(edge, 103, 40), at(edge, 199, 79)], [0, 0, 255, 255])
})

test('o resultado regravado guarda o pedido ao motor', () => {
  const block = (/** @type {string} */ type, /** @type {string} */ text) => {
    const b = Buffer.alloc(12 + text.length)
    b.writeUInt32BE(text.length)
    b.write(type + text, 4, 'latin1')
    return b
  }
  const png = (/** @type {Buffer[]} */ ...inside) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), block('IHDR', 'x'.repeat(13)), ...inside, block('IEND', '')])
  const graph = { 1: { class_type: 'SaveImage', inputs: {} } }
  const made = withTextOf(png(block('tEXt', `prompt\0${JSON.stringify(graph)}`), block('IDAT', 'a')), png(block('IDAT', 'grande')))
  assert.deepEqual(graphInFile(made), graph)
  assert.equal(made.toString('latin1').split('IDAT').length, 2)
  assert.ok(made.includes('grande'))
})

test('a foto maior que o resultado volta do motor junto com ele', () => {
  const ask = (/** @type {number} */ width, /** @type {number} */ height) => relightPrompt({ image: 'a.png', encoder: 'e', light: 'night', text: '', seed: 1, width, height })
  assert.deepEqual(ask(4000, 3000).before.inputs.images, ['in', 0])
  assert.equal(ask(1024, 1024).before, undefined)
})

test('na imagem redesenhada, o detalhe volta onde o desenho continua e não por cima do que ficou liso', () => {
  // Esquerda: faixas grandes que o modelo manteve; direita: lisa nos dois. Nas duas, uma trama fina que só a foto tem.
  const wide = (/** @type {number} */ x) => (x < 96 ? (Math.floor(x / 12) % 2 ? 160 : 80) : 120)
  const photo = pic(192, 96, (x, y) => wide(x) + ((x + y) % 2 ? 12 : -12))
  const lit = pic(96, 48, x => wide(x * 2))
  /** Quanto os vizinhos diferem numa faixa. @param {ReturnType<typeof carryLight>} p @param {number} from @param {number} to */
  const rough = (p, from, to) => {
    let sum = 0
    for (let y = 20; y < 76; y++) for (let x = from; x < to; x++) sum += Math.abs(p.data[(y * 192 + x) * 4] - p.data[(y * 192 + x + 1) * 4])
    return sum / (56 * (to - from))
  }
  const [light, edit] = [carryLight(photo, lit), carryLight(photo, lit, true)]
  assert.ok(rough(edit, 24, 72) > 15, 'o detalhe volta no desenho mantido')
  assert.ok(rough(edit, 130, 170) < 2, 'o lugar liso fica como o modelo desenhou')
  assert.ok(rough(light, 130, 170) > 15, 'na troca de luz, a textura do lugar liso volta')
})

test('na imagem redesenhada, a cor da foto não volta, e um desenho novo não recebe a textura dela', () => {
  const at3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c) => 120 + (Math.floor(x / 6) % 2 ? 40 : -40) + ((x + y) % 2 ? 12 : -12) * (c + 1)
  const colour = { width: 192, height: 96, data: Uint8Array.from({ length: 192 * 96 * 4 }, (_, i) => (i % 4 === 3 ? 255 : at3((i >> 2) % 192, Math.floor((i >> 2) / 192), i % 4))) }
  const grey = pic(96, 48, x => (Math.floor(x / 3) % 2 ? 160 : 80))
  const bw = carryLight(colour, grey, true)
  const [r, g, b] = [0, 1, 2].map(c => bw.data[(40 * 192 + 40) * 4 + c])
  assert.deepEqual([r, g], [g, b], 'o preto e branco continua sem cor')
  assert.notEqual(at(bw, 40, 40), at(bw, 41, 40), 'o detalhe volta')
  // Outro desenho no lugar: nada da trama.
  assert.equal(carryLight(colour, pic(96, 48, (_, y) => (Math.floor(y / 3) % 2 ? 160 : 80)), true), null)
})
