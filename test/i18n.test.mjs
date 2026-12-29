import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import ts from 'typescript'
import { EXTENSIONS } from '../src/engine/extensions.mjs'
import { DICTS, inEnglish, LANGS, matchLang, num, setLang, tr, trn } from '../src/i18n.mjs'

after(() => setLang('en'))

/** Todo texto que o código mostra: o primeiro argumento de tr/msg e os dois de trn, mais os da lista de extensões. */
const texts = new Set(EXTENSIONS.flatMap(e => [e.description, ...e.notes]))
const plurals = new Map()
/** Texto de tela escrito direto, sem tr: nomes próprios e exemplos de prompt (em inglês de propósito) são os únicos que podem. */
const loose = []
const FREE = /^(Frames|UI|FramesUI( \{\})?|LoRA|VRAM|Wan 2\.2 5B|Zoom|s|x|\{\}p|blurry, low quality|Describe the .* in English: .*)$/
/** @param {string} text @param {string} where */
const check = (text, where) => {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (/\p{L}/u.test(clean.replaceAll('{}', '')) && !FREE.test(clean)) loose.push(`${where}: ${clean}`)
}
for (const file of globSync('src/**/*.{mjs,ts,tsx}')) {
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const args = node.arguments.filter(ts.isStringLiteralLike).map(a => a.text)
      if (['tr', 'msg'].includes(node.expression.text) && args.length && ts.isStringLiteralLike(node.arguments[0])) texts.add(args[0])
      if (node.expression.text === 'trn') plurals.set(args[1], args[0])
    }
    if (ts.isJsxText(node)) check(node.text, file)
    // Textos de atributo que o usuário lê ou ouve, e os escolhidos por condição dentro da tela ({a ? 'x' : 'y'}).
    const shown = ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent) ? true : ts.isJsxAttribute(node) && ['title', 'alt', 'aria-label', 'placeholder', 'label'].includes(node.name.getText())
    if (shown) {
      const literal = n => {
        if (ts.isConditionalExpression(n)) return [n.whenTrue, n.whenFalse].forEach(literal)
        if (ts.isStringLiteralLike(n)) check(n.text, file)
        else if (ts.isTemplateExpression(n)) check(n.head.text + n.templateSpans.map(x => '{}' + x.literal.text).join(''), file)
        else if (ts.isParenthesizedExpression(n) || ts.isJsxExpression(n) || ts.isJsxAttribute(n)) ts.forEachChild(n, c => c !== n.name && literal(c))
        else if (ts.isBinaryExpression(n)) literal(n.right)
      }
      literal(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
}
const slots = text => [...new Set(text.match(/\{\d\}/g) ?? [])].sort().join()

test('os textos do app foram encontrados no código', () => {
  assert.ok(texts.size > 400 && plurals.size > 8, `${texts.size} textos, ${plurals.size} plurais`)
})

test('nenhum texto de tela fica fora da tradução', () => assert.deepEqual(loose, []))

for (const [lang, dict] of Object.entries(DICTS)) {
  test(`${lang}: todo texto traduzido, sem sobra, com os mesmos espaços {0}`, () => {
    const keys = [...texts, ...plurals.keys()]
    assert.deepEqual(keys.filter(k => !dict[k]), [], 'sem tradução')
    assert.deepEqual(Object.keys(dict).filter(k => !keys.includes(k)), [], 'sobrando: o código não usa mais')
    for (const k of texts) {
      assert.equal(typeof dict[k], 'string', k)
      assert.equal(slots(dict[k]), slots(k), `${k} -> ${dict[k]}`)
    }
    const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories
    for (const k of plurals.keys()) {
      // "many" do espanhol, francês e português só vale para milhões: cai em "other".
      const need = forms.filter(f => f !== 'many' || lang === 'ru')
      assert.deepEqual(need.filter(f => !dict[k][f]), [], `formas de plural de "${k}"`)
      assert.deepEqual(Object.keys(dict[k]).filter(f => !forms.includes(f)), [], `forma que não existe em "${k}"`)
      // O singular pode dispensar o número ("começa quando a da frente terminar").
      for (const f of need) if (f !== 'one') assert.equal(slots(dict[k][f]), slots(k), `${k} (${f})`)
    }
  })
}

test('idioma do Windows vira um do app, com inglês na falta', () => {
  assert.equal(matchLang(['pt-PT', 'en-US']), 'pt-BR')
  assert.equal(matchLang(['zh-TW']), 'zh-CN')
  assert.equal(matchLang(['nl-NL', 'de-AT']), 'de')
  assert.equal(matchLang(['nl-NL']), 'en')
  assert.ok(Object.keys(LANGS).every(l => l === 'en' || DICTS[l]))
})

test('traduz, conta e escreve números do jeito de cada idioma', () => {
  setLang('pt-BR')
  assert.equal(tr('Cancel'), 'Cancelar')
  assert.equal(trn(1, '{0} result', '{0} results'), '1 resultado')
  assert.equal(trn(0, '{0} result', '{0} results'), '0 resultados')
  assert.equal(num(1.5, 1), '1,5')
  // O log guarda o erro em inglês, com os mesmos valores; texto que não veio de tr fica como está.
  assert.equal(inEnglish(tr('Error in node {0}: {1}', 'KSampler', 'x')), 'Error in node KSampler: x')
  assert.equal(inEnglish('outro texto'), 'outro texto')
  setLang('en')
  assert.equal(trn(1, '{0} result', '{0} results'), '1 result')
  assert.equal(num(1.5, 1), '1.5')
  assert.equal(tr('a text nobody translated {0}', 7), 'a text nobody translated 7')
})

test('a aba Studio tem um nome só em cada idioma que a traduz', () => {
  for (const [lang, own] of [['es', 'Estudio'], ['ja', 'スタジオ'], ['pt-BR', 'Estúdio'], ['ru', 'Студия'], ['zh-CN', '影棚']]) {
    const texts = JSON.parse(readFileSync(new URL(`../src/locales/${lang}.json`, import.meta.url), 'utf8'))
    assert.equal(texts.Studio, own)
    assert.deepEqual(Object.values(texts).flat().filter(v => typeof v === 'string' && /\bStudio\b/.test(v)), [], lang)
  }
})
