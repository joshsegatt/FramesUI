import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { graphOf, readEntries, readSaved, recoverCut, saveEntries, writeEntries } from '../src/engine/history.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-history-'))
after(() => rmSync(dir, { recursive: true, force: true }))
const out = path.join(dir, 'output')
const file = path.join(dir, 'frames-history.json')
mkdirSync(out)

const graph = {
  1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'modelo.safetensors' } },
  2: { class_type: 'CLIPTextEncode', inputs: { text: 'a red fox, coração' } },
  3: { class_type: 'KSampler', inputs: { seed: 42, steps: 25, cfg: 6, positive: ['2', 0] } },
  4: { class_type: 'CreateVideo', inputs: { width: 832, height: 480, length: 49, fps: 24 } },
}
const block = (type, data) => {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, data, Buffer.alloc(4)])
}
/** PNG como o motor grava: tamanho no cabeçalho e o pedido num texto (latin1: acento vai escapado no JSON). */
const png = g => {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(1344, 0)
  ihdr.writeUInt32BE(768, 4)
  const json = JSON.stringify(g).replace(/[\u0080-￿]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), block('IHDR', ihdr), block('tEXt', Buffer.from(`prompt\0${json}`, 'latin1')), block('IEND', Buffer.alloc(0))])
}
/** Pedaço de MP4 com as etiquetas do motor: chave "prompt" e o bloco "data" com o JSON. */
const mp4 = g => {
  const json = Buffer.from(JSON.stringify(g))
  const size = Buffer.alloc(4)
  size.writeUInt32BE(json.length + 16)
  return Buffer.concat([Buffer.from('ftypkeys\0\0\0\x0emdtaprompt\0\0\0\x0fmdtaencoder\0\0\0\0ilst\0\0\0\0\0\0\0\x01', 'latin1'), size, Buffer.from('data\0\0\0\x01\0\0\0\0', 'latin1'), json, Buffer.from('\0\0\0\x20\0\0\0\x02resto')])
}
const save = (name, bytes, seconds) => {
  writeFileSync(path.join(out, name), bytes)
  utimesSync(path.join(out, name), seconds, seconds)
}
const entry = n => ({ file: `Frames_${n}.png`, prompt: 'x', seed: 1, steps: 1, cfg: 1, width: 1, height: 1, model: '', seconds: 1, at: 2_000_000 + n, fav: n === 0 })

test('histórico passa de 500 itens sem perder nenhum, nem os favoritos', () => {
  const list = Array.from({ length: 1200 }, (_, n) => entry(n))
  for (const e of list) writeFileSync(path.join(out, e.file), '')
  writeEntries(file, list)
  const back = readEntries(file, out)
  assert.equal(back.length, 1200)
  assert.equal(back[0].fav, true)
  assert.ok(!existsSync(`${file}.new`))
  // Arquivo apagado do disco sai da lista.
  rmSync(path.join(out, 'Frames_7.png'))
  assert.equal(readEntries(file, out).length, 1199)
})

test('histórico estragado é guardado ao lado em vez de sumir', () => {
  writeFileSync(file, '[{"file":"Frames_1.p')
  assert.deepEqual(readEntries(file, out), [])
  assert.equal(readFileSync(`${file}.bad`, 'utf8'), '[{"file":"Frames_1.p')
})

test('pasta de saída que não dá para ler agora não apaga o histórico (antes virava "estragado" e a lista vazia)', () => {
  const list = [entry(1), entry(2)]
  writeEntries(file, list)
  rmSync(`${file}.bad`, { force: true })
  const back = readEntries(file, path.join(out, 'pasta-que-nao-existe'))
  assert.equal(back.length, 2, 'a lista vem inteira')
  assert.ok(!existsSync(`${file}.bad`), 'o histórico não é tratado como estragado')
  // JSON que não é lista: estragado.
  writeFileSync(file, '{"file":"x"}')
  assert.deepEqual(readEntries(file, out), [])
  assert.ok(existsSync(`${file}.bad`))
})

