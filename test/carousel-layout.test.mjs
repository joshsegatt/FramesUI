import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, ink, layout, luminance, margin, markLines, parseMarks, richLayout, wrap } from '../src/renderer/carousel/layout.ts'

// Cada letra mede 0,55 do tamanho (perto da Geist): basta para provar a quebra e o encaixe.
const measure = (text, size) => text.length * size * 0.55

test('texto do carrossel: quebra por palavra e corta com hífen a palavra que não cabe', () => {
  assert.deepEqual(wrap('três hábitos para manhãs melhores', 300, 40, 800, measure), ['três hábitos', 'para manhãs', 'melhores'])
  const long = wrap('Donaudampfschifffahrtsgesellschaft', 200, 40, 800, measure)
  assert.ok(long.length > 1 && long.slice(0, -1).every(l => l.endsWith('-')), 'palavra alemã comprida quebra com hífen')
  assert.ok(long.every(l => measure(l, 40) <= 200 || l.length <= 3))
})

test('texto do carrossel: o maior tamanho que cabe; não coube, avisa em vez de vazar', () => {
  const ok = fit('Salve para amanhã', 900, 110, 50, 3, 800, measure)
  assert.equal(ok.tooLong, false)
  assert.ok(ok.lines.length <= 3)
  const big = fit('uma frase muito comprida '.repeat(12), 900, 110, 50, 3, 800, measure)
  assert.equal(big.tooLong, true)
})

test('texto do carrossel: dentro da margem segura; a capa dentro do recorte 3:4 do perfil', () => {
  const W = 1080
  const H = 1350
  const cover = layout({ role: 'cover', headline: '3 hábitos para manhãs melhores', place: 'top', width: W, height: H, measure })
  const crop = (H - (W * 4) / 3) / 2
  assert.ok(cover.box.y >= margin(W, H) + crop - 1, 'o título da capa não fica na faixa que o perfil corta')
  const point = layout({ role: 'point', headline: '1. Beba água', body: 'O corpo acorda com sede: um copo antes do café ajuda.', place: 'bottom', width: W, height: H, measure })
  assert.ok(point.box.y + point.box.h <= H - margin(W, H))
  assert.ok(point.body && point.body.size < point.head.size)
})

test('texto do carrossel: claro no fundo escuro, escuro no claro, e degradê quando nenhum dos dois lê bem', () => {
  assert.deepEqual(ink(luminance(10, 10, 20)), { color: '#ffffff', scrim: false })
  assert.deepEqual(ink(luminance(245, 240, 230)), { color: '#111111', scrim: false })
  assert.equal(ink(luminance(128, 128, 128)).scrim, true, 'cinza do meio: nenhum dos dois chega a 7:1')
  // Folhagem: média do meio, muito detalhe. Texto branco com degradê, nunca escuro por cima do detalhe.
  assert.deepEqual(ink(luminance(150, 170, 120), 0.2), { color: '#ffffff', scrim: true })
  assert.deepEqual(ink(luminance(245, 240, 230), 0.2), { color: '#ffffff', scrim: true }, 'claro mas agitado: também branco com degradê')
  assert.deepEqual(ink(luminance(10, 10, 20), 0.2), { color: '#ffffff', scrim: true })
})

test('capa quadrada: o título fica dentro do recorte 3:4 que o perfil mostra (corta dos lados)', () => {
  const square = layout({ role: 'cover', headline: 'Regue com sabedoria no verão', place: 'bottom', width: 1080, height: 1080, measure })
  const crop = (1080 - (1080 * 3) / 4) / 2
  assert.ok(square.box.x >= crop, 'começa depois do corte da esquerda')
  assert.ok(square.box.x + square.box.w <= 1080 - crop, 'termina antes do corte da direita')
  const point = layout({ role: 'point', headline: 'Regue cedo', place: 'top', width: 1080, height: 1080, measure })
  assert.ok(point.box.w > square.box.w, 'só a capa estreita')
})

