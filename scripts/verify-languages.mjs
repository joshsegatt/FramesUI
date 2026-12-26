// Prova dos idiomas no app real: troca cada um em Ajustes e confere textos, números, o que estava digitado e se algo ficou
// cortado; prints em .verify/idioma-*.png. No fim devolve o idioma que estava escolhido.
// Uso: npm run verify:lang
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { LANGS, setLang, tr } from '../src/i18n.mjs'
import { launch, openGenerated, sleep } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const settingsFile = path.join(enginePaths(framesHome()).data, 'frames-settings.json')
const settings = () => JSON.parse(readFileSync(settingsFile, 'utf8'))
const before = settings().lang ?? 'auto'
const PROMPT = 'a lighthouse on a cliff at sunset'
// Texto cortado: botão, aba, rótulo ou título mais largo que a própria caixa (fora os que cortam de propósito, com reticências).
// No Histórico (tiles) a imagem cresce com o mouse em cima, e o texto do cartão tem o próprio corte com reticências.
// O card de estúdio fechado (poster) guarda a descrição para quando abre (os nomes dele são da verify:home); na lateral o ícone fica em
// cima do nome, que ocupa até duas linhas. A vitrine do Carrossel (cr-reel-card) tem os slides em fila fora da vista, sem texto; botão com o ícone em cima do texto (coluna)
// tem a altura dos dois, e só passa dela quando o texto quebra.
const CUT = `[...document.querySelectorAll('button, .nav-label, .tabs button, h1, h2, .field > span, legend, .foot span, label.btn')]
  .filter(e => e.offsetParent && !e.classList.contains('sr-only') && !e.classList.contains('cr-reel-card') && !e.classList.contains('poster') && !e.closest('.tiles') && !e.closest('[popover]:not(:popover-open)') && getComputedStyle(e).textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
  .map(e => (e.className || e.tagName) + ': ' + e.innerText.trim().slice(0, 40))
  .concat([...document.querySelectorAll('.tabs button, .btn, .nav-item, .chips button, .link')].filter(e => {
    if (!e.offsetParent || e.closest('[popover]:not(:popover-open)')) return false
    // Botão que quebrou em duas linhas, ou ícone espremido até sumir.
    const range = document.createRange()
    range.selectNodeContents(e)
    const text = [...range.getClientRects()].filter(r => r.width > 1)
    return Math.max(...text.map(r => r.bottom)) - Math.min(...text.map(r => r.top)) > (e.matches('.side .nav-item') ? 58 : getComputedStyle(e).flexDirection === 'column' ? 50 : 34) || [...e.querySelectorAll('svg')].some(s => s.getBoundingClientRect().width < 8)
  }).map(e => 'apertado: ' + e.innerText.trim().slice(0, 40)))`