test('histórico preso por outro programa não vira lista vazia, e nada é gravado por cima', () => {
  const held = path.join(path.dirname(file), 'preso.json')
  assert.deepEqual(readEntries(held, out), [], 'arquivo que não existe: histórico vazio')
  mkdirSync(held) // uma pasta no lugar dele: existe e não dá para ler
  assert.throws(() => readEntries(held, out), /could not be read/)
  assert.throws(() => saveEntries(held, out, [entry(1)]), /could not be read/)
  rmSync(held, { recursive: true })
})

test('o que o limite antigo cortou volta, lido de dentro dos arquivos', () => {
  const list = Array.from({ length: 500 }, (_, n) => entry(n))
  save('Frames_antiga.png', png(graph), 1000)
  save('Frames_video_1_.mp4', mp4(graph), 1500)
  save('Frames_sem_pedido.png', Buffer.from('nada'), 1000)
  save('trilha.png', png(graph), 1000) // de outro programa que usa o mesmo motor
  save('Frames_nova.png', png(graph), 3000) // mais nova que o corte: não foi o limite que tirou
  const back = recoverCut(list, out, 'Fluxo')
  assert.deepEqual(back.map(e => e.file), ['Frames_video_1_.mp4', 'Frames_antiga.png'])
  const { graph: g, ...image } = back[1]
  assert.deepEqual(image, { file: 'Frames_antiga.png', prompt: 'a red fox, coração', seed: 42, steps: 25, cfg: 6, width: 1344, height: 768, model: 'modelo.safetensors', seconds: 0, at: 1_000_000 })
  assert.deepEqual(g, graph)
  assert.deepEqual([back[0].kind, back[0].width, back[0].height, back[0].duration], ['video', 832, 480, 2])
  assert.deepEqual(recoverCut([...list, ...back], out, ''), [], 'de novo, nada a fazer')
  // Histórico estragado (vazio): volta tudo o que tem o pedido dentro do arquivo.
  assert.deepEqual(recoverCut([], out, '').map(e => e.file), ['Frames_nova.png', 'Frames_video_1_.mp4', 'Frames_antiga.png'])
})

test('configurações da tela no histórico: só objeto simples e pequeno', async () => {
  const { keepParams } = await import('../src/engine/history.mjs')
  assert.deepEqual(keepParams({ kind: 'image', ui: { prompt: 'a' } }), { kind: 'image', ui: { prompt: 'a' } })
  assert.equal(keepParams(null), undefined)
  assert.equal(keepParams([1, 2]), undefined)
  assert.equal(keepParams({ big: 'x'.repeat(20_001) }), undefined)
})
test('imagem com transparência: tipo de cor e tRNS do PNG, e alfa do WEBP', async () => {
  const { hasAlpha } = await import('../src/engine/history.mjs')
  const chunk = (/** @type {string} */ kind, /** @type {number} */ size) => {
    const b = Buffer.alloc(12 + size)
    b.writeUInt32BE(size, 0)
    b.write(kind, 4, 'latin1')
    return b
  }
  const png = (/** @type {number} */ type, /** @type {Buffer[]} */ more = []) => {
    const ihdr = chunk('IHDR', 13)
    ihdr[8 + 9] = type // byte 25 do arquivo: o tipo de cor
    return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, ...more, chunk('IDAT', 4), chunk('IEND', 0)]))
  }
  assert.equal(hasAlpha(png(6)), true, 'cor com alfa')
  assert.equal(hasAlpha(png(4)), true, 'cinza com alfa')
  assert.equal(hasAlpha(png(2)), false, 'cor sem alfa')
  assert.equal(hasAlpha(png(3, [chunk('PLTE', 6), chunk('tRNS', 2)])), true, 'paleta com tRNS')
  assert.equal(hasAlpha(png(3, [chunk('PLTE', 6)])), false, 'paleta sem tRNS')
  assert.equal(hasAlpha(png(2, [chunk('tRNS', 6)])), true, 'cor com uma cor transparente')
  const webp = (/** @type {string} */ kind, /** @type {(b: Buffer) => void} */ set) => {
    const b = Buffer.alloc(40)
    b.write('RIFF', 0, 'latin1')
    b.write('WEBP', 8, 'latin1')
    b.write(kind, 12, 'latin1')
    set(b)
    return new Uint8Array(b)
  }
  assert.equal(hasAlpha(webp('VP8X', b => (b[20] = 0x10))), true, 'WEBP estendido com alfa')
  assert.equal(hasAlpha(webp('VP8X', b => (b[20] = 0x08))), false, 'WEBP estendido sem alfa')
  assert.equal(hasAlpha(webp('VP8L', b => b.writeUInt32LE(1 << 28, 21))), true, 'WEBP sem perda com alfa')
  assert.equal(hasAlpha(webp('VP8L', b => b.writeUInt32LE(0x0fffffff, 21))), false, 'WEBP sem perda sem alfa')
  assert.equal(hasAlpha(webp('VP8 ', () => {})), false, 'WEBP com perda simples')
  assert.equal(hasAlpha(Uint8Array.from([0xff, 0xd8])), false, 'JPG')
})