test('layouts de texto: lista, passo a passo, número e comparação ficam dentro do slide e do painel', () => {
  const W = 1080
  const H = 1350
  const inside = (r, full) => {
    for (const op of r.ops) {
      if (op.kind !== 'text') continue
      const w = measure(op.text, op.size)
      const left = op.align === 'center' ? op.x - w / 2 : op.x
      assert.ok(left >= margin(W, H) - 1 && left + w <= W - margin(W, H) + 1, `"${op.text}" dentro da margem`)
      assert.ok(op.y >= r.panel.y - 1 && op.y + op.size <= r.panel.y + r.panel.h + 1, `"${op.text}" dentro do painel`)
    }
    if (!full) assert.ok(r.panel.y >= margin(W, H) && r.panel.y + r.panel.h <= H - margin(W, H))
  }
  const list = richLayout({ role: 'list', headline: 'O que levar na trilha', items: ['Água', 'Protetor solar', 'Um casaco leve para o fim da tarde'], place: 'bottom', width: W, height: H, full: false, measure })
  inside(list, false)
  assert.equal(list.tooLong, false)
  assert.equal(list.ops.filter(o => o.kind === 'dot').length, 3, 'um marcador por item')
  const steps = richLayout({ role: 'steps', headline: 'Como regar', items: ['Cedo', 'Na raiz', 'Devagar'], place: 'top', width: W, height: H, full: true, measure })
  inside(steps, true)
  assert.deepEqual(steps.ops.filter(o => o.kind === 'badge').map(o => o.n), ['1', '2', '3'])
  const num = richLayout({ role: 'number', headline: 'menos água perdida de manhã', stat: '30%', place: 'middle', width: W, height: H, full: true, measure })
  inside(num, true)
  const stat = num.ops.find(o => o.kind === 'text' && o.text === '30%')
  assert.ok(stat && stat.color === 'accent' && stat.size > 200, 'a figura grande, na cor de destaque')
  const cmp = richLayout({ role: 'compare', headline: 'Manhã ou noite?', columns: [{ label: 'Manhã', items: ['Evapora menos', 'Folhas secam'] }, { label: 'Noite', items: ['Fungos'] }], place: 'bottom', width: W, height: H, full: false, measure })
  inside(cmp, false)
  const labels = cmp.ops.filter(o => o.kind === 'text' && o.color === 'accent')
  assert.ok(labels[1].x > W / 2, 'o segundo lado fica na metade da direita')
})

test('layouts de texto: lista comprida diminui até caber; o logo reserva o canto', () => {
  const long = Array.from({ length: 5 }, (_, i) => `Item número ${i + 1} com um texto bem mais comprido que o normal para ver o encaixe`)
  const r = richLayout({ role: 'list', headline: 'Uma lista comprida', items: long, place: 'bottom', width: 1080, height: 1080, full: true, measure })
  assert.equal(r.tooLong, false)
  const first = richLayout({ role: 'list', headline: 'Curta', items: ['a', 'b'], place: 'bottom', width: 1080, height: 1350, full: true, measure })
  const head = first.ops.find(o => o.kind === 'text')
  assert.ok(head.size > r.ops.find(o => o.kind === 'text').size, 'a curta fica maior')
  const kept = richLayout({ role: 'list', headline: 'Curta', items: ['a', 'b'], place: 'bottom', width: 1080, height: 1350, full: false, measure, reserve: { top: 0, bottom: 120 } })
  assert.ok(kept.panel.y + kept.panel.h <= 1350 - margin(1080, 1350) - 120, 'o painel não passa por cima do logo')
})