let app
try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // O editor de nós abre no fluxo padrão: outra prova pode ter deixado abas dela no mesmo perfil.
  await js(`for (const k of Object.keys(localStorage)) if (k.startsWith('frames.flow')) localStorage.removeItem(k)`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor('app de volta', '!!document.querySelector(".foot .ready")', 60)
  // Pelo ícone, não pela posição: item novo na lateral não muda o que a prova abre.
  const nav = async (/** @type {string} */ icon) => {
    await js(`(() => { const b = document.querySelector('.nav-item:has([data-icon=${icon}])'); if (!b) throw new Error('Item da lateral sumiu: ${icon}'); b.click() })()`)
    await sleep(700)
  }
  const pick = async value => {
    await js(`(() => {
      const s = document.querySelector('.field.lang select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(value)})
      s.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }
  await js(`(() => {
    const t = document.querySelector('.composer textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(PROMPT)})
    t.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)

  // O app abre na vitrine: confere o texto dela em cada idioma e depois segue com um resultado na tela.
  await waitFor('recentes', '!!document.querySelector(".recent .grid button")', 20)
  const cut = {}
  for (const lang of Object.keys(LANGS)) {
    setLang(lang)
    await nav('settings')
    await waitFor('tela de Ajustes', '!!document.querySelector(".field.lang select")', 10)
    // A lista aberta é a do app (base-select): fundo escuro do popover e texto claro. Lista nativa abria branca e ilegível.
    const list = await js(`(() => { const s = document.querySelector('.field.lang select'); const p = getComputedStyle(s, '::picker(select)'); return { appearance: getComputedStyle(s).appearance, bg: p.backgroundImage + ' ' + p.backgroundColor, text: getComputedStyle(s.options[0]).color } })()`)
    const dark = [...list.bg.matchAll(/rgba?\((\d+), (\d+), (\d+)/g)].filter(m => m.slice(1, 4).every(n => Number(n) <= 80)).length > 0
    const light = (list.text.match(/\d+/g) ?? []).slice(0, 3).every((/** @type {string} */ n) => Number(n) >= 150)
    if (list.appearance !== 'base-select' || !dark || !light) throw new Error(`Lista de Idioma sem o estilo do app: ${JSON.stringify(list)}`)
    await pick(lang)
    await waitFor(`Ajustes em ${lang}`, `document.querySelector('.settings h1').textContent === ${JSON.stringify(tr('Settings'))} && document.documentElement.lang === '${lang}'`, 20)
    if (settings().lang !== lang) throw new Error(`O idioma ${lang} não ficou guardado.`)
    await sleep(500)
    await shot(`idioma-${lang}-ajustes`)
    cut[lang] = [...(await js(CUT))]

    await js('document.querySelectorAll(".top .tabs button")[0].click()')
    await sleep(900)
    const home = await js(`({ texto: document.querySelector('.composer textarea').value, gerar: document.querySelector('.composer .btn.primary').innerText.trim(), abas: [...document.querySelectorAll('.top .tabs button')].map(b => b.innerText.trim()) })`)
    if (home.texto !== PROMPT) throw new Error(`Trocar para ${lang} apagou o que estava digitado.`)
    if (home.gerar !== tr('Generate image') || home.abas[0] !== tr('Image')) throw new Error(`Início fora de ${lang}: ${JSON.stringify(home)}`)
    await shot(`idioma-${lang}-inicio`)
    // Uma imagem gerada (resultado de ferramenta, como o recorte, não tem Editar): outra prova pode ter deixado um por último.
    if (await js('!!document.querySelector(".opening")')) await openGenerated(app)
    cut[lang].push(...(await js(CUT)))
    // O editor de imagem tem a barra mais cheia: entra e sai, aqui e na janela mínima.
    await waitFor(`Editar em ${lang}`, `[...document.querySelectorAll('.result .btn')].some(b => b.innerText.trim() === ${JSON.stringify(tr('Edit'))})`, 60)
    await js(`[...document.querySelectorAll('.result .btn')].find(b => b.innerText.trim() === ${JSON.stringify(tr('Edit'))}).click()`)
    await waitFor(`editor de imagem em ${lang}`, `!!document.querySelector('.editing canvas')`, 10)
    for (const small of [false, true]) {
      if (small) await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
      await sleep(400)
      cut[lang].push(...(await js(CUT)).map(t => `editar${small ? ', janela mínima' : ''}, ${t}`))
      await shot(`idioma-${lang}-editar${small ? '-minima' : ''}`)
    }
    await cdp('Emulation.clearDeviceMetricsOverride')
    await js(`[...document.querySelectorAll('.editing .btn')].at(-1).click()`)
    await sleep(300)
    // Janela mínima: onde um idioma mais comprido aperta primeiro.
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
    await sleep(500)
    cut[lang].push(...(await js(CUT)).map(t => 'janela mínima, ' + t))
    // O painel Avançado com uma LoRA na lista (a escolhida segue de um idioma para o outro).
    const level = (/** @type {number} */ n) => js(`document.querySelectorAll('.panel .tabs.slide.wide button')[${n}].click()`)
    await level(1)
    await waitFor(`LoRAs em ${lang}`, `!!document.querySelector('[data-loras] select, [data-loras] .lora')`, 20)
    if (!(await js(`!!document.querySelector('.lora')`))) {
      await js(`(() => { const s = document.querySelector('[data-loras] select'); const o = [...s.querySelectorAll('optgroup')].at(-1).children[0]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    }
    await sleep(400)
    await js(`document.querySelector('[data-loras]').scrollIntoView({ block: 'center' })`)
    await sleep(200)
    cut[lang].push(...(await js(CUT)).map(t => 'LoRAs, janela mínima, ' + t))
    await shot(`idioma-${lang}-loras`)
    const wide = await js(`(() => { const f = document.querySelector('[data-loras]').getBoundingClientRect(); return [...document.querySelectorAll('[data-loras] > *')].filter(e => e.getBoundingClientRect().right > f.right + 0.5).length })()`)
    if (wide) throw new Error(`O painel de LoRAs passa da largura dos outros campos em ${lang}.`)
    await level(0)
    await cdp('Emulation.clearDeviceMetricsOverride')

    await nav('templates')
    await waitFor(`fluxos prontos em ${lang}`, `document.querySelectorAll('.tpl').length > 50 && document.querySelector('.templates h1').textContent === ${JSON.stringify(tr('Templates'))}`, 60)
    const sample = await js(`[...document.querySelectorAll('.tpl')][0].innerText.replace(/\\n+/g, ' | ').slice(0, 140)`)
    const goals = await js(`[...document.querySelectorAll('.chips .chip-count')].map(c => Number(c.innerText))`)
    if (goals.some(n => !n)) throw new Error(`Objetivo vazio na galeria em ${lang}: ${goals}`)
    // Mouse parado em cima de um card deixa a imagem dele maior que a caixa: não é texto cortado.
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
    await sleep(700)
    await shot(`idioma-${lang}-fluxos`)
    cut[lang].push(...(await js(CUT)))

    await js('document.querySelectorAll(".top .tabs button")[2].click()')
    await waitFor(`editor em ${lang}`, `document.querySelectorAll('.fnode').length > 3`, 30)
    await sleep(900)
    const nodes = await js(`[...document.querySelectorAll('.fnode header span')].map(s => s.innerText)`)
    if (!nodes.includes(tr('Sampler'))) throw new Error(`Nós fora de ${lang}: ${nodes}`)
    await shot(`idioma-${lang}-editor`)
    cut[lang].push(...(await js(CUT)))

    for (const [icon, ready, name] of [['models', '.model-row', 'modelos'], ['agent', '.agent-empty .agent-suggestions button', 'agente'], ['carousel', '.carousel-start .carousel-brand, .carousel-empty', 'carrossel'], ['extensions', '.ext-list li', 'extensoes']]) {
      await nav(icon)
      // A conversa do Agente volta ao abrir o app: Nova conversa mostra o começo (os pedidos prontos), que é o que a prova olha.
      if (icon === 'agent') await js(`document.querySelector('.agent-new')?.click()`)
      // O Carrossel no começo, com o kit da marca aberto (cores, tipografia, logo e o panorama: os rótulos mais longos).
      if (icon === 'carousel') await js(`document.querySelector('.carousel > header .btn')?.click()`)
      await waitFor(`página ${name} carregada`, `!!document.querySelector('${ready}')`, 30)
      if (icon === 'carousel') {
        // Sem o Klein a página mostra o download: não há kit para abrir.
        await js(`(() => { const d = document.querySelector('.carousel-start .carousel-brand'); if (d) d.open = true })()`)
        await sleep(300)
      }
      await shot(`idioma-${lang}-${name}`)
      cut[lang].push(...(await js(CUT)))
    }
    // Sobra em português numa tela de outro idioma (textos que o usuário escreveu e nomes próprios ficam de fora).
    if (lang !== 'pt-BR') {
      const left = await js(`document.querySelector('.ext-list').closest('section').innerText.match(/\\b(você|não|nós|versão|computador com|Ligada|Instalar)\\b/g)`)
      if (left && lang !== 'es') throw new Error(`Português na tela em ${lang}: ${left}`)
    }
    console.log(`${lang}:`, JSON.stringify(home.abas), '|', sample)
    if (cut[lang].length) console.log('  cortado:', [...new Set(cut[lang])].join(' ; '))
  }
  if (Object.values(cut).some(c => c.length)) throw new Error('Há texto cortado (lista acima).')

  await nav('settings')
  await pick(before)
  await sleep(800)
  if (settings().lang !== before) throw new Error('O idioma de antes não voltou.')
  console.log('idioma de volta:', before)
  console.log('verify:lang: ok')
} catch (err) {
  console.error('verify:lang: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app?.close()
  // Falhou no meio: o app do usuário não pode ficar no idioma da prova.
  if (settings().lang !== before) writeFileSync(settingsFile, JSON.stringify({ ...settings(), lang: before }))
}