test('LoRA: força 0 continua 0; só o que não é número vira 1', async () => {
  const { loraStrength } = await import('../src/engine/client.mjs')
  assert.equal(loraStrength(0), 0)
  assert.equal(loraStrength('0'), 0)
  assert.equal(loraStrength(0.35), 0.35)
  assert.equal(loraStrength(3), 2)
  assert.equal(loraStrength(-1), 0)
  for (const v of [undefined, null, '', 'x', true]) assert.equal(loraStrength(v), 1, String(v))
})

test('versões: a corrente até o resultado e as feitas a partir dele, só com o que está no histórico', async () => {
  const { versionsOf } = await import('../src/renderer/versions.ts')
  // Do mais novo ao mais velho, como o histórico.
  const h = [{ file: 'e3', parent: 'e1' }, { file: 'e2', parent: 'e1' }, { file: 'e1', parent: 'a' }, { file: 'a' }, { file: 'x', parent: 'sumiu' }, { file: 'l', parent: 'l' }]
  assert.deepEqual(versionsOf(h, 'e2').chain.map(e => e.file), ['a', 'e1', 'e2'])
  assert.deepEqual(versionsOf(h, 'e1').next.map(e => e.file), ['e2', 'e3'], 'na ordem em que foram feitas')
  assert.deepEqual(versionsOf(h, 'x').chain.map(e => e.file), ['x'], 'origem que saiu do histórico')
  assert.deepEqual(versionsOf(h, 'l').chain.map(e => e.file), ['l'], 'laço não trava')
  assert.deepEqual(versionsOf(h, 'nada').chain, [])
})

test('item recuperado: o texto vem do leitor de texto que o amostrador usa, também no Qwen-Image 2.1 (campo prompt)', async () => {
  const { entryFromGraph, promptOf } = await import('../src/engine/history.mjs')
  const { imagePrompt } = await import('../src/engine/image.mjs')
  const { readFileSync } = await import('node:fs')
  const info = JSON.parse(readFileSync(new URL('./fixtures/catalog.json', import.meta.url), 'utf8'))
  const base = { prompt: 'um farol na neblina', negative: 'borrado', width: 1152, height: 896, batch: 1, seed: 1234 }
  for (const name of ['image_qwen_image_2_1_turbo_t2i', 'image_z_image_turbo']) {
    const flow = JSON.parse(readFileSync(new URL(`./fixtures/comfy/${name}.json`, import.meta.url), 'utf8'))
    const { prompt } = imagePrompt(flow, info, base)
    const e = entryFromGraph({ file: 'Frames_00001_.png', bytes: new Uint8Array(32), graph: prompt, seconds: 0, at: 0, untitled: 'Workflow' })
    assert.equal(e.prompt, 'um farol na neblina', name)
  }
  // O negativo vem antes no grafo: o positivo do amostrador ganha.
  const g = {
    neg: { class_type: 'CLIPTextEncode', inputs: { text: 'borrado', clip: ['c', 0] } },
    pos: { class_type: 'CLIPTextEncode', inputs: { text: 'um gato', clip: ['c', 0] } },
    guide: { class_type: 'FluxGuidance', inputs: { conditioning: ['pos', 0], guidance: 3 } },
    k: { class_type: 'KSampler', inputs: { positive: ['guide', 0], negative: ['neg', 0] } },
    gen: { class_type: 'TextGenerate', inputs: { prompt: 'escreva um poema' } },
  }
  assert.equal(promptOf(g), 'um gato')
  assert.equal(promptOf({ x: { class_type: 'TextGenerate', inputs: { prompt: 'só gerar texto' } } }), undefined, 'o prompt do TextGenerate não é o pedido')
  assert.equal(promptOf({ s: { class_type: 'Anything', inputs: { text: 'solto' } } }), 'solto')
})