test('destaque no título: *palavras* saem marcadas, linha a linha, e asterisco sem par some', () => {
  const { plain, em } = parseMarks('4 tipos de *carrossel viral* em 2026')
  assert.equal(plain, '4 tipos de carrossel viral em 2026')
  assert.equal(em.length, plain.length)
  const lines = wrap(plain, 300, 40, 800, measure)
  const runs = markLines(lines, plain, em)
  assert.deepEqual(runs.flat().filter(r => r.em).map(r => r.text.trim()).join(' '), 'carrossel viral')
  assert.deepEqual(runs.map(r => r.map(x => x.text).join('')), lines, 'o texto de cada linha não muda')
  assert.equal(parseMarks('sem *fim').plain, 'sem fim')
  assert.ok(parseMarks('sem *fim').em.every(e => !e))
  const long = parseMarks('*Donaudampfschifffahrtsgesellschaft* fährt')
  const cut = markLines(wrap(long.plain, 200, 40, 800, measure), long.plain, long.em)
  assert.ok(cut.slice(0, -1).every(line => line[0].em), 'a palavra cortada com hífen continua em destaque')
  assert.equal(cut.at(-1).at(-1).em, false, 'a palavra depois dela não')
})

test('layouts de texto: item que passa do limite de linhas diminui e nunca some', () => {
  const r = richLayout({ role: 'compare', headline: 'Antes de comprar', columns: [{ label: 'Pense', items: ['Choose sustainable materials and compare their durability carefully before purchasing anything'] }, { label: 'Evite', items: ['Pressa'] }], place: 'bottom', width: 1080, height: 1350, full: false, measure })
  const shown = r.ops.filter(o => o.kind === 'text').map(o => o.text).join(' ')
  assert.match(shown, /purchasing anything/, 'nenhum texto some: no menor tamanho, vai sem limite de linhas')
  assert.ok(r.panel.y + r.panel.h <= 1350, 'e ainda cabe no slide')
})

test('japonês e chinês: a linha quebra entre ideogramas, sem hífen, e sinal de fim não abre linha', () => {
  // Cada caractere CJK mede 40 (largura cheia), como na fonte de reserva do sistema.
  const wide = (text, size) => [...text].reduce((sum, ch) => sum + (/[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? size : size * 0.5), 0)
  const ja = wrap('ゆっくりした朝のすすめ。', 200, 40, 800, wide)
  assert.ok(ja.length > 1, 'quebrou')
  assert.ok(ja.every(l => !l.endsWith('-')), 'sem hífen')
  assert.equal(ja.join(''), 'ゆっくりした朝のすすめ。', 'nenhum caractere some nem ganha espaço')
  assert.ok(ja.every(l => !/^[。、！？」]/.test(l)), 'sinal de fim não começa linha')
  assert.ok(ja.every(l => wide(l, 40) <= 200), 'cabe na largura')
  const zh = wrap('从主题到成品帖子，全部在你的电脑上完成', 240, 40, 800, wide)
  assert.equal(zh.join(''), '从主题到成品帖子，全部在你的电脑上完成')
  assert.ok(zh.every(l => !/^[，。]/.test(l)))
  // Misturado: a palavra latina continua inteira e o espaço dela fica.
  const mix = wrap('你的电脑现在是一个 AI 实验室', 200, 40, 800, wide)
  assert.equal(mix.join('').replace(/\s/g, ''), '你的电脑现在是一个AI实验室', 'nenhum caractere some')
  assert.ok(mix.some(l => l.includes('AI')))
  // O destaque no meio de uma frase japonesa fica só na palavra marcada.
  const { plain, em } = parseMarks('*ゆっくり*した朝のすすめ')
  const runs = markLines(wrap(plain, 160, 40, 800, wide), plain, em)
  assert.equal(runs.flat().filter(r => r.em).map(r => r.text).join(''), 'ゆっくり')
  assert.equal(runs.map(r => r.map(x => x.text).join('')).join(''), plain)
  // Russo continua quebrando entre palavras.
  assert.deepEqual(wrap('Искусство неспешных утр', 300, 40, 800, (t, s) => t.length * s * 0.5), ['Искусство', 'неспешных утр'])
})