test('Agente: dois "voltar" seguidos andam um a partir do outro, e voltar depois de editar volta à imagem de antes da edição', async () => {
  const { backTarget } = await import('../src/renderer/versions.ts')
  const A = { file: 'a.png' }
  const B = { file: 'b.png', parent: 'a.png' }
  const C = { file: 'c.png', parent: 'b.png' }
  const history = [C, B, A]
  // [back, back] sobre A→B→C: cada passo parte do resultado do anterior.
  const first = backTarget(history, C, 'previous')
  assert.equal(first?.file, 'b.png')
  assert.equal(backTarget(history, first, 'previous')?.file, 'a.png')
  assert.equal(backTarget(history, A, 'previous'), null, 'a original não tem anterior')
  assert.equal(backTarget(history, C, 'original')?.file, 'a.png')
  // [edit, back]: a edição nova (D) ainda não está no histórico da tela; vem pelo que o plano fez.
  const D = { file: 'd.png', parent: 'c.png' }
  assert.equal(backTarget(history, D, 'previous'), null, 'sem o que o plano fez, não acha')
  assert.equal(backTarget([D, ...history], D, 'previous')?.file, 'c.png')
})

test('depois de apagar pelo app, a abertura não traz de volta os arquivos soltos da pasta', async () => {
  const { markCleared, mayRecover } = await import('../src/engine/history.mjs')
  const f = path.join(dir, 'apagado.json')
  assert.equal(mayRecover(f), true, 'sem histórico e sem marca: procura')
  writeEntries(f, [])
  assert.equal(mayRecover(f), true, 'lista vazia de antes da marca: procura')
  // O caso que a marca resolve: apagou tudo, e a lista vazia faria voltar cada arquivo da pasta.
  assert.ok(recoverCut(readEntries(f, out), out, '').length > 0, 'sem a marca, voltariam')
  markCleared(f)
  assert.equal(mayRecover(f), false, 'apagado de propósito: não procura')
  writeFileSync(f, '{estragado')
  assert.equal(mayRecover(f), true, 'histórico estragado: procura mesmo com a marca')
  rmSync(f)
  assert.equal(mayRecover(f), true, 'histórico sumido: procura mesmo com a marca')
})

test('uma linha estragada no meio do histórico não leva as outras, e o arquivo de antes fica guardado', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-linha-'))
  const file = path.join(dir, 'h.json')
  const out = path.join(dir, 'output')
  mkdirSync(out)
  writeFileSync(path.join(out, 'a.png'), 'x')
  try {
    const broken = '[null, {"file":"a.png","prompt":"farol"}, 3, "x", {"prompt":"sem arquivo"}, {"file":7}]'
    writeFileSync(file, broken)
    assert.deepEqual(readEntries(file, out).map(e => e.file), ['a.png'])
    assert.equal(readFileSync(`${file}.bad`, 'utf8'), broken)
    // A geração seguinte volta a ser gravada.
    writeEntries(file, [/** @type {any} */ ({ file: 'a.png' }), ...readEntries(file, out)])
    assert.equal(readEntries(file, out).length, 2)
    writeFileSync(file, '[null]')
    assert.deepEqual(readEntries(file, out), [])
    // Com a pasta de saída fora do ar também: a lista vai inteira, sem a linha ruim.
    writeFileSync(file, broken)
    assert.equal(readEntries(file, path.join(dir, 'nao-existe')).length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('GIF do Video Combine: o tamanho sai do cabeçalho do arquivo', async () => {
  const { entryFromGraph } = await import('../src/engine/history.mjs')
  const bytes = Buffer.from('474946383961400190000000', 'hex') // GIF89a, 320 x 144
  const e = entryFromGraph({ file: 'Frames_00001.gif', bytes, graph: {}, seconds: 1, at: 1, untitled: 'Workflow' })
  assert.deepEqual([e.width, e.height, e.kind], [320, 144, undefined])
})

test('imagem que um nó salvou em JPEG, WebP ou AVIF: o tamanho sai do cabeçalho do arquivo, e arquivo estranho fica sem tamanho', async () => {
  const { entryFromGraph } = await import('../src/engine/history.mjs')
  const sizeOf = (file, bytes) => {
    const e = entryFromGraph({ file, bytes, graph: {}, seconds: 1, at: 1, untitled: 'Workflow' })
    return [e.width, e.height]
  }
  // Os três gravados pelo Pillow do motor, 64 x 40; do JPEG, só o começo, até o tamanho.
  const jpeg = Buffer.concat([Buffer.from('ffd8ffe000104a46494600010100000100010000ffc0001108002800400301220002110103110', 'hex'), Buffer.alloc(16)])
  const webp = Buffer.from('UklGRkoAAABXRUJQVlA4ID4AAACwAwCdASpAACgAPtForlIoJiQioqgBABoJZwDUQoAAFRpjHFMG+AD+5fo/7U2Kqed3+a+IFwX+FKx+6EAAAA==', 'base64')
  const avif = Buffer.from('AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAALAAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAQAAAACgAAAAQcGl4aQAAAAADCAgI', 'base64')
  assert.deepEqual([sizeOf('a.jpeg', jpeg), sizeOf('a.webp', webp), sizeOf('a.avif', avif)], [[64, 40], [64, 40], [64, 40]])
  for (const f of ['a.jpg', 'a.webp', 'a.avif', 'a.png']) assert.deepEqual([sizeOf(f, Buffer.alloc(64)), sizeOf(f, avif.subarray(0, 24)), sizeOf(f, Buffer.alloc(0))], [[0, 0], [0, 0], [0, 0]], f)
})

test('resultado que sumiu da pasta fica guardado no histórico e volta com o favorito; o apagado pelo app sai de vez', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-sumiu-'))
  const file = path.join(dir, 'h.json')
  const out = path.join(dir, 'output')
  mkdirSync(out)
  const put = name => writeFileSync(path.join(out, name), 'x')
  const names = () => readEntries(file, out).map(e => e.file)
  const one = (name, at, more) => /** @type {any} */ ({ file: name, prompt: 'farol', at, ...more })
  try {
    for (const n of ['c.png', 'b.png', 'a.png']) put(n)
    saveEntries(file, out, [one('c.png', 3), one('b.png', 2, { fav: true }), one('a.png', 1)])
    rmSync(path.join(out, 'b.png'))
    assert.deepEqual(names(), ['c.png', 'a.png'])
    // Uma geração nova grava a lista que a tela vê.
    put('d.png')
    saveEntries(file, out, [one('d.png', 4), ...readEntries(file, out)])
    assert.deepEqual(names(), ['d.png', 'c.png', 'a.png'])
    put('b.png')
    assert.deepEqual(names(), ['d.png', 'c.png', 'b.png', 'a.png'])
    assert.equal(readEntries(file, out)[2].fav, true)
    // Apagado pelo app: não volta nem com o arquivo de novo na pasta.
    rmSync(path.join(out, 'b.png'))
    saveEntries(file, out, readEntries(file, out), ['b.png'])
    put('b.png')
    assert.deepEqual(names(), ['d.png', 'c.png', 'a.png'])
    // O motor deu o mesmo nome a um resultado novo: vale o novo, uma vez só.
    rmSync(path.join(out, 'a.png'))
    saveEntries(file, out, [one('a.png', 9), ...readEntries(file, out)])
    put('a.png')
    assert.deepEqual(readEntries(file, out).map(e => [e.file, e.at]), [['a.png', 9], ['d.png', 4], ['c.png', 3]])
    // Pasta fora do ar: nada some.
    saveEntries(file, path.join(dir, 'nada'), readEntries(file, path.join(dir, 'nada')))
    assert.equal(names().length, 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('histórico na memória: mesmo arquivo, cópias, mudança por fora e a cópia de antes', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-hist-'))
  const file = path.join(dir, 'h.json')
  const out = path.join(dir, 'out')
  mkdirSync(out)
  for (const f of ['a.png', 'b.png']) writeFileSync(path.join(out, f), '')
  const disk = () => JSON.parse(readFileSync(file, 'utf8'))
  const a = { file: 'a.png', prompt: 'gato "}', at: 1, params: { x: 1 }, graph: { 1: { class_type: 'X', inputs: { text: 'a}","graph":' } } } }
  const b = { file: 'b.png', prompt: 'b', at: 2 }
  writeFileSync(file, JSON.stringify([a]))
  const read = () => readEntries(file, out)
  // Um item novo, e um de antes que só mudou o favorito: o pedido ao motor dele continua inteiro.
  saveEntries(file, out, [b, { ...read()[0], fav: true }])
  assert.deepEqual(disk(), [b, { ...a, fav: true }])
  assert.deepEqual(graphOf(read()[1]), a.graph)
  assert.equal('graph' in read()[1], false)
  assert.deepEqual(JSON.parse(readFileSync(`${file}.bak`, 'utf8')), [a], 'a cópia é a de antes da primeira gravação')
  // Mudar o que foi lido, ou o que foi dado para gravar, não muda o Histórico.
  read()[0].prompt = 'outro'
  b.prompt = 'outro'
  assert.equal(read()[0].prompt, 'b')
  // O arquivo trocado por fora (restaurar um backup) vale na hora.
  writeFileSync(file, JSON.stringify([a]))
  assert.deepEqual(read().map(e => e.file), ['a.png'])
  // Um pedido novo no mesmo item entra no lugar do antigo.
  saveEntries(file, out, [{ ...read()[0], graph: { 2: {} } }])
  assert.deepEqual(disk()[0].graph, { 2: {} })
  // A cópia de segurança que não dá para gravar não impede o resultado novo de ser guardado.
  const other = path.join(dir, 'o.json')
  writeFileSync(other, JSON.stringify([a]))
  mkdirSync(`${other}.bak`)
  saveEntries(other, out, [{ file: 'b.png', at: 3 }, ...readEntries(other, out)])
  assert.equal(JSON.parse(readFileSync(other, 'utf8')).length, 2)
  // Gravação que falha: a memória não fica à frente do disco.
  assert.throws(() => writeEntries(path.join(dir, 'nao', 'h.json'), [a]))
  assert.deepEqual(readEntries(path.join(dir, 'nao', 'h.json'), out), [])
  rmSync(dir, { recursive: true })
})

test('arquivo da pessoa: só o que não existe é vazio; estragado fica guardado ao lado, e preso é erro', () => {
  const at = path.join(dir, 'frames-agent.json')
  assert.equal(readSaved(at), undefined)
  writeFileSync(at, '{"memory":["posts em 4:5"')
  assert.equal(readSaved(at), undefined)
  assert.equal(readFileSync(`${at}.bad`, 'utf8'), '{"memory":["posts em 4:5"')
  writeFileSync(at, '{"memory":["a"]}')
  assert.deepEqual(readSaved(at), { memory: ['a'] })
  // Uma pasta no lugar do arquivo não abre, como o arquivo preso por outro programa.
  assert.throws(() => readSaved(out), /Nothing was lost/)
})
