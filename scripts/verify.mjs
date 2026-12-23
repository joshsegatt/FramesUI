// Prova de tela: abre o app de verdade, gera imagens e salva prints em .verify/.
// Uso: npm run verify   (dirige o Electron pelo protocolo de depuração do Chrome, sem dependência extra)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { expandPlan } from '../src/engine/expand.mjs'
import { CARD_FILES, LIGHTER } from '../src/engine/image.mjs'
import { launch, sleep } from './cdp.mjs'

const PROMPTS = ['portrait of a red fox in the snow, soft morning light, wildlife photo', 'a small wooden cabin by a mountain lake at dawn, mist, landscape photo']

mkdirSync('.verify', { recursive: true })
// Arquivo de modelo de mentira, só para provar o Remover da página Modelos (o verify apaga pela tela).
const dummy = path.join(enginePaths(framesHome()).data, 'models', 'vae', 'frames_teste_verify.safetensors')
mkdirSync(path.dirname(dummy), { recursive: true })
writeFileSync(dummy, Buffer.alloc(1024))
let app

try {
  app = await launch()
  const { cdp, js, shot, waitFor } = app

  const generate = async prompt => {
    const before = await js('document.querySelector(".result img")?.src ?? ""')
    await js(`(() => {
      const t = document.querySelector('.composer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(prompt)})
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(200)
    await js('document.querySelector(".btn.primary").click()')
    return before
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // O app abre na última aba usada, e abrir um vídeo do histórico leva à aba Vídeo (na RX 9070, o mais recente é um vídeo):
  // a prova vai para a aba Imagem no começo e de novo antes de gerar.
  const toImageTab = async () => {
    await js(`(() => { const b = [...document.querySelectorAll('.top .tabs button')].find(b => b.innerText.trim() === 'Imagem'); if (!b) throw new Error('Aba Imagem sumiu'); b.click() })()`)
    await waitFor('aba Imagem', `[...document.querySelectorAll('.top .tabs button')].find(b => b.innerText.trim() === 'Imagem')?.getAttribute('aria-selected') === 'true'`, 5)
  }
  await toImageTab()
  console.log('rodapé:', await js('document.querySelector(".foot").innerText.replace(/\\n/g, " | ")'))
  await sleep(1200) // arte do início assentada
  // O app abre na vitrine: cena em vídeo tocando, com ou sem histórico.
  const firstScreen = await js('({ cena: !!document.querySelector(".hero .film"), resultado: !!document.querySelector(".result"), recentes: !!document.querySelector(".recent"), nome: document.title + " " + document.querySelector(".brand-name").innerText })')
  console.log('primeira tela:', JSON.stringify(firstScreen))
  if (!firstScreen.cena || firstScreen.resultado || firstScreen.nome !== 'FramesUI FramesUI') throw new Error('O app deveria abrir na vitrine, com o nome FramesUI.')
  await shot('01-inicio')
  // Visual de estúdio: ícones próprios na lateral e nas abas, seis estilos com imagem larga e o nome embaixo, que sobem ao passar o mouse.
  const look = await js(`(() => {
    const navIcons = [...document.querySelectorAll('.nav-item svg, .app > .top svg')]
    const cards = [...document.querySelectorAll('.cards .card')].map(c => c.getBoundingClientRect())
    const shots = [...document.querySelectorAll('.cards .card img')].map(i => i.getBoundingClientRect())
    return { icones: navIcons.length, proprios: new Set(navIcons.filter(s => s.matches('.nav-icon')).map(s => s.dataset.icon)).size, cards: cards.length, largas: shots.filter(r => r.width > r.height).length, nomes: [...document.querySelectorAll('.cards .card b')].filter(b => b.innerText.trim()).length, transicao: (() => { document.documentElement.dataset.vt = 'page'; const n = getComputedStyle(document.querySelector('.work')).viewTransitionName; delete document.documentElement.dataset.vt; return n })() }
  })()`)
  await js(`document.querySelector('.starts').scrollIntoView({ block: 'center' })`)
  await sleep(500)
  const cardBox = await js(`(() => { const r = document.querySelectorAll('.cards .card')[1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cardBox[0], y: cardBox[1] })
  await sleep(900)
  look.sobeNoHover = await js(`getComputedStyle(document.querySelectorAll('.cards .card img')[1]).transform !== 'none'`)
  await shot('46-vitrine-de-estilos')
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 })
  await js(`document.querySelector('.work').scrollTo(0, 0)`)
  console.log('visual:', JSON.stringify(look))
  // 16 ícones próprios: 12 na lateral (Som e Modelos pagos entraram em 2026-12-23) e 4 nas abas.
  if (look.proprios !== 16 || look.cards !== 6 || look.largas !== 6 || look.nomes !== 6 || !look.sobeNoHover || look.transicao !== 'work') throw new Error('Visual de estúdio incompleto (ícones, estilos ou transição).')
  // Vitrine de abertura: as cenas andam sozinhas, pausam, trocam pelo traço e "Recriar" leva a descrição para o campo.
  const scene = () => js('({ cena: document.querySelector(".credit b").innerText, tocando: [...document.querySelectorAll(".film")].some(v => !v.paused), largura: document.querySelector(".film").videoWidth })')
  await js('document.querySelectorAll(".scenes button")[0].click()')
  await sleep(800)
  const firstScene = await scene()
  await waitFor('a próxima cena', `document.querySelector('.credit b').innerText !== ${JSON.stringify(firstScene.cena)}`, 12)
  // Voltar para a cena que acabou de passar também toca (o vídeo dela estava parado no fim).
  await js('document.querySelectorAll(".scenes button")[0].click()')
  await sleep(1500)
  const again = await scene()
  if (again.cena !== firstScene.cena || !again.tocando) throw new Error('Voltar para a cena anterior deveria tocar de novo.')
  await js('document.querySelectorAll(".scenes button")[1].click()')
  await sleep(1800)
  await shot('47-vitrine-de-abertura')
  await js('document.querySelector(".credit-play").click()')
  await sleep(300)
  const pausedScene = await scene()
  await js('document.querySelector(".credit .btn").click()')
  await sleep(200)
  const recreated = await js('document.querySelector(".composer textarea").value')
  const free = await js(`(() => { const box = s => document.querySelector(s).getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(document.querySelector('.hero p')); return Math.round(box('.credit').left - Math.max(range.getBoundingClientRect().right, box('.hero h2').left)) })()`)
  console.log('vitrine:', JSON.stringify({ firstScene, pausedScene, folga: free }), '| recriar:', recreated.slice(0, 60))
  if (!firstScene.tocando || firstScene.largura !== 1280 || pausedScene.tocando || !/silk/.test(recreated)) throw new Error('A vitrine deveria tocar, pausar e levar a descrição para o campo.')
  if (free < 8) throw new Error('O texto da abertura encosta no crédito da cena.')
  await js(`(() => { const t = document.querySelector('.composer textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  // Escolher um resultado tira a vitrine de cena.
  if (firstScreen.recentes) {
    await js('document.querySelector(".recent .grid button").click()')
    await waitFor('resultado no lugar da vitrine', '!!document.querySelector(".result") && !document.querySelector(".film")', 10)
  }
  // Teclado: o primeiro Tab cai em "Pular para o campo de texto", e Enter leva ao campo.
  // Começa do topo da página, como ao abrir o app (o navegador lembra onde a navegação parou: foca o começo do app).
  await js(`(() => { const a = document.querySelector('.app'); a.tabIndex = -1; a.focus(); a.removeAttribute('tabindex') })()`)
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await sleep(200)
  const firstTab = await js('document.activeElement?.innerText ?? ""')
  await shot('44-pular-para-o-texto')
  await js('document.activeElement.click()')
  await sleep(200)
  const afterSkip = await js('document.activeElement?.tagName ?? ""')
  // Leitor de tela: o primeiro título é o da tela; miniaturas com nomes diferentes.
  const a11y = await js(`({
    primeiroTitulo: document.querySelector('h1, h2, h3')?.tagName,
    miniaturas: [...document.querySelectorAll('.recent .grid button')].map(b => b.getAttribute('aria-label') ?? ''),
    palcoVivo: document.querySelector('.stage')?.getAttribute('aria-live'),
  })`)
  const unique = new Set(a11y.miniaturas).size
  console.log('teclado e leitor de tela:', JSON.stringify({ primeiroTab: firstTab, depoisDoEnter: afterSkip, primeiroTitulo: a11y.primeiroTitulo, miniaturas: `${unique}/${a11y.miniaturas.length} nomes diferentes`, exemplo: a11y.miniaturas[0], palcoVivo: a11y.palcoVivo }))
  if (firstTab !== 'Pular para o campo de texto' || afterSkip !== 'TEXTAREA') throw new Error('O primeiro Tab deveria levar ao campo de texto.')
  if (a11y.primeiroTitulo !== 'H1') throw new Error('O primeiro título da página deveria ser o da tela (h1).')
  if (a11y.palcoVivo || a11y.miniaturas.some(n => !n) || unique < a11y.miniaturas.length) throw new Error('Palco sem região viva e miniaturas com nomes diferentes, esperado.')
  await js('document.querySelector(".cards .card:nth-child(3)").click()')
  await sleep(300)
  await shot('10-estilo')
  await js('document.querySelector(".cards .card:nth-child(3)").click()')

  await toImageTab()
  await generate(PROMPTS[0])
  await waitFor('contagem de passos', '/\\d/.test(document.querySelector(".count")?.innerText ?? "")', 300)
  await waitFor('prévia ao vivo da geração', '!!document.querySelector(".running .preview")', 120)
  await sleep(2500) // deixa a prévia ganhar forma
  await shot('02-gerando')
  if (!(await js('!!document.querySelector(".stage[data-busy]")'))) throw new Error('O palco deveria ganhar a luz de "gerando".')
  const saying = await js('document.querySelector(".sr-only[role=status]")?.innerText ?? ""')
  console.log('leitor de tela durante a geração:', saying)
  // 100% também é um quarto: todos os passos prontos e a imagem ainda sendo montada. Placa rápida (RTX 5070 Ti) chega lá antes desta leitura.
  if (!/^Gerando(: (0|25|50|75|100)%)?$/.test(saying)) throw new Error(`Durante a geração o leitor deveria ouvir só "Gerando" e quartos: ${saying}`)
  await waitFor('imagem pronta', '!!document.querySelector(".result img")', 300)
  await sleep(1200) // deixa a animação de entrada terminar
  console.log('legenda:', await js('document.querySelector(".caption-meta").innerText'))
  // De onde veio: texto e modelo embaixo da imagem; o painel se diz "Configuração".
  const origin = await js('({ texto: document.querySelector(".caption-prompt")?.innerText ?? "", meta: document.querySelector(".caption-meta").innerText, painel: document.querySelector(".panel-title")?.innerText ?? "" })')
  console.log('origem do resultado:', JSON.stringify(origin))
  const done = await js('document.querySelector(".sr-only[role=status]")?.innerText ?? ""')
  const panelModel = await js('document.querySelector(".panel .model-card b")?.innerText ?? ""')
  console.log('fim para o leitor:', done, '| modelo na legenda:', origin.meta.split(' · ')[0], '| no painel:', panelModel)
  if (done !== 'Pronto: imagem gerada.') throw new Error('No fim o leitor deveria ouvir "Pronto: imagem gerada."')
  if (origin.meta.split(' · ')[0] !== panelModel) throw new Error('O modelo deveria ter o mesmo nome na legenda e no painel.')
  if (!origin.texto.includes(PROMPTS[0].slice(0, 20)) || !/^.+ · \d+×\d+/.test(origin.meta) || origin.painel !== 'Configuração') throw new Error('O resultado deveria mostrar o texto e o modelo, e o painel "Configuração".')
  await shot('03-resultado')

  const before = await generate(PROMPTS[1])
  await waitFor('segunda imagem pronta', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(before)}`, 300)
  await sleep(1200)
  await shot('05-historico')

  // Botão do resultado pelo texto (a ordem dos botões muda com o tempo); o que não está à vista fica no menu "Mais".
  const clickResult = text =>
    js(`(() => {
      const t = ${JSON.stringify(text)}
      const visible = [...document.querySelectorAll('.result figcaption > .btn')].find(b => b.innerText.includes(t))
      if (visible) return visible.click()
      document.querySelector('[popovertarget="result-more"]').click()
      const item = [...document.querySelectorAll('#result-more button')].find(b => b.innerText.includes(t))
      if (!item) throw new Error('Ação do resultado sumiu: ' + t)
      item.click()
    })()`)
  // Ações do resultado: "Usar configurações" devolve a seed (e o resto) ao painel; "Copiar" responde.
  await clickResult('Usar ajustes')
  await clickResult('Copiar')
  await js('document.querySelectorAll(".panel .tabs button")[1].click()')
  await sleep(400)
  const seedField = await js('document.querySelector(".panel input[type=text]").value')
  const copyLabel = await js('[...document.querySelectorAll(".result button")].find(b => /copia/i.test(b.textContent))?.textContent.trim()')
  console.log('seed no campo:', seedField, '| botão copiar:', copyLabel)
  if (!seedField || copyLabel !== 'Imagem copiada') throw new Error('Ações do resultado não responderam (Usar configurações ou Copiar imagem).')

  // Favoritar: o botão muda e a imagem aparece na lista da lateral (gravado em disco).
  await clickResult('Favoritar')
  await waitFor('favorito na lateral', '[...document.querySelectorAll(".result .btn")].some(b => b.innerText.includes("Favorita")) && !!document.querySelector(".side-list button")', 10)
  console.log('favoritos na lateral:', await js('document.querySelectorAll(".side-list button").length'))

  // Variação: mesmas configurações, seed nova, imagem nova.
  const beforeVar = await js('document.querySelector(".result img").src')
  await js('document.querySelectorAll(".panel .tabs button")[0].click()')
  await clickResult('Variação')
  await waitFor('variação pronta', `!!document.querySelector('.result img') && document.querySelector('.result img').src !== ${JSON.stringify(beforeVar)}`, 300)
  console.log('variação:', await js('document.querySelector(".caption-meta").innerText'))

  // Cancelar no meio: a geração para, só ela, e a tela volta a aceitar pedidos.
  await js('document.querySelector(".btn.primary").click()')
  await waitFor('geração começou', '!!document.querySelector(".running")', 30)
  await sleep(2500)
  await js('[...document.querySelectorAll(".composer .btn")].find(b => b.innerText.includes("Cancelar")).click()')
  await waitFor('cancelado', '!document.querySelector(".running")', 60)
  console.log('cancelar:', await js('document.querySelector(".error")?.innerText ?? "sem mensagem"'), '| neutro:', await js('!!document.querySelector(".error.neutral")'), '| fila:', await js('document.querySelector(".reading b").innerText'))
  if (!(await js('document.querySelector(".error.neutral")?.innerText === "Cancelado."'))) throw new Error('Cancelar deveria mostrar "Cancelado." em tom neutro, não erro.')
  await shot('38-cancelado')

  // Fila: três pedidos seguidos sem esperar; a tela continua livre, dá para cancelar o do meio e os outros saem na ordem.
  const fila = () => js('Number(document.querySelector(".reading b").innerText)')
  const FILA = ['a red apple on a wooden table, studio photo', 'a green pear on a wooden table, studio photo', 'a blue ceramic cup on a wooden table, studio photo']
  const topo = await js('window.api.history().then(h => h[0].file)')
  for (const text of FILA) await generate(text)
  await waitFor('três na fila', 'document.querySelector(".reading b").innerText === "3"', 5)
  if (await js('[...document.querySelectorAll(".panel button, .panel input, .panel select, .cards .card")].some(e => e.disabled)')) throw new Error('Com a fila andando, o painel e os estilos deveriam continuar livres.')
  await waitFor('primeiro da fila rodando', '/\\d/.test(document.querySelector(".count")?.innerText ?? "")', 120)
  await js('document.querySelector("button.reading").click()')
  await waitFor('painel da fila', 'document.querySelectorAll("#queue:popover-open li").length === 3', 5)
  console.log('fila aberta:', await js('[...document.querySelectorAll("#queue li")].map(l => l.querySelector(".queue-name").innerText.slice(0, 18) + ": " + l.querySelector(".queue-state").innerText).join(" | ")'), '| botão:', await js('document.querySelector(".composer .btn.primary").innerText.trim()'))
  // Barra dupla: o pedido rodando tem a conta de nós do motor (fundo da linha) e o botão Fila leva o total; quem espera, nada.
  await waitFor('barra dupla na fila', '!!document.querySelector("#queue li[data-on][data-share]") && !!document.querySelector("button.reading[data-share]")', 60)
  const share = await js('(() => { const l = document.querySelector("#queue li[data-on][data-share]"); return { total: Number(l.style.getPropertyValue("--total")), now: Number(l.style.getPropertyValue("--now")) } })()')
  console.log('barra dupla:', JSON.stringify(share))
  if (!(share.total > 0 && share.total <= 1 && share.now >= 0 && share.now <= 1)) throw new Error('A barra do total do pedido rodando deveria estar entre 0 e 1.')
  if (await js('[...document.querySelectorAll("#queue li:not([data-on])")].some(l => l.hasAttribute("data-share"))')) throw new Error('Pedido esperando a vez não deveria ter barra.')
  await sleep(300)
  await shot('52-fila')
  await js(`[...document.querySelectorAll('#queue li')].find(l => l.innerText.includes('green pear')).querySelector('.btn').click()`)
  await waitFor('só o do meio sai da fila', 'document.querySelectorAll("#queue li").length === 2 && ![...document.querySelectorAll("#queue li")].some(l => l.innerText.includes("green pear"))', 10)
  await js('document.querySelector("#queue").hidePopover()')
  // Abrir outro resultado com a fila andando: ele fica na tela, e a geração que termina não toma o lugar.
  // A miniatura é guardada pelo endereço: quando a fila entrega um resultado, Recentes ganha um item no topo e a posição muda.
  const miniatura = await js('(() => { const b = [...document.querySelectorAll(".recent .grid button")].filter(b => b.querySelector("img"))[3]; b.click(); return b.querySelector("img").src })()')
  await waitFor('resultado antigo aberto com a fila andando', '!!document.querySelector(".result img") && !document.querySelector(".running")', 5)
  const aberto = await js('document.querySelector(".result img").src')
  // Pela Fila dá para voltar à geração; e abrir de novo o resultado antigo.
  await js('document.querySelector("button.reading").click()')
  await js('document.querySelector("#queue .queue-item").click()')
  await waitFor('a Fila leva de volta à geração', '!!document.querySelector(".running") && !document.querySelector("#queue:popover-open")', 5)
  await js(`(() => { const b = [...document.querySelectorAll('.recent .grid button')].find(b => b.querySelector('img')?.src === ${JSON.stringify(miniatura)}); if (!b) throw new Error('Miniatura do resultado antigo sumiu de Recentes'); b.click() })()`)
  await waitFor('fila vazia', 'document.querySelector(".reading b").innerText === "0"', 300)
  await sleep(600)
  if ((await js('document.querySelector(".result img").src')) !== aberto) throw new Error('A geração da fila tomou o lugar do resultado que o usuário abriu.')
  const novos = await js(`window.api.history().then(h => h.slice(0, h.findIndex(e => e.file === ${JSON.stringify(topo)})).map(e => ({ texto: e.prompt, s: e.seconds })))`)
  console.log('fila terminou:', JSON.stringify(novos), '| na fila:', await fila())
  if (novos.length !== 2 || !novos[1].texto.includes('red apple') || !novos[0].texto.includes('blue ceramic cup')) throw new Error('A fila deveria entregar a maçã e depois a xícara, sem a pera cancelada.')
  await js('document.querySelectorAll(".recent .grid button")[0].click()')
  await sleep(400)

  // Pasta de resultados (Ajustes > Onde salvar): com o salvar automático, que vem ligado, a imagem gerada já está lá, em Imagens/<ano-mês>,
  // com data, hora e o começo do pedido no nome. As provas usam uma pasta à parte (FRAMES_TEST_LIBRARY, em cdp.mjs).
  {
    const lib = await js('window.api.library()')
    if (!lib.auto) throw new Error('Salvar automaticamente deveria vir ligado.')
    const salvo = await js('document.querySelector(".caption-saved")?.title ?? ""')
    const arquivo = /^Salvo em (.+)\. Clique/.exec(salvo)?.[1] ?? ''
    console.log('pasta de resultados:', lib.folder, '|', arquivo)
    if (!/[\\/]Imagens[\\/]\d{4}-\d{2}[\\/]\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}/.test(arquivo) || !existsSync(arquivo)) throw new Error('A imagem gerada deveria estar salva na pasta de resultados, em Imagens e na pasta do mês: ' + salvo)
  }
  // Ampliar um resultado: entra na fila, mostra a original enquanto trabalha e abre lado a lado com ela.
  await waitFor('botão Ampliar', '!!document.querySelector("[popovertarget=upscale]")', 20)
  const antes = await js('document.querySelector(".caption-meta").innerText.match(/(\\d+)×(\\d+)/).slice(1).map(Number)')
  await js('document.querySelector("[popovertarget=upscale]").click()')
  await sleep(300)
  console.log('ampliar:', await js('document.querySelector("#upscale").innerText.replace(/\\n/g, " ")'))
  await shot('53-ampliar')
  if (await js('/Baixar/.test(document.querySelector("#upscale").innerText)')) console.log('ampliar: modelo não baixado, sem a prova de ampliar')
  else {
    const pick = f => js(`[...document.querySelectorAll('#upscale button')].find(b => b.innerText.startsWith('${f}x')).click()`)
    const ready = 'document.querySelectorAll(".compare-pane img").length === 2 && [...document.querySelectorAll(".compare-pane img")].every(i => i.complete && i.naturalWidth)'
    await pick(2)
    await waitFor('tela diz que está ampliando', 'document.querySelector(".running .loading")?.innerText === "Ampliando"', 60)
    await sleep(1500)
    await shot('54-ampliando')
    await waitFor('original e ampliada lado a lado', `(${ready}) || !!document.querySelector(".error")`, 300)
    if (await js('!!document.querySelector(".error")')) throw new Error('Ampliar falhou: ' + (await js('document.querySelector(".error").innerText')))
    await sleep(1300)
    const cmp = await js('({ nat: [...document.querySelectorAll(".compare-pane img")].map(i => [i.naturalWidth, i.naturalHeight]), rol: [...document.querySelectorAll(".compare-pane")].map(p => [p.scrollLeft, p.scrollTop]), meta: document.querySelector(".caption-meta").innerText, botoes: [...document.querySelectorAll(".result figcaption > .btn")].map(b => b.innerText.trim()).join(" | ") })')
    console.log('ampliada:', JSON.stringify(cmp))
    if (cmp.nat[0][0] !== antes[0] || cmp.nat[1][0] !== antes[0] * 2 || cmp.nat[1][1] !== antes[1] * 2) throw new Error('A ampliada deveria ter o dobro da original, e a da esquerda ser a original.')
    await js('document.querySelector(".compare-pane").scrollBy(120, 60)')
    await sleep(400)
    const rol = await js('[...document.querySelectorAll(".compare-pane")].map(p => [p.scrollLeft, p.scrollTop].join())')
    if (rol[0] !== rol[1] || rol[0] === cmp.rol[0].join()) throw new Error(`Rolar a original deveria mover a ampliada junto: ${rol.join(' e ')}`)
    await shot('55-ampliada-lado-a-lado')
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Comparar").click()')
    await waitFor('ampliada inteira', '!!document.querySelector(".result > img") && !document.querySelector(".compare")', 5)
    // A miniatura usa a original: a ampliada tem dezenas de MB.
    if (!(await js('document.querySelector(".recent .grid img").src.startsWith("frames://input/")'))) throw new Error('A miniatura da ampliada deveria usar a original.')

    // Foto do PC (um recorte, com fundo transparente): abre no palco e amplia sem perder a transparência.
    await js(`(async () => {
      const c = new OffscreenCanvas(320, 240), x = c.getContext('2d')
      x.fillStyle = '#f2c14e'; x.beginPath(); x.arc(160, 120, 70, 0, 7); x.fill()
      const d = new DataTransfer(); d.items.add(new File([await c.convertToBlob({ type: 'image/png' })], 'minha foto.png', { type: 'image/png' }))
      const el = document.querySelector('.starts input[type=file]'); el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await waitFor('foto no palco', '/minha foto.png/.test(document.querySelector(".caption-prompt")?.innerText ?? "")', 10)
    await shot('56-foto-do-pc')
    await js('document.querySelector("[popovertarget=upscale]").click()')
    await pick(4)
    await waitFor('foto ampliada', `(${ready}) && /ampliada 4x · 1280×960/.test(document.querySelector(".caption-meta").innerText) || !!document.querySelector(".error")`, 300)
    if (await js('!!document.querySelector(".error")')) throw new Error('Ampliar a foto falhou: ' + (await js('document.querySelector(".error").innerText')))
    // A página não pode buscar frames:// por conta própria (CSP): o arquivo vem do disco.
    const ampliada = await js('decodeURIComponent(document.querySelectorAll(".compare-pane img")[1].src.split("/").pop())')
    const bytes = readFileSync(path.join(enginePaths(framesHome()).data, 'output', ampliada)).toString('base64')
    const alfa = await js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${bytes}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      return [c.getImageData(5, 5, 1, 1).data[3], c.getImageData(b.width / 2, b.height / 2, 1, 1).data[3]]
    })()`)
    if (alfa[0] !== 0 || alfa[1] !== 255) throw new Error(`Ampliar deveria manter a transparência: canto ${alfa[0]}, centro ${alfa[1]}`)
    console.log('foto ampliada:', await js('document.querySelector(".caption-prompt").innerText + " | " + document.querySelector(".caption-meta").innerText'))
    // O Ampliar leve (Real-ESRGAN): a aba "Rápido" do menu, na ampliada de 1280×960; a transparência continua.
    await js('document.querySelector("[popovertarget=upscale]").click()')
    await sleep(300)
    if (await js('![...document.querySelectorAll("#upscale .upscale-engine button")].some(b => b.innerText.trim() === "Rápido")')) throw new Error('O menu do Ampliar deveria ter a aba Rápido (Real-ESRGAN).')
    await js('[...document.querySelectorAll("#upscale .upscale-engine button")].find(b => b.innerText.trim() === "Rápido").click()')
    await sleep(300)
    await shot('56b-ampliar-rapido')
    if (await js('/Baixar/.test(document.querySelector("#upscale").innerText)')) console.log('ampliar rápido: modelo não baixado, sem a prova')
    else {
      await pick(2)
      await waitFor('ampliada pelo Real-ESRGAN', `(${ready}) && /Real-ESRGAN/.test(document.querySelector(".caption-meta").innerText) && /2560×1920/.test(document.querySelector(".caption-meta").innerText) || !!document.querySelector(".error")`, 120)
      if (await js('!!document.querySelector(".error")')) throw new Error('Ampliar rápido falhou: ' + (await js('document.querySelector(".error").innerText')))
      console.log('ampliar rápido:', await js('document.querySelector(".caption-meta").innerText'))
    }
  }
  // Remover fundo de uma foto do PC: abre sobre o xadrez, com o canto transparente e o assunto inteiro.
  await js(`(async () => {
    const c = new OffscreenCanvas(640, 480), x = c.getContext('2d')
    x.fillStyle = '#4a7fb5'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#d8562b'; x.beginPath(); x.arc(320, 240, 130, 0, 7); x.fill()
    const d = new DataTransfer(); d.items.add(new File([await c.convertToBlob({ type: 'image/png' })], 'bola.png', { type: 'image/png' }))
    const el = document.querySelector('.starts input[type=file]'); el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await waitFor('foto para recortar', '/bola.png/.test(document.querySelector(".caption-prompt")?.innerText ?? "")', 10)
  await js('[...document.querySelectorAll(".result .btn")].find(b => b.innerText.trim() === "Remover fundo").click()')
  await waitFor('recorte pronto ou pedido de download', '!!document.querySelector(".result img[data-cutout]")?.complete || !!document.querySelector(".result .confirm") || !!document.querySelector(".stage .error")', 120)
  if (await js('!!document.querySelector(".result .confirm")')) {
    console.log('remover fundo: modelo não baixado, sem a prova:', await js('document.querySelector(".result .confirm").innerText'))
    await js('document.querySelector(".result .confirm .btn").click()')
  } else {
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('Remover fundo falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    await sleep(1300)
    await shot('57-sem-fundo')
    const recorte = await js('decodeURIComponent(document.querySelector(".result img[data-cutout]").src.split("/").pop())')
    const png = readFileSync(path.join(enginePaths(framesHome()).data, 'output', recorte)).toString('base64')
    const alfa = await js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${png}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      return [b.width, b.height, c.getImageData(8, 8, 1, 1).data[3], c.getImageData(320, 240, 1, 1).data[3]]
    })()`)
    console.log('sem fundo:', JSON.stringify(alfa), '|', await js('document.querySelector(".caption-meta").innerText'), '| botões:', await js('[...document.querySelectorAll(".result figcaption > .btn")].map(b => b.innerText.trim()).join(" | ")'))
    if (alfa[0] !== 640 || alfa[1] !== 480 || alfa[2] > 8 || alfa[3] < 247) throw new Error(`O recorte deveria ter o canto transparente e a bola inteira: ${alfa}`)
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Comparar").click()')
    // O recorte compara na cortina: a original por cima do recorte, com a alça.
    await waitFor('original e recorte na cortina', 'document.querySelectorAll(".wipe img").length === 2 && [...document.querySelectorAll(".wipe .compare-tag")].map(t => t.innerText).join() === "Original,Sem fundo"', 10)
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Comparar").click()')
    // Fundo novo atrás do recorte: o branco das cores prontas; o assunto fica com os pixels dele.
    if (await js('![...document.querySelectorAll(".result figcaption > .btn")].some(b => b.innerText.trim() === "Fundo novo")')) throw new Error('O recorte deveria ter o botão Fundo novo.')
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Fundo novo").click()')
    await waitFor('menu do fundo novo', '!!document.querySelector("#backdrop:popover-open .backdrop-colors button")', 5)
    await sleep(300)
    await shot('57b-fundo-novo-menu')
    await js('document.querySelector("#backdrop .backdrop-colors button").click()')
    await waitFor('fundo novo pronto', '/fundo novo/.test(document.querySelector(".caption-meta")?.innerText ?? "") && !!document.querySelector(".result > img")?.complete || !!document.querySelector(".stage .error")', 120)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('Fundo novo falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    const fundo = await js('decodeURIComponent(document.querySelector(".result > img").src.split("/").pop())')
    const fpng = readFileSync(path.join(enginePaths(framesHome()).data, 'output', fundo)).toString('base64')
    const fcores = await js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${fpng}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      return [[...c.getImageData(8, 8, 1, 1).data].slice(0, 4), [...c.getImageData(320, 240, 1, 1).data].slice(0, 3)]
    })()`)
    console.log('fundo novo:', JSON.stringify(fcores))
    if (fcores[0].join() !== '255,255,255,255' || Math.abs(fcores[1][0] - 0xd8) > 6 || Math.abs(fcores[1][2] - 0x2b) > 6) throw new Error(`O fundo deveria ser branco e a bola, a mesma: ${JSON.stringify(fcores)}`)
    await sleep(800)
    await shot('57c-fundo-novo')
  }
  // Editar uma foto do PC: pinta por cima, pede em português e só aquilo muda; o resto fica com os pixels da original.
  await js(`(async () => {
    const c = new OffscreenCanvas(1000, 700), x = c.getContext('2d')
    x.fillStyle = '#cdb892'; x.fillRect(0, 0, 1000, 700); x.fillStyle = '#8a6a44'; x.fillRect(0, 470, 1000, 230)
    const g = x.createRadialGradient(470, 330, 20, 500, 380, 150); g.addColorStop(0, '#ff9a6b'); g.addColorStop(1, '#b8431c')
    x.fillStyle = g; x.beginPath(); x.arc(500, 380, 140, 0, 7); x.fill()
    const d = new DataTransfer(); d.items.add(new File([await c.convertToBlob({ type: 'image/png' })], 'esfera.png', { type: 'image/png' }))
    const el = document.querySelector('.starts input[type=file]'); el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await waitFor('foto para editar', '/esfera.png/.test(document.querySelector(".caption-prompt")?.innerText ?? "")', 10)
  await js('[...document.querySelectorAll(".result .btn")].find(b => b.innerText.trim() === "Editar").click()')
  await waitFor('editor aberto', '!!document.querySelector(".editing canvas") && document.querySelector(".composer .btn.primary").innerText.trim() === "Editar"', 10)
  if (await js('[...document.querySelectorAll(".panel .btn")].some(b => b.innerText.startsWith("Baixar"))')) console.log('editar: modelo não baixado, sem a prova de editar')
  else {
    await js(`(() => {
      const t = document.querySelector('.composer textarea')
      if (t.value) throw new Error('O editor deveria abrir com o texto vazio.')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'troque a bola por uma maçã verde')
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    const tela = await js('(() => { const r = document.querySelector(".editing canvas").getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })()')
    const ponto = (x, y) => ({ x: tela[0] + x * tela[2], y: tela[1] + y * tela[3] })
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...ponto(0.42, 0.42), button: 'left', buttons: 1, clickCount: 1 })
    for (const [x, y] of [[0.58, 0.42], [0.6, 0.54], [0.42, 0.54], [0.45, 0.66], [0.56, 0.66]]) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...ponto(x, y), button: 'left', buttons: 1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...ponto(0.56, 0.66), button: 'left', clickCount: 1 })
    await waitFor('pintura na tela', 'document.querySelector(".editing canvas").getContext("2d").getImageData(512, 350, 1, 1).data[3] > 0 && /Muda só o que você pintou/.test(document.querySelector(".composer .hint").innerText)', 5)
    await sleep(300)
    await shot('58-editar')
    await js('document.querySelector(".composer .btn.primary").click()')
    await waitFor('imagem editada', '/editada/.test(document.querySelector(".caption-meta")?.innerText ?? "") && !!document.querySelector(".result > img")?.complete || !!document.querySelector(".stage .error")', 300)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('Editar falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    await sleep(1300)
    await shot('59-editada')
    const editada = await js('decodeURIComponent(document.querySelector(".result > img").src.split("/").pop())')
    const png = readFileSync(path.join(enginePaths(framesHome()).data, 'output', editada)).toString('base64')
    const cores = await js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${png}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      const at = (x, y) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3)
      // Média do quadrado de 120 px no meio da bola: um pixel só pode cair num reflexo ou numa mancha do modelo.
      const area = c.getImageData(440, 320, 120, 120).data
      const meio = [0, 1, 2].map(k => { let s = 0; for (let i = k; i < area.length; i += 4) s += area[i]; return Math.round(s / (area.length / 4)) })
      return { tamanho: [b.width, b.height], fora: [at(60, 60), at(940, 640)], meio }
    })()`)
    console.log('editada:', JSON.stringify(cores), '|', await js('document.querySelector(".caption-english").innerText'), '|', await js('document.querySelector(".caption-meta").innerText'))
    if (cores.tamanho.join() !== '1000,700' || cores.fora.join() !== '205,184,146,138,106,68') throw new Error('Fora da mudança, os pixels deveriam ser os da original.')
    if (!(cores.meio[1] > cores.meio[0] && cores.meio[1] > cores.meio[2])) throw new Error(`No lugar da bola deveria haver uma maçã verde: ${cores.meio}`)
    if (!(await js('["Comparar", "Editar", "Variação", "O que mudou"].every(t => [...document.querySelectorAll(".result figcaption > .btn")].some(b => b.innerText.trim() === t))'))) throw new Error('A edição deveria ter Comparar, Editar, Variação e O que mudou.')
    // "O que mudou": a vista acende a área da maçã e escurece o resto; desligar volta ao resultado.
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "O que mudou").click()')
    await waitFor('vista do que mudou', '!!document.querySelector(".result > img[data-changed]")?.complete', 10)
    const vista = await js(`(async () => {
      const img = document.querySelector('.result > img[data-changed]')
      const b = await createImageBitmap(img)
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      const k = b.width / 1000
      const lum = (x, y) => { const d = c.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data; return d[0] + d[1] + d[2] }
      return { meio: lum(500, 380), fora: lum(60, 60) }
    })()`)
    console.log('o que mudou:', JSON.stringify(vista))
    if (!(vista.fora < 300)) throw new Error('Fora da edição deveria ficar escurecido: ' + JSON.stringify(vista))
    await sleep(400)
    await shot('59a-o-que-mudou')
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "O que mudou").click()')
    await waitFor('resultado de volta', '!document.querySelector(".result > img[data-changed]")', 5)

    // Cortina de antes e depois: Comparar numa edição mostra as duas sobrepostas, com a alça no meio.
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Comparar").click()')
    await waitFor('cortina de antes e depois', '!!document.querySelector(".result .wipe .wipe-before") && document.querySelector(".wipe-handle")?.getAttribute("aria-valuenow") === "50"', 5)
    await js('document.querySelector(".wipe-handle").focus()')
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
    await waitFor('alça andou com a seta', 'document.querySelector(".wipe-handle").getAttribute("aria-valuenow") === "48"', 3)
    await sleep(400)
    await shot('59b-cortina')
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Comparar").click()')

    // Seleção do assunto (BiRefNet, o modelo do Remover fundo) e uma edição a partir da editada: a faixa de versões aparece.
    await js('[...document.querySelectorAll(".result figcaption > .btn")].find(b => b.innerText.trim() === "Editar").click()')
    await waitFor('editor aberto de novo', '!!document.querySelector(".editing canvas")', 10)
    // A pintura da edição anterior volta com um clique (mesmo formato de imagem).
    if (await js('![...document.querySelectorAll(".editing .btn")].some(b => b.innerText.trim() === "Última pintura")')) throw new Error('Faltou o botão Última pintura no Editar.')
    await js('[...document.querySelectorAll(".editing .btn")].find(b => b.innerText.trim() === "Última pintura").click()')
    await waitFor('última pintura de volta', 'document.querySelector(".editing canvas").getContext("2d").getImageData(512, 350, 1, 1).data[3] > 0', 5)
    await js('[...document.querySelectorAll(".editing .btn")].find(b => b.innerText.trim() === "Limpar").click()')
    if (await js('![...document.querySelectorAll(".editing .btn")].some(b => b.innerText.trim() === "Assunto")')) throw new Error('Faltou o botão Assunto no Editar.')
    await js('[...document.querySelectorAll(".editing .btn")].find(b => b.innerText.trim() === "Assunto").click()')
    await waitFor('assunto selecionado', '(() => { const g = document.querySelector(".editing canvas").getContext("2d"); return g.getImageData(500, 380, 1, 1).data[3] > 0 && g.getImageData(20, 20, 1, 1).data[3] === 0 })() || !!document.querySelector(".stage .error")', 60)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('A seleção falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    await sleep(300)
    await shot('59c-selecao-assunto')
    await js(`(() => {
      const t = document.querySelector('.composer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'deixe a maçã vermelha')
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    const antes = editada
    await js('document.querySelector(".composer .btn.primary").click()')
    await waitFor('segunda edição', `!!document.querySelector(".versions") && decodeURIComponent(document.querySelector(".result > img")?.src.split("/").pop() ?? "") !== "${antes}" || !!document.querySelector(".stage .error")`, 300)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('A segunda edição falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    const faixa = await js('[...document.querySelectorAll(".versions .version")].map(b => (b.getAttribute("aria-current") ? "*" : "") + b.innerText.trim())')
    console.log('versões:', faixa.join(' → '))
    if (faixa.length < 2 || !faixa.at(-1).startsWith('*')) throw new Error('A faixa de versões deveria mostrar a edição de antes e a atual.')
    await sleep(800)
    await shot('59d-versoes')
    // Ctrl+Z volta para a versão de antes.
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 })
    await waitFor('Ctrl+Z volta uma versão', `decodeURIComponent(document.querySelector(".result > img")?.src.split("/").pop() ?? "") === "${antes}"`, 5)

    // Modo Texto: a frase exata gravada na pedra de uma foto de produto (superfície real: numa parede lisa feita à mão o Klein 4B
    // quase nunca escreve); o modelo de visão lê o que saiu e tenta de novo se a grafia não bate.
    const produto = readFileSync(path.join('scripts', 'fixtures', 'relogio.jpg')).toString('base64')
    await js(`(async () => {
      const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('${produto}'), c => c.charCodeAt(0))], 'produto.jpg', { type: 'image/jpeg' }))
      const el = document.querySelector('.starts input[type=file]'); el.files = d.files; el.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await waitFor('foto do produto', '/produto.jpg/.test(document.querySelector(".caption-prompt")?.innerText ?? "")', 10)
    await js('[...document.querySelectorAll(".result .btn")].find(b => b.innerText.trim() === "Editar").click()')
    await waitFor('editor para o texto', '!!document.querySelector(".editing canvas")', 10)
    await js('[...document.querySelectorAll(".composer .btn")].find(b => b.innerText.trim() === "Texto").click()')
    await waitFor('campo do texto exato', '!!document.querySelector(".composer input.lettering") && /Pinte onde o texto vai/.test(document.querySelector(".composer .hint").innerText)', 5)
    await js(`(() => {
      const set = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
      set(document.querySelector('.composer input.lettering'), 'FRAMES')
      set(document.querySelector('.composer textarea'), 'gravado na pedra')
    })()`)
    await js('[...document.querySelectorAll(".editing .btn")].find(b => b.getAttribute("aria-label") === "Retângulo").click()')
    await sleep(300)
    const tela2 = await js('(() => { const r = document.querySelector(".editing canvas").getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })()')
    const p2 = (x, y) => ({ x: tela2[0] + x * tela2[2], y: tela2[1] + y * tela2[3] })
    // O mouse chega por cima do quadro antes de apertar, como a mão faz (sem isso o arrasto do retângulo não pegava).
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p2(0.12, 0.72) })
    await sleep(150)
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...p2(0.12, 0.72), button: 'left', buttons: 1, clickCount: 1 })
    for (const k of [0.3, 0.5, 0.7, 1]) await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p2(0.12 + 0.5 * k, 0.72 + 0.1 * k), button: 'left', buttons: 1 })
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p2(0.62, 0.82), button: 'left', clickCount: 1 })
    await waitFor('placa pintada', '/O texto é conferido/.test(document.querySelector(".composer .hint").innerText)', 5)
    await sleep(300)
    await shot('59e-modo-texto')
    await js('document.querySelector(".composer .btn.primary").click()')
    await waitFor('texto escrito', '!!document.querySelector(".caption-check") || !!document.querySelector(".stage .error")', 400)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('O modo Texto falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    console.log('modo texto:', await js('document.querySelector(".caption-check").innerText'), '|', await js('document.querySelector(".caption-meta").innerText'))
    if (!/texto escrito/.test(await js('document.querySelector(".caption-meta").innerText'))) throw new Error('O resultado do modo Texto deveria dizer "texto escrito".')
    await sleep(1300)
    await shot('59f-texto-escrito')
  }
  // De volta a uma imagem gerada, para o resto da prova.
  /** Abre um resultado pelo arquivo: nos Recentes ou, se as ferramentas já o empurraram de lá, no Histórico. */
  const openFile = async file => {
    const src = JSON.stringify(encodeURIComponent(file))
    if (await js(`[...document.querySelectorAll('.recent .grid button')].some(b => b.querySelector('img')?.src.endsWith(${src}))`)) {
      return js(`[...document.querySelectorAll('.recent .grid button')].find(b => b.querySelector('img')?.src.endsWith(${src})).click()`)
    }
    await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.innerText.trim() === 'Histórico'); if (!b) throw new Error('Item da lateral sumiu: Histórico'); b.click() })()`)
    await waitFor('resultado no Histórico', `[...document.querySelectorAll('.page.gallery .tiles button')].some(b => b.querySelector('img')?.src.endsWith(${src}))`, 10)
    await js(`[...document.querySelectorAll('.page.gallery .tiles button')].find(b => b.querySelector('img')?.src.endsWith(${src})).click()`)
  }
  // Nos Recentes, ou no Histórico (os resultados das ferramentas podem ter tomado os Recentes).
  if (await js(`![...document.querySelectorAll('.recent .grid button')].some(b => /Frames_\\d+_\\.png$/.test(b.querySelector('img')?.src ?? ''))`)) {
    await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.innerText.trim() === 'Histórico'); if (!b) throw new Error('Item da lateral sumiu: Histórico'); b.click() })()`)
    await waitFor('imagem gerada no Histórico', String.raw`[...document.querySelectorAll('.page.gallery .tiles button')].some(b => /Frames_\d+_\.png$/.test(b.querySelector('img')?.src ?? ''))`, 10)
    await js(`[...document.querySelectorAll('.page.gallery .tiles button')].find(b => /Frames_\\d+_\\.png$/.test(b.querySelector('img')?.src ?? '')).click()`)
  } else await js(`[...document.querySelectorAll('.recent .grid button')].find(b => /Frames_\\d+_\\.png$/.test(b.querySelector('img')?.src ?? '')).click()`)
  // A edição também tem "Variação": o que mostra a troca é a própria imagem.
  await waitFor('imagem gerada de volta', String.raw`/Frames_\d+_\.png$/.test(document.querySelector(".result > img")?.src ?? "") && document.querySelector(".result > img").complete`, 10)
  await sleep(500)

  {
  // Expandir e Trocar a luz (o Klein do Editar): lê do disco o tamanho, a claridade média e pontos de uma imagem do histórico.
  const shown = () => js('decodeURIComponent(document.querySelector(".result > img").src.split("/").pop())')
  const inspect = async (file, points = []) => {
    const png = readFileSync(path.join(enginePaths(framesHome()).data, 'output', file)).toString('base64')
    return js(`(async () => {
      const b = await createImageBitmap(new Blob([Uint8Array.from(atob('${png}'), c => c.charCodeAt(0))]))
      const c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0)
      const d = c.getImageData(0, 0, b.width, b.height).data
      let sum = 0
      for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3
      return { size: [b.width, b.height], light: Math.round(sum / (d.length / 4)), at: ${JSON.stringify(points)}.map(([x, y]) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3)) }
    })()`)
  }
  const original = await shown()
  const before = await inspect(original)
  await clickResult('Expandir')
  await waitFor('menu do Expandir', '!!document.querySelector("#expand:popover-open")', 5)
  if (await js('/Baixar/.test(document.querySelector("#expand").innerText)')) console.log('expandir: FLUX.2 Klein não baixado, sem a prova de expandir e trocar a luz')
  else {
    const formats = await js('[...document.querySelectorAll("#expand .retouch-grid button")].map(b => b.innerText.replace(/\\n/g, " "))')
    console.log('expandir:', formats.join(' | '))
    if (formats.length < 5 || !/^Mais espaço/.test(formats[0])) throw new Error('O Expandir deveria oferecer "Mais espaço" e os formatos que não são o da imagem.')
    await js(`(() => {
      const t = document.querySelector('#expand input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, 'um barquinho de madeira')
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(300)
    await shot('60-expandir')
    // O primeiro formato depois de "Mais espaço".
    const [name, want] = formats[1].split(/ (?=\d+×\d+$)/)
    await js('document.querySelectorAll("#expand .retouch-grid button")[1].click()')
    await waitFor('imagem expandida', '/expandida/.test(document.querySelector(".caption-meta")?.innerText ?? "") && !!document.querySelector(".result > img")?.complete || !!document.querySelector(".stage .error")', 300)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('Expandir falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    await sleep(1300)
    await shot('61-expandida')
    const expanded = await shown()
    // A original volta por cima com os pixels dela: o meio da expandida é o meio da original.
    const plan = expandPlan(before.size[0], before.size[1], /** @type {any} */ ({ Quadrado: '1:1', Paisagem: '4:3', Retrato: '3:4', Widescreen: '16:9', Vertical: '9:16' })[name])
    const middle = [plan.box.x + Math.round(plan.box.width / 2), plan.box.y + Math.round(plan.box.height / 2)]
    const after = await inspect(expanded, [middle])
    const origin = await inspect(original, [[Math.round(before.size[0] / 2), Math.round(before.size[1] / 2)]])
    const gap = Math.max(...after.at[0].map((v, k) => Math.abs(v - origin.at[0][k])))
    console.log('expandida:', name, after.size.join('×'), `(menu: ${want})`, '| meio', JSON.stringify(after.at[0]), 'original', JSON.stringify(origin.at[0]), '|', await js('document.querySelector(".caption-meta").innerText'))
    if (after.size.join('×') !== want) throw new Error(`A expandida deveria ter o tamanho que o menu mostrou: ${after.size} e ${want}`)
    if (gap > 24) throw new Error(`O meio da expandida deveria ser a original: diferença de ${gap}`)
    const buttons = await js('[...document.querySelectorAll(".result figcaption > .btn")].map(b => b.innerText.trim())')
    if (!buttons.includes('Variação') || buttons.includes('Comparar')) throw new Error('A expandida deveria ter Variação e não Comparar (tamanhos diferentes): ' + buttons.join(' | '))

    // Trocar a luz da imagem gerada: noite deixa a imagem mais escura e o resto igual.
    await openFile(original)
    await waitFor('imagem gerada de volta', `document.querySelector(".result > img")?.src.endsWith(${JSON.stringify(encodeURIComponent(original))})`, 10)
    await clickResult('Trocar a luz')
    await waitFor('menu do Trocar a luz', '!!document.querySelector("#relight:popover-open")', 5)
    const lights = await js('[...document.querySelectorAll("#relight .retouch-grid button")].map(b => b.innerText.trim())')
    console.log('luzes:', lights.join(' | '))
    if (lights.length !== 6) throw new Error('O Trocar a luz deveria ter 6 luzes prontas.')
    await sleep(300)
    await shot('62-trocar-luz')
    await js('document.querySelector("#relight [data-light=night]").click()')
    await waitFor('luz trocada', '/luz: Noite/.test(document.querySelector(".caption-meta")?.innerText ?? "") && !!document.querySelector(".result > img")?.complete || !!document.querySelector(".stage .error")', 300)
    if (await js('!!document.querySelector(".stage .error")')) throw new Error('Trocar a luz falhou: ' + (await js('document.querySelector(".stage .error").innerText')))
    await sleep(1300)
    await shot('63-luz-trocada')
    const night = await inspect(await shown())
    console.log('luz trocada:', night.size.join('×'), `claridade ${before.light} → ${night.light}`, '|', await js('document.querySelector(".caption-meta").innerText'))
    if (!(night.light < before.light * 0.8)) throw new Error(`À noite a imagem deveria ficar mais escura: ${before.light} → ${night.light}`)
    if (Math.abs(night.size[0] / night.size[1] - before.size[0] / before.size[1]) > 0.03) throw new Error('Trocar a luz deveria manter o formato da imagem.')
    await clickResult('Comparar')
    await waitFor('original e luz nova lado a lado', '[...document.querySelectorAll(".compare-tag")].map(t => t.innerText).join() === "Original,Luz nova"', 10)
    await openFile(original)
    await waitFor('imagem gerada de volta', `document.querySelector(".result > img")?.src.endsWith(${JSON.stringify(encodeURIComponent(original))})`, 10)
    await sleep(500)
  }
  }

  // Abrir no Fluxo: o fluxo exato do resultado vai para o editor.
  await clickResult('Abrir no Fluxo')
  await waitFor('resultado aberto no editor', 'document.querySelector(".flow-note")?.innerText.includes("aberto")', 30)
  console.log('resultado no editor:', await js('document.querySelector(".flow-note").innerText'), '| nós:', await js('document.querySelectorAll(".react-flow__node").length'))
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await sleep(500)

  // Menu "Mais" e Excluir: confirmação no rodapé; o arquivo vai para a Lixeira e sai do histórico.
  console.log('ações à vista:', await js('[...document.querySelectorAll(".result figcaption > .btn")].map(b => b.innerText || b.getAttribute("aria-label")).join(" | ")'))
  await js('document.querySelector(\'[popovertarget="result-more"]\').click()')
  await sleep(400)
  console.log('menu Mais:', await js('[...document.querySelectorAll("#result-more button")].map(b => b.innerText).join(" | ")'))
  await shot('39-menu-mais')
  const trashed = await js('decodeURIComponent(document.querySelector(".result img").src.split("/").pop())')
  await js('[...document.querySelectorAll("#result-more button")].find(b => b.innerText === "Excluir").click()')
  await waitFor('confirmação de excluir', '!!document.querySelector(".result .confirm")', 5)
  await shot('40-excluir')
  await js('[...document.querySelectorAll(".result .confirm .btn")].find(b => b.innerText === "Excluir").click()')
  // Sai da tela; no lugar entra o resultado anterior desta aba.
  await waitFor('resultado excluído', `!document.querySelector('.result img')?.src.endsWith(${JSON.stringify(encodeURIComponent(trashed))})`, 10)
  const outFile = path.join(enginePaths(framesHome()).data, 'output', trashed)
  // O resultado sai da tela antes (vídeo tocando segura o arquivo); a Lixeira termina logo depois.
  for (let i = 0; i < 40 && existsSync(outFile); i++) await sleep(250)
  const trashError = await js('document.querySelector(".error:not(.neutral)")?.innerText ?? ""')
  if (trashError) throw new Error('Excluir deu erro: ' + trashError)
  console.log('excluir:', trashed, existsSync(outFile) ? 'AINDA NO DISCO' : 'foi para a Lixeira')
  if (existsSync(outFile)) throw new Error('Excluir não tirou o arquivo da pasta de saída.')

  // Segurança: a janela não navega para fora do app.
  await js("location.href = 'https://example.com'")
  await sleep(1500)
  console.log('navegação externa bloqueada:', await js('location.protocol') === 'file:' ? 'sim' : 'NÃO')

  // Modelos atuais no seletor: vêm do motor, com tamanho, aviso de memória e botão Baixar (nada é baixado aqui).
  const MODEL_SELECT = '.panel select[aria-label=Modelo]'
  const choose = value =>
    js(`(() => {
      const s = document.querySelector(${JSON.stringify(MODEL_SELECT)})
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ${JSON.stringify(value)})
      s.dispatchEvent(new Event('change', { bubbles: true }))
      return s.value
    })()`)
  await waitFor('modelos atuais no seletor', `[...document.querySelectorAll("${MODEL_SELECT} option")].some(o => o.value.startsWith("tpl:"))`, 60)
  const checkpoint = await js(`document.querySelector("${MODEL_SELECT}").value`)
  console.log('seletor:', await js(`[...document.querySelectorAll("${MODEL_SELECT} option")].map(o => o.innerText).join(" | ")`))
  if (await js(`[...document.querySelectorAll("${MODEL_SELECT} option")].some(o => /ltx/i.test(o.value))`)) throw new Error('Modelo de vídeo (LTX) apareceu no seletor da aba Imagem.')
  // Um modelo que ainda não está no PC: aviso de memória, Baixar e Gerar desligado.
  // Qual falta depende do PC (o Klein do Editar já serve à aba Imagem): o primeiro da lista com arquivo faltando.
  const faltando = await js('window.api.imageModels().then(l => l.find(m => m.missing > 0)?.name ?? null)')
  // Num PC com todos os modelos da aba Imagem baixados (a RX 9070 da sessão Frames), não há o que mostrar: a parte é pulada, dizendo.
  if (!faltando) console.log('modelo para baixar: todos os modelos da aba Imagem já estão no PC, parte pulada')
  else {
    if ((await choose(`tpl:${faltando}`)) !== `tpl:${faltando}`) throw new Error(`Modelo ${faltando} não está no seletor.`)
    await waitFor('aviso de memória e Baixar', '[...document.querySelectorAll(".panel .btn")].some(b => b.innerText.startsWith("Baixar")) && !!document.querySelector(".panel .model-card + small")', 10)
    console.log('modelo para baixar:', await js('document.querySelector(".panel .model-card b").innerText'), '|', await js('document.querySelector(".panel .model-card small").innerText'), '|', await js('document.querySelector(".panel .model-card + small").innerText'), '| Gerar habilitado:', await js('!document.querySelector(".composer .btn.primary").disabled'))
    await sleep(400)
    await shot('25-modelo-atual')
  }

  // Z-Image Turbo Int8 já baixado: gera de verdade com um modelo atual.
  if ((await choose('tpl:image_z_image_turbo_int8')) !== 'tpl:image_z_image_turbo_int8') throw new Error('Z-Image Turbo não está no seletor.')
  await sleep(400)
  const zImage = await js('![...document.querySelectorAll(".panel .btn")].some(b => b.innerText.startsWith("Baixar"))')
  if (zImage) {
    const beforeZ = await generate('a red fox sitting in fresh snow, soft morning light, wildlife photo')
    await waitFor('imagem do Z-Image', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeZ)} || !!document.querySelector(".error")`, 900)
    await sleep(1200)
    console.log('Z-Image Turbo Int8:', await js('document.querySelector(".error")?.innerText ?? document.querySelector(".caption-meta").innerText'))
    if (await js('!!document.querySelector(".error")')) throw new Error('Geração com o Z-Image Turbo falhou.')
    await shot('30-z-image')

    // Melhorar o prompt: a chave aparece com o Z-Image (fluxo medido), liga, gera, e a legenda mostra o prompt melhorado.
    // O ajuste volta a como estava no fim.
    const enhanceWas = await js('window.api.translator().then(t => t.enhance)')
    try {
      await waitFor('chave Melhorar o prompt', '!!document.querySelector(".panel [data-enhance] input") && /Melhorar o prompt/.test(document.querySelector(".panel [data-enhance]").innerText)', 10)
      if (await js('document.querySelector(".panel [data-enhance] input").disabled')) throw new Error('Melhorar o prompt desligado: nenhum modelo de texto no PC.')
      await js(`(() => { const i = document.querySelector('.panel [data-enhance] input'); if (!i.checked) i.click() })()`)
      await waitFor('Melhorar o prompt ligado', 'document.querySelector(".panel [data-enhance] input").checked', 5)
      await js('document.querySelector(".panel [data-enhance]").scrollIntoView({ block: "center" })')
      await sleep(300)
      await shot('30a-melhorar-prompt')
      const beforeE = await generate('lanterna velha numa mesa de madeira')
      await waitFor('imagem com o prompt melhorado', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeE)} || !!document.querySelector(".error")`, 900)
      await sleep(1200)
      if (await js('!!document.querySelector(".error")')) throw new Error(`Geração com Melhorar o prompt falhou: ${await js('document.querySelector(".error").innerText')}`)
      const improvedCaption = await js('document.querySelector(".caption-english")?.innerText ?? ""')
      console.log('prompt melhorado:', improvedCaption)
      if (!/^Prompt melhorado: \S/.test(improvedCaption) || improvedCaption.split(' ').length < 12) throw new Error(`A legenda deveria mostrar o prompt melhorado, veio: ${improvedCaption}`)
      await shot('30b-prompt-melhorado')
    } finally {
      // O ajuste volta a como estava mesmo se algo acima falhar: pela chave (a tela acompanha) e direto, se a chave sumiu.
      await js(`(() => { const i = document.querySelector('.panel [data-enhance] input'); if (i && i.checked !== ${JSON.stringify(enhanceWas)}) i.click() })()`)
      await sleep(300)
      await js(`window.api.setEnhance(${JSON.stringify(enhanceWas)})`)
    }
    if ((await js('window.api.translator().then(t => t.enhance)')) !== enhanceWas) throw new Error('O ajuste Melhorar o prompt não voltou a como estava.')

    // Melhor resultado: liga, a quantidade some (o número de opções vem da placa), gera, e a escolhida chega primeiro com a legenda
    // do que o modelo de visão conferiu. O ajuste volta a como estava no fim.
    const bestWas = await js('window.api.translator().then(t => t.best)')
    try {
      await waitFor('chave Melhor resultado', '!!document.querySelector(".panel [data-best] input") && /Melhor resultado/.test(document.querySelector(".panel [data-best]").innerText)', 10)
      if (await js('document.querySelector(".panel [data-best] input").disabled')) throw new Error('Melhor resultado desligado: nenhum modelo de visão no PC.')
      await js(`(() => { const i = document.querySelector('.panel [data-best] input'); if (!i.checked) i.click() })()`)
      // A quantidade precisa existir (escondida): sem achar o campo, a prova falha.
      await waitFor('Melhor resultado ligado, sem a quantidade', '(() => { const count = [...document.querySelectorAll(".panel fieldset")].filter(f => /Quantidade/.test(f.textContent)); return document.querySelector(".panel [data-best] input").checked && count.length === 1 && count[0].hidden })()', 5)
      await js('document.querySelector(".panel [data-best]").scrollIntoView({ block: "center" })')
      await sleep(300)
      await shot('30c-melhor-resultado')
      const beforeB = await generate('três xícaras azuis numa mesa de madeira, foto')
      await waitFor('escolhendo a melhor opção', '/Escolhendo a melhor opção/.test(document.body.innerText) || !!document.querySelector(".error")', 900)
      await waitFor('a escolhida', `!!document.querySelector(".caption-best") && document.querySelector(".result img").src !== ${JSON.stringify(beforeB)} || !!document.querySelector(".error")`, 900)
      await sleep(1200)
      if (await js('!!document.querySelector(".error")')) throw new Error(`Geração com Melhor resultado falhou: ${await js('document.querySelector(".error").innerText')}`)
      const bestCaption = await js('document.querySelector(".caption-best").innerText')
      const bestTitle = await js('document.querySelector(".caption-best").title')
      console.log('melhor resultado:', bestCaption, '|', bestTitle.replace(/\n/g, ' | '))
      const m = bestCaption.match(/^Melhor de (\d): (\d) de (\d) itens conferidos$/)
      if (!m || !['2', '4'].includes(m[1]) || Number(m[2]) > Number(m[3]) || bestTitle.split('\n').length !== Number(m[3])) throw new Error(`A legenda deveria dizer de quantas opções e quantos itens, veio: ${bestCaption}`)
      await shot('30d-melhor-escolhida')
    } finally {
      await js(`(() => { const i = document.querySelector('.panel [data-best] input'); if (i && i.checked !== ${JSON.stringify(bestWas)}) i.click() })()`)
      await sleep(300)
      await js(`window.api.setBest(${JSON.stringify(bestWas)})`)
    }
    if ((await js('window.api.translator().then(t => t.best)')) !== bestWas) throw new Error('O ajuste Melhor resultado não voltou a como estava.')
  } else console.log('Z-Image Turbo Int8: não baixado, geração com modelo atual pulada')
  await choose(checkpoint)

  // Comparar modelos: com dois modelos no PC, o mesmo pedido sai em cada um, com a mesma seed, lado a lado.
  const onPc = await js(`document.querySelector("${MODEL_SELECT} optgroup").querySelectorAll("option").length`)
  if (onPc >= 2) {
    // Comparar fica atrás de "Comparar modelos" até a pessoa abrir.
    await waitFor('link Comparar modelos', '!!document.querySelector(".panel .compare-open") || !!document.querySelector(".panel .rivals .btn")', 10)
    await js('document.querySelector(".panel .compare-open")?.click()')
    await waitFor('escolha de modelos para comparar', '!!document.querySelector(".panel .rivals .btn")', 10)
    await js('document.querySelector(".panel .rivals .btn").click()')
    await waitFor('Gerar em 2 modelos', '/2/.test(document.querySelector(".composer .btn.primary").innerText) && document.querySelector(".panel .rivals .btn").getAttribute("aria-pressed") === "true"', 5)
    const button = await js('document.querySelector(".composer .btn.primary").innerText')
    await generate('a lighthouse on a rocky coast at sunset, dramatic clouds, photo')
    await waitFor('grade da comparação', 'document.querySelectorAll(".lineup figure").length === 2', 10)
    await shot('60-comparando')
    await waitFor('dois resultados lado a lado', '[...document.querySelectorAll(".lineup figure")].every(f => f.dataset.kind === "done" || f.dataset.kind === "failed")', 900)
    const cells = await js('[...document.querySelectorAll(".lineup figure")].map(f => f.dataset.kind + ": " + f.querySelector("figcaption").innerText.replace(/\\n/g, " "))')
    console.log('comparar:', button, '|', cells.join(' | '))
    if (cells.some(c => c.startsWith('failed'))) throw new Error(`Comparação com erro: ${cells.join(' | ')}`)
    await sleep(1200)
    await shot('61-comparacao')
    // Cada quadro abre o resultado sozinho, com a mesma seed, e "Voltar à comparação" traz a grade de novo.
    const seeds = []
    for (const i of [0, 1]) {
      await js(`document.querySelectorAll(".lineup .lineup-pick")[${i}].click()`)
      await waitFor('resultado da comparação aberto', '!document.querySelector(".lineup") && !!document.querySelector(".caption-meta")', 10)
      seeds.push(await js('document.querySelector(".caption-meta").innerText.match(/seed (\\d+)/)?.[1] ?? "?"'))
      await js('[...document.querySelectorAll(".result figcaption .btn")].find(b => b.innerText === "Voltar à comparação").click()')
      await waitFor('grade de volta', '!!document.querySelector(".lineup")', 10)
    }
    console.log('comparar: seeds', seeds.join(' e '))
    if (seeds[0] === '?' || seeds[0] !== seeds[1]) throw new Error(`Comparação com seeds diferentes: ${seeds.join(' e ')}`)
    await js('[...document.querySelectorAll(".lineup .btn")].find(b => b.innerText === "Fechar comparação").click()')
    await js('document.querySelector(".panel .rivals .btn[aria-pressed=true]").click()')
    await waitFor('Gerar sem comparação', '!/modelos/.test(document.querySelector(".composer .btn.primary").innerText)', 5)
  } else console.log('comparar: só um modelo no PC, sem a prova de comparar')

  // Referências: uma foto de pessoa como personagem; o FLUX.2 Klein gera, o seletor de modelo some e a variação usa a mesma foto.
  {
    const { root: doc } = await cdp('DOM.getDocument')
    const { nodeId: refInput } = await cdp('DOM.querySelector', { nodeId: doc.nodeId, selector: '.panel .refs-field input[type=file]' })
    if (!refInput) throw new Error('Campo de foto das Referências sumiu.')
    await cdp('DOM.setFileInputFiles', { nodeId: refInput, files: [path.resolve('scripts/fixtures/retrato.jpg')] })
    await waitFor('foto nas Referências', '!!document.querySelector(".panel .refs li img")', 10)
    await js(`(() => {
      const s = document.querySelector('.panel .refs select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'character')
      s.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    if (await js('!document.querySelector(".panel .model-card")?.closest(".field")?.hidden')) throw new Error('Com Referências, o seletor de modelo deveria sair de cena.')
    if (await js('[...document.querySelectorAll(".panel legend, .panel .field > span")].some(l => /^(Quantidade|Passos|Imagem de entrada)/.test(l.innerText) && !l.closest(".field").hidden)')) throw new Error('Com Referências, Passos, Quantidade e Imagem de entrada não valem e deveriam sumir.')
    if (await js('[...document.querySelectorAll(".panel .refs-field .btn")].some(b => b.innerText.startsWith("Baixar"))')) {
      console.log('referências: FLUX.2 Klein não baixado, sem a prova de gerar')
    } else {
      const beforeRef = await generate('a portrait of this person as an astronaut inside a spaceship, soft window light')
      await waitFor('imagem com referência', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeRef)} || !!document.querySelector(".error")`, 600)
      await sleep(1200)
      if (await js('!!document.querySelector(".error")')) throw new Error(`Referências falhou: ${await js('document.querySelector(".error").innerText')}`)
      const refMeta = await js('document.querySelector(".caption-meta").innerText')
      console.log('referências:', refMeta)
      if (!/FLUX\.2 Klein/.test(refMeta)) throw new Error(`A imagem com referência deveria ser do FLUX.2 Klein: ${refMeta}`)
      await shot('62-referencias')
      // Variação: mesma foto, seed nova.
      const firstSeed = refMeta.match(/seed (\d+)/)?.[1]
      const beforeVar = await js('document.querySelector(".result img").src')
      await js('[...document.querySelectorAll(".result figcaption .btn")].find(b => b.innerText === "Variação").click()')
      await waitFor('variação com referência', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeVar)} && !!document.querySelector(".caption-meta") || !!document.querySelector(".error")`, 600)
      await sleep(1200)
      if (await js('!!document.querySelector(".error")')) throw new Error(`Variação com referência falhou: ${await js('document.querySelector(".error").innerText')}`)
      const varMeta = await js('document.querySelector(".caption-meta").innerText')
      console.log('referências, variação:', varMeta)
      if (!/FLUX\.2 Klein/.test(varMeta) || varMeta.match(/seed (\d+)/)?.[1] === firstSeed) throw new Error(`A variação deveria ser do Klein, com seed nova: ${varMeta}`)
    }
    await js('document.querySelector(".panel .refs li .btn").click()')
    await waitFor('Referências vazias e seletor de volta', '!document.querySelector(".panel .refs") && !document.querySelector(".panel .model-card").closest(".field").hidden', 5)
  }

  // Imagem para imagem com o checkpoint: imagem de entrada e força de 50%.
  const { root } = await cdp('DOM.getDocument')
  const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '.panel input[type=file]:not(.refs-field *)' })
  if (!nodeId) throw new Error('Campo de imagem de entrada sumiu.')
  await cdp('DOM.setFileInputFiles', { nodeId, files: [path.resolve('src/renderer/assets/vitrine/falesia.jpg')] })
  await waitFor('imagem de entrada no painel', '!!document.querySelector(".panel .start-img img")', 10)
  await js(`(() => {
    const r = document.querySelector('.panel input[aria-label="Força da mudança"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(r, '50')
    r.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  const beforeI2i = await generate('the same scene as a watercolor painting, soft pastel colors')
  await waitFor('imagem para imagem pronta', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeI2i)} || !!document.querySelector(".error")`, 300)
  await sleep(1200)
  console.log('imagem para imagem:', await js('document.querySelector(".error")?.innerText ?? document.querySelector(".caption-meta").innerText'), '| força:', await js('document.querySelector(".panel .sub output").innerText'))
  if (await js('!!document.querySelector(".error")')) throw new Error('Imagem para imagem falhou.')
  await shot('26-imagem-para-imagem')
  await js('[...document.querySelectorAll(".panel .start-img .btn")].find(b => b.innerText === "Remover").click()')

  // Ajustes: Economia religa o motor no modo fp8 e gera; depois volta para Automático.
  const memoryText = '(document.querySelector(".settings [role=status]")?.innerText ?? "")'
  await js('[...document.querySelectorAll(".nav-item")].find(b => b.innerText.includes("Ajustes")).click()')
  await waitFor('tela de Ajustes', '!!document.querySelector(".settings .modes")', 10)
  // A memória de vídeo fica na aba Desempenho; a placa, no cartão "Este computador".
  await js(`(() => { const t = document.querySelector('.settings [data-tab=performance]'); if (!t) throw new Error('Aba Desempenho dos Ajustes sumiu'); t.click() })()`)
  await sleep(300)
  console.log('ajustes:', await js('document.querySelector(".set-computer").innerText.replace(/\\n+/g, " | ")'), '|', await js(memoryText))
  await shot('27-ajustes')
  // Copiar diagnóstico: versões, placa e log, sem o nome do usuário do Windows (nada é enviado).
  const diag = await js('window.api.diagnostics()')
  const user = path.basename(os.homedir())
  await js(`[...document.querySelectorAll('.settings .btn')].find(b => b.innerText.includes('Copiar diagnóstico')).click()`)
  await waitFor('diagnóstico copiado', `[...document.querySelectorAll('.settings .btn')].some(b => b.innerText.includes('Diagnóstico copiado'))`, 10)
  console.log('diagnóstico:', diag.split('\n').slice(0, 3).join(' | '), '| linhas:', diag.split('\n').length, '| nome do usuário no texto:', diag.toLowerCase().includes(user.toLowerCase()) ? 'SIM' : 'não')
  if (!/^FramesUI \d/.test(diag) || diag.toLowerCase().includes(user.toLowerCase())) throw new Error('O diagnóstico deveria trazer as versões e nunca o nome do usuário.')
  await shot('48-copiar-diagnostico')
  await js('[...document.querySelectorAll(".modes button")].find(b => b.innerText.startsWith("Economia")).click()')
  await waitFor('motor religado em Economia', `${memoryText}.startsWith("Em uso agora: Economia")`, 600)
  console.log('depois de escolher Economia:', await js(memoryText))
  await shot('28-ajustes-economia')
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await sleep(500)
  // Economia com o checkpoint e, se baixado, com o modelo atual (já compactado em int8).
  // Sem repetir: onde o modelo escolhido já é o Z-Image (RTX 5070 Ti), o mesmo pedido duas vezes volta do cache do motor com o mesmo arquivo.
  for (const pick of new Set(zImage ? [checkpoint, 'tpl:image_z_image_turbo_int8'] : [checkpoint])) {
    await waitFor('lista de modelos de volta', `[...document.querySelectorAll("${MODEL_SELECT} option")].some(o => o.value === ${JSON.stringify(pick)})`, 60)
    await choose(pick)
    await sleep(300)
    const beforeEco = await generate('a lighthouse on a cliff at sunset, crashing waves, cinematic photo')
    await waitFor('imagem no modo Economia', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeEco)} || !!document.querySelector(".error")`, 900)
    await sleep(1200)
    console.log(`gerado em Economia (${pick}):`, await js('document.querySelector(".error")?.innerText ?? document.querySelector(".caption-meta").innerText'))
    if (await js('!!document.querySelector(".error")')) throw new Error(`Geração no modo Economia falhou com ${pick}.`)
    await shot(pick === checkpoint ? '29-economia-resultado' : '31-economia-z-image')
  }
  await choose(checkpoint)
  await js('[...document.querySelectorAll(".nav-item")].find(b => b.innerText.includes("Ajustes")).click()')
  await waitFor('tela de Ajustes', '!!document.querySelector(".settings .modes")', 10)
  await js('[...document.querySelectorAll(".modes button")].find(b => b.innerText.startsWith("Automático")).click()')
  await waitFor('motor de volta no Automático', `${memoryText}.includes("escolhido para a placa")`, 600)
  console.log('de volta:', await js(memoryText))
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await sleep(500)

  // Janela mínima (1120x700), com o painel em Avançado.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  await sleep(400)
  await shot('06-janela-minima')
  // Zoom de 200% (720 px de largura): lateral só com ícones e o painel dentro da área, embaixo do campo de texto.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 720, height: 450, deviceScaleFactor: 2, mobile: false })
  await sleep(800)
  const tight = await js(`(() => {
    const work = document.querySelector('.work')
    const panel = work.querySelector(':scope > .panel')
    const composer = work.querySelector('.composer')
    return { area: Math.round(work.getBoundingClientRect().width), lateral: Math.round(document.querySelector('.side').getBoundingClientRect().width), painelEmbaixo: !!panel && !!composer && !!(composer.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING) }
  })()`)
  console.log('zoom 200%:', JSON.stringify(tight))
  await shot('42-zoom-200')
  await cdp('Emulation.clearDeviceMetricsOverride')
  await sleep(500)
  if (tight.area < 500 || tight.lateral > 80 || !tight.painelEmbaixo) throw new Error('Em 720 px a área de trabalho deveria ocupar a largura, com o painel embaixo do campo de texto.')
  await cdp('Emulation.clearDeviceMetricsOverride')

  await js('document.querySelectorAll(".top .tabs button")[1].click()')
  await sleep(300)
  // Resultado por aba: a imagem gerada na aba Imagem não aparece na aba Vídeo.
  if (await js('!!document.querySelector(".result img")')) throw new Error('A imagem da aba Imagem apareceu na aba Vídeo.')
  await shot('04-video')
  // Lateral pelo texto do item (pela posição, um item novo no menu trocava as telas sem o teste perceber).
  const nav = text => js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.innerText.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('Item da lateral sumiu: ${text}'); b.click() })()`)
  await nav('Histórico')
  await waitFor('página Histórico', '/Histórico/.test(document.querySelector(".page > header h1")?.innerText ?? "")', 10)
  await sleep(600)
  await shot('08-historico-pagina')
  await nav('Favoritos')
  await waitFor('página Favoritos', '/Favoritos/.test(document.querySelector(".page > header h1")?.innerText ?? "")', 10)
  await sleep(600)
  await shot('11-favoritos')

  // Fluxos prontos por objetivo: selo de placa, filtro "Cabe na minha placa", grade densa.
  await nav('Fluxos prontos')
  await waitFor('galeria de fluxos prontos', 'document.querySelectorAll(".tpl").length > 100', 60)
  await sleep(1500)
  const columns = await js('getComputedStyle(document.querySelector(".tpl-grid")).gridTemplateColumns.split(" ").length')
  console.log('galeria:', await js('document.querySelector(".templates > header span").innerText'), '| colunas:', columns, '| objetivos:', await js('[...document.querySelectorAll(".chips button")].map(b => b.innerText.replace(/\\s+/g, " ")).join(" / ")'), '| com selo de placa:', await js('document.querySelectorAll(".tpl-fit").length'), '| texto ComfyUI visível:', await js('/comfyui/i.test(document.body.innerText) ? "sim" : "nenhum"'))
  if (columns < 3) throw new Error(`Galeria com ${columns} colunas; esperado 3 ou mais.`)
  await shot('18-fluxos-prontos')
  // Ordem: prontos, depois cabe, fica lento e não cabe (nunca um pior antes de um melhor).
  const order = await js(`(() => {
    const rank = l => l.querySelector('.tpl-status.ok') ? 0 : ({ ok: 1, slow: 2, no: 3 })[l.querySelector('.tpl-fit')?.dataset.level] ?? 3
    const r = [...document.querySelectorAll('.tpl')].map(rank)
    return { emOrdem: r.every((x, i) => i === 0 || r[i - 1] <= x), primeiro: r[0], ggufDicas: document.querySelectorAll('.tpl-hint').length }
  })()`)
  console.log('ordem da galeria:', JSON.stringify(order))
  const featured = await js(`(() => { const f = [...document.querySelectorAll('.tpl-featured .feature b')].map(b => b.innerText); const grid = [...document.querySelectorAll('.tpl h2')].map(h => h.innerText); return { destaques: f.length, repetidos: f.filter(t => grid.includes(t)).length, chipsComImagem: document.querySelectorAll('.chips .chip-thumb').length } })()`)
  console.log('vitrine da galeria:', JSON.stringify(featured))
  if (!featured.destaques || featured.repetidos) throw new Error('A galeria deveria abrir com a vitrine dos prontos para usar.')
  if (!order.emOrdem) throw new Error('A galeria deveria vir em ordem: prontos, cabe, fica lento, não cabe.')
  const allTpl = await js('document.querySelectorAll(".tpl").length')
  await js('[...document.querySelectorAll(".tpl-ready")].find(l => l.innerText.includes("Cabe na minha placa")).querySelector("input").click()')
  await sleep(500)
  console.log('filtro "Cabe na minha placa":', allTpl, '->', await js('document.querySelectorAll(".tpl").length'), 'fluxos')
  await js('[...document.querySelectorAll(".tpl-ready")].find(l => l.innerText.includes("Cabe na minha placa")).querySelector("input").click()')
  await js('[...document.querySelectorAll(".chips button")].find(b => b.innerText.startsWith("Vídeo")).click()')
  await sleep(500)
  await shot('18b-galeria-video')
  await js('[...document.querySelectorAll(".chips button")].find(b => b.innerText.startsWith("Todos")).click()')
  await js(`(() => {
    const i = document.querySelector('.tpl-search')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'wan 2.2 5B')
    i.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(600)
  console.log('busca "wan 2.2 5B":', await js('[...document.querySelectorAll(".tpl h2")].map(h => h.innerText).join(" | ")'))
  await shot('19-busca-fluxos')
  await js('[...document.querySelector(".tpl").querySelectorAll(".link")].find(b => b.innerText === "Ver nós").click()')
  await waitFor('fluxo pronto aberto no editor', 'document.querySelector(".flow-note")?.innerText.includes("aberto")', 30)
  await sleep(1200)
  console.log('fluxo pronto no editor:', await js('document.querySelector(".flow-name").value'), '->', await js('document.querySelector(".flow-note").innerText'))
  await shot('20-fluxo-pronto-no-editor')

  // Vídeo: com o modelo ausente, a tela oferece o download; com ele instalado, mostra o painel de vídeo.
  await js('document.querySelectorAll(".top .tabs button")[1].click()')
  await waitFor('tela de vídeo', '!!document.querySelector(".notice h1, .panel .model-card b")', 20)
  await sleep(800)
  console.log('vídeo:', await js('(document.querySelector(".notice h1") ?? document.querySelector(".panel .model-card b")).innerText'))
  await shot('21-video')
  // Quem decide se o Wan está no PC são os arquivos dele no disco: com um vídeo no Histórico (o LTX, o Causal Forcing), a aba mostra
  // o vídeo em vez do aviso de download, e o painel do Wan fica sem poder gerar.
  const wanTemplate = JSON.parse(readFileSync(path.join(enginePaths(framesHome()).engine, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates', 'video_wan2_2_5B_ti2v.json'), 'utf8'))
  /** @type {{ name: string, directory: string }[]} */
  const wanFiles = []
  const walk = (/** @type {any} */ o) => (Array.isArray(o) ? o.forEach(walk) : o && typeof o === 'object' ? (Array.isArray(o.models) && wanFiles.push(...o.models), Object.values(o).forEach(walk)) : null)
  walk(wanTemplate)
  // As mesmas trocas que o app aceita: a versão da placa (o leitor int8 do Wan) e a versão mais leve.
  const onDisk = (/** @type {string} */ dir, /** @type {string} */ name) => existsSync(path.join(enginePaths(framesHome()).data, 'models', dir, name))
  const wanReady = wanFiles.length > 0 && wanFiles.every(m => onDisk(m.directory, m.name) || [CARD_FILES[m.name], LIGHTER[m.name]].some(alt => alt && onDisk(alt.folder, alt.file)))
  console.log('Wan 2.2 5B no PC:', wanReady)
  if (wanReady) {
    // Modelo instalado: gera um vídeo curto de verdade (Rascunho, 2 s).
    await js(`(() => {
      const t = document.querySelector('.composer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'a red fox walking through fresh snow in a pine forest, soft morning light, slow tracking shot')
      t.dispatchEvent(new Event('input', { bubbles: true }))
      ;[...document.querySelectorAll('.panel .tabs button')].find(b => b.innerText === '2s').click()
    })()`)
    await sleep(300)
    await js('document.querySelector(".btn.primary").click()')
    await waitFor('vídeo começou', '!!document.querySelector(".running")', 30)
    await waitFor('prévia do vídeo', '!!document.querySelector(".running .preview")', 600)
    await sleep(3000)
    await shot('24-video-gerando')
    await waitFor('vídeo pronto', '!!document.querySelector(".result video") || !!document.querySelector(".error")', 1500)
    await waitFor('player carregou o vídeo', 'document.querySelector(".result video")?.readyState >= 2', 30)
    await sleep(2500)
    console.log('vídeo gerado:', await js('document.querySelector(".error")?.innerText ?? document.querySelector(".caption-meta").innerText'), '| duração do arquivo:', await js('document.querySelector(".result video")?.duration?.toFixed(2)'))
    await shot('23-video-resultado')
    // E o contrário: o vídeo fica na aba Vídeo; a aba Imagem não mostra vídeo.
    await js('document.querySelectorAll(".top .tabs button")[0].click()')
    await sleep(500)
    if (await js('!!document.querySelector(".result video")')) throw new Error('O vídeo apareceu na aba Imagem.')
    await js('document.querySelectorAll(".top .tabs button")[1].click()')
    await sleep(500)
    if (!(await js('!!document.querySelector(".result video")'))) throw new Error('A aba Vídeo perdeu o vídeo gerado.')
    console.log('resultado por aba: imagem e vídeo cada um na sua')

    // LTX 2.3 pelo seletor "Modelo de vídeo": abre no mesmo painel e, se estiver baixado, gera 2 s com som.
    const set = (selector, proto, value, event) => js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) throw new Error('Controle sumiu: ' + ${JSON.stringify(selector)})
      Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('${event}', { bubbles: true }))
    })()`)
    await set('select[aria-label="Modelo de vídeo"]', 'HTMLSelectElement', 'video_ltx2_3_t2v', 'change')
    await waitFor('LTX aberto', 'document.querySelector(".app-head b")?.innerText.includes("LTX-2.3") || !!document.querySelector(".error")', 30)
    await sleep(800)
    console.log('LTX:', await js('document.querySelector(".app-head").innerText.replace(/\\n/g, " | ")'))
    if (await js('!document.querySelector(".app-missing")')) {
      await set('.panel input[type=range]', 'HTMLInputElement', '2', 'input')
      const beforeLtx = await js('document.querySelector(".result video")?.src ?? ""')
      await generate('um cachorro correndo na praia ao pôr do sol, com barulho de ondas')
      await waitFor('vídeo do LTX', `(document.querySelector(".result video")?.src ?? ${JSON.stringify(beforeLtx)}) !== ${JSON.stringify(beforeLtx)} || !!document.querySelector(".error")`, 900)
      if (await js('!!document.querySelector(".error")')) throw new Error('Gerar com o LTX falhou: ' + (await js('document.querySelector(".error").innerText')))
      await waitFor('player carregou o LTX', 'document.querySelector(".result video")?.readyState >= 2', 30)
      await sleep(1500)
      console.log('LTX gerado:', await js('document.querySelector(".caption-meta").innerText'), '| duração do arquivo:', await js('document.querySelector(".result video").duration.toFixed(2)'))
    }
    await shot('49-ltx')
    await js('[...document.querySelectorAll(".app-links button")].find(b => b.innerText === "Fechar fluxo").click()')
    await sleep(400)
  }
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await sleep(400)

  // Modo App: "Usar" no Z-Image Turbo Int8 (baixado) cai na aba Imagem com os controles dele e gera.
  const useTemplate = async title => {
    await nav('Fluxos prontos')
    await waitFor('galeria', 'document.querySelectorAll(".tpl").length > 100', 60)
    await js(`(() => {
      // Pronto para usar fica na vitrine do topo; o resto, na grade.
      const feature = [...document.querySelectorAll('.tpl-featured .feature')].find(f => f.querySelector('b')?.innerText.startsWith(${JSON.stringify(title)}))
      if (feature) return feature.click()
      const card = [...document.querySelectorAll('.tpl')].find(c => c.querySelector('h2')?.innerText.startsWith(${JSON.stringify(title)}))
      if (!card) throw new Error('Fluxo pronto sumiu da galeria: ${title}')
      ;[...card.querySelectorAll('.btn')].find(b => b.innerText === 'Usar').click()
    })()`)
    await waitFor('Modo App aberto', `document.querySelector('.app-head b')?.innerText.startsWith(${JSON.stringify(title)})`, 30)
    await sleep(600)
  }
  await useTemplate('Z-Image-Turbo Int8')
  // Fluxo recém-aberto: o palco mostra a capa dele, não o resultado do modelo anterior.
  const cover = await js('document.querySelector(".hero.cover h2")?.innerText ?? ""')
  console.log('capa do fluxo:', cover)
  if (!cover.startsWith('Z-Image-Turbo Int8')) throw new Error('O modo simples deveria abrir com a capa do fluxo no palco.')
  await shot('43-capa-do-fluxo')
  console.log('modo app:', await js('document.querySelector(".app-head b").innerText'), '| aba:', await js('document.querySelector(".app > .top .tabs button[aria-selected=true]")?.innerText'), '| controles:', await js('[...document.querySelectorAll(".panel .field > span, .panel .field legend")].map(e => e.innerText.split("\\n")[0]).join(", ")'))
  const beforeApp = await generate('a red fox sitting in fresh snow, soft morning light, wildlife photo')
  await waitFor('imagem do Modo App', `!!document.querySelector(".result img") && document.querySelector(".result img").src !== ${JSON.stringify(beforeApp)} || !!document.querySelector(".error")`, 600)
  await sleep(1200)
  console.log('gerado no Modo App:', await js('document.querySelector(".error")?.innerText ?? document.querySelector(".caption-meta").innerText'))
  if (await js('!!document.querySelector(".error")')) throw new Error('Gerar no Modo App falhou.')
  await shot('35-modo-app')
  // "Usar como referência" com um fluxo de imagem aberto: o fluxo fecha e a foto vai para as Referências (senão o painel fica escondido).
  await clickResult('Usar como referência')
  await waitFor('fluxo fechado e foto nas Referências', '!document.querySelector(".app-head") && document.querySelectorAll(".panel .refs li").length === 1', 10)
  // "Usar configurações" de um resultado sem referências tira as fotos: senão o próximo Gerar sairia do Klein com elas.
  await clickResult('Usar ajustes')
  await waitFor('fluxo de volta', '!!document.querySelector(".app-head")', 10)
  await js('[...document.querySelectorAll(".app-links button")].find(b => b.innerText === "Fechar fluxo").click()')
  await waitFor('Referências vazias depois de Usar configurações', '!document.querySelector(".app-head") && !!document.querySelector(".panel .refs-field") && !document.querySelector(".panel .refs")', 10)
  console.log('referências: Usar como referência fecha o fluxo; Usar configurações tira as fotos')
  // Fluxo com modelos faltando: aviso único com total, cabe na placa e Baixar tudo (nada é baixado aqui).
  // Qual falta depende do PC: o primeiro fluxo de imagem do modo simples com arquivo faltando (o Klein do Editar já está aqui).
  const semModelo = await js('window.api.templates().then(l => l.find(t => t.app === "image" && t.models.some(m => !m.installed))?.title ?? null)')
  if (!semModelo) throw new Error('A prova precisa de um fluxo de imagem com modelo faltando.')
  await useTemplate(semModelo)
  await waitFor('aviso de modelos faltando', '!!document.querySelector(".app-missing") && [...document.querySelectorAll(".app-missing .btn")].some(b => b.innerText.includes("Baixar tudo"))', 10)
  console.log('modelos faltando:', await js('document.querySelector(".app-missing").innerText.replace(/\\n/g, " · ")'), '| Gerar habilitado:', await js('!document.querySelector(".composer .btn.primary").disabled'))
  await shot('36-baixar-tudo')
  await js('[...document.querySelectorAll(".app-links button")].find(b => b.innerText === "Fechar fluxo").click()')
  await sleep(400)

  // Modelos: tudo no disco por categoria, com quem fez, selos, tamanho e cabe na placa; remover um arquivo de teste (nenhum modelo de verdade).
  await nav('Modelos')
  await waitFor('página Modelos', '/Modelos/.test(document.querySelector(".page > header h1")?.innerText ?? "") && document.querySelectorAll(".model-row").length > 0', 30)
  await sleep(800)
  console.log('modelos:', await js('document.querySelector(".page > header span").innerText'), '| grupos:', await js('[...document.querySelectorAll(".model-group h2")].map(h => h.innerText).join(", ")'))
  await shot('09-modelos')
  // Nome amigável em cima, arquivo embaixo, "Usado por"; remover avisa quais fluxos prontos param.
  const names = await js(`(() => {
    // Só os arquivos no disco ("Para baixar" lista o que ainda não tem arquivo).
    const rows = [...document.querySelectorAll('.model-group')].filter(g => g.querySelector('h2')?.innerText !== 'Para baixar').flatMap(g => [...g.querySelectorAll('.model-row')])
    const z = rows.find(r => r.querySelector('.model-title b')?.innerText === 'Z-Image-Turbo Int8')
    return { comArquivo: rows.filter(r => r.querySelector('.model-file')).length, linhas: rows.length, usadoPor: rows.filter(r => r.querySelector('.model-used')?.innerText.trim()).length, zImage: !!z, zArquivo: z?.querySelector('.model-file')?.innerText ?? '' }
  })()`)
  console.log('nomes em Modelos:', JSON.stringify(names))
  if (!names.zImage || names.comArquivo !== names.linhas || !names.usadoPor) throw new Error('Modelos deveria mostrar o nome amigável, o arquivo embaixo e "Usado por".')
  // Categorias pelo que o modelo faz, marca de quem fez (o SVG precisa carregar) e selos do nome do arquivo.
  const shelf = await js(`(async () => {
    const groups = [...document.querySelectorAll('.model-group')].map(g => g.getAttribute('aria-label'))
    const z = [...document.querySelectorAll('.model-row')].find(r => r.querySelector('.model-title b')?.innerText === 'Z-Image-Turbo Int8')
    const marks = [...document.querySelectorAll('.model-row .maker i')]
    const urls = [...new Set(marks.map(i => (i.style.maskImage.match(/url\\("?([^")]+)/) ?? [])[1]).filter(Boolean))]
    // A página abre de file://, onde fetch não lê arquivo: confere carregando cada marca como imagem.
    const loaded = await Promise.all(urls.map(u => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0); i.onerror = () => ok(false); i.src = u })))
    return { groups, marks: marks.length, urls: urls.length, loaded: loaded.every(Boolean), zMaker: z?.querySelector('.maker')?.title ?? '', zSeals: [...(z?.querySelectorAll('.seal') ?? [])].map(s => s.innerText) }
  })()`)
  console.log('categorias e marcas:', JSON.stringify(shelf))
  for (const g of ['Criar imagem', 'Ferramentas', 'Componentes']) if (!shelf.groups.includes(g)) throw new Error(`Modelos deveria ter a categoria ${g}.`)
  if (!shelf.marks || !shelf.loaded) throw new Error('As marcas de quem fez os modelos não apareceram ou não carregaram.')
  if (shelf.zMaker !== 'Alibaba Tongyi' || shelf.zSeals.join() !== 'INT8,Turbo') throw new Error('Z-Image deveria ter a marca da Alibaba Tongyi e os selos INT8 e Turbo.')
  // Filtro por categoria e busca.
  await js(`[...document.querySelectorAll('.models-tools .chips button')].find(b => b.innerText.startsWith('Ferramentas')).click()`)
  await waitFor('só Ferramentas', `[...document.querySelectorAll('.model-group')].map(g => g.getAttribute('aria-label')).join() === 'Ferramentas'`, 5)
  await shot('09b-modelos-ferramentas')
  await js(`[...document.querySelectorAll('.models-tools .chips button')].find(b => b.innerText.startsWith('Ferramentas')).click()`)
  await js(`(() => { const i = document.querySelector('.models-tools input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'qwen'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('busca por qwen', `(() => { const r = [...document.querySelectorAll('.model-row')]; return r.length > 0 && r.every(x => /qwen/i.test(x.innerText)) })()`, 5)
  await js(`(() => { const i = document.querySelector('.models-tools input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('lista inteira de volta', `!!document.querySelector('.model-group[aria-label="Criar imagem"]')`, 5)
  // Categoria escolhida sem resultado na busca: o chip continua e a página diz que não achou (antes ficava em branco).
  await js(`[...document.querySelectorAll('.models-tools .chips button')].find(b => b.innerText.startsWith('Editar imagem')).click()`)
  await js(`(() => { const i = document.querySelector('.models-tools input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'juggernaut'); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await waitFor('aviso de nada encontrado', `!document.querySelector('.model-group') && /juggernaut/.test(document.querySelector('.page.models > p.muted')?.innerText ?? '') && [...document.querySelectorAll('.models-tools .chips button')].some(b => b.getAttribute('aria-pressed') === 'true' && b.innerText.startsWith('Editar imagem'))`, 5)
  await js(`(() => { const i = document.querySelector('.models-tools input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  await js(`[...document.querySelectorAll('.models-tools .chips button')].find(b => b.innerText.startsWith('Editar imagem')).click()`)
  await waitFor('lista inteira de volta outra vez', `!!document.querySelector('.model-group[aria-label="Criar imagem"]')`, 5)
  await js(`[...[...document.querySelectorAll('.model-row')].find(r => r.querySelector('.model-title b')?.innerText === 'Z-Image-Turbo Int8').querySelectorAll('.btn')].find(b => b.innerText === 'Remover').click()`)
  await waitFor('confirmação com fluxos afetados', '!!document.querySelector(".model-row .ext-confirm")', 5)
  const warn = await js('document.querySelector(".model-row .ext-confirm p").innerText')
  console.log('aviso ao remover:', warn)
  await shot('45-remover-avisa-fluxos')
  // Só a confirmação: Cancelar (o modelo de verdade fica).
  await js(`[...document.querySelectorAll('.model-row .ext-confirm .btn')].find(b => b.innerText === 'Cancelar').click()`)
  if (!/Param de funcionar: /.test(warn)) throw new Error('Remover deveria dizer quais fluxos baixados param de funcionar.')
  const testFile = 'frames_teste_verify.safetensors'
  if (await js(`[...document.querySelectorAll('.model-row')].some(r => r.innerText.includes('frames_teste_verify'))`)) {
    await js(`[...[...document.querySelectorAll('.model-row')].find(r => r.innerText.includes('frames_teste_verify')).querySelectorAll('.btn')].find(b => b.innerText === 'Remover').click()`)
    await waitFor('confirmação de remover', '!!document.querySelector(".model-row .ext-confirm")', 5)
    await shot('37-remover-modelo')
    await js(`[...document.querySelectorAll('.model-row .ext-confirm .btn')].find(b => b.innerText === 'Excluir arquivo').click()`)
    await waitFor('arquivo de teste removido', `![...document.querySelectorAll('.model-row')].some(r => r.innerText.includes('frames_teste_verify'))`, 20)
    console.log('remover modelo: arquivo de teste', existsSync(path.join(enginePaths(framesHome()).data, 'models', 'vae', testFile)) ? 'AINDA EXISTE' : 'apagado do disco')
  } else throw new Error('O arquivo de teste não apareceu na página Modelos.')
  await nav('Início')
  await sleep(600)
  await shot('00-inicio')

  // Modo Fluxo: editor de nós do próprio Frames, dentro da página.
  await js('document.querySelectorAll(".top .tabs button")[2].click()')
  await waitFor('nós do editor', 'document.querySelectorAll(".react-flow__node").length >= 7', 60)
  // O editor reabre o último fluxo usado; o teste parte sempre do fluxo padrão.
  await js('[...document.querySelectorAll(".flow-bar .btn")].find(b => b.getAttribute("aria-label") === "Fluxo padrão").click()')
  await waitFor('fluxo padrão', 'document.querySelectorAll(".react-flow__node").length === 7', 10)
  // Até 60 s: com a página oculta o navegador desenha devagar (as ligações chegam, só que depois).
  await waitFor('ligações do editor', 'document.querySelectorAll(".react-flow__edge").length >= 9', 60).catch(async err => {
    console.log('diagnóstico:', await js(`JSON.stringify({ visibilidade: window.__vis, nós: document.querySelectorAll('.react-flow__node').length, medidos: [...document.querySelectorAll('.react-flow__node')].filter(n => n.offsetWidth).length, ligaçõesNaTela: document.querySelectorAll('.react-flow__edge').length, ligaçõesSalvas: JSON.parse(localStorage.getItem('frames.flow.tab.' + JSON.parse(localStorage.getItem('frames.flow.tabs') ?? '{}').active) ?? '{}').edges?.length, alças: document.querySelectorAll('.react-flow__handle').length, visível: document.visibilityState, foco: document.hasFocus() })`))
    throw err
  })
  await sleep(800)
  console.log('visibilidade da página até aqui (segundos, estado):', await js('JSON.stringify(window.__vis)'))
  console.log('fluxo:', await js('document.querySelectorAll(".react-flow__node").length'), 'nós,', await js('document.querySelectorAll(".react-flow__edge").length'), 'ligações | texto ComfyUI visível:', await js('/comfyui/i.test(document.body.innerText) ? "sim" : "nenhum"'))
  await shot('07-fluxo')
  // Zoom em %, minimapa e ajustar à tela legível (60% ou mais).
  const zoomText = await js('document.querySelector(".flow-zoom-value")?.innerText ?? "faltou"')
  console.log('zoom:', zoomText, '| minimapa:', await js('!!document.querySelector(".flow-minimap svg")'))
  if (!/^\d+%$/.test(zoomText) || parseInt(zoomText) < 60) throw new Error(`Zoom do editor ausente ou ilegível: ${zoomText}`)
  if (!(await js('!!document.querySelector(".flow-minimap svg")'))) throw new Error('Minimapa do editor sumiu.')
  // Janela mínima: as barras do editor não se sobrepõem nem saem do editor.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  await sleep(600)
  const bars = await js(`(() => {
    const f = document.querySelector('.flow').getBoundingClientRect()
    const [l, r] = [...document.querySelectorAll('.flow-bar')].map(b => b.getBoundingClientRect())
    return { cabe: l.left >= f.left && r.right <= f.right && l.right + 8 <= r.left, esquerda: Math.round(l.right), direita: Math.round(r.left) }
  })()`)
  console.log('barra do editor na janela mínima:', JSON.stringify(bars))
  await shot('41-editor-janela-minima')
  await cdp('Emulation.clearDeviceMetricsOverride')
  if (!bars.cabe) throw new Error('A barra do editor transborda na janela mínima.')
  await sleep(400)
  const overlaps = await js(`(() => {
    const r = [...document.querySelectorAll('.react-flow__node')].map(n => n.getBoundingClientRect())
    let hits = 0
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      const a = r[i], b = r[j]
      if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) hits++
    }
    return hits
  })()`)
  if (overlaps) throw new Error(`${overlaps} pares de nós se sobrepõem no fluxo padrão.`)

  // Busca de nós: abre, filtra, adiciona e confere que o nó entrou no canvas.
  const nodesBefore = await js('document.querySelectorAll(".react-flow__node").length')
  await js('[...document.querySelectorAll(".flow-bar .btn")].find(b => b.getAttribute("aria-label") === "Adicionar nó").click()')
  await waitFor('busca de nós aberta', '!!document.querySelector(".palette input")', 5)
  await js(`(() => {
    const i = document.querySelector('.palette input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'ver imagem')
    i.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await sleep(300)
  await shot('13-busca-nos')
  await js('document.querySelector(".palette li button").click()')
  await waitFor('nó novo no canvas', `document.querySelectorAll(".react-flow__node").length === ${nodesBefore + 1}`, 5)
  console.log('busca: nó adicionado ->', await js('document.querySelector(".react-flow__node.selected header")?.innerText'))
  // Delete apertado e solto, como no teclado (só o "apertar" deixaria a tecla presa para o editor).
  for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
  await sleep(300)

  // Executar: progresso no nó em andamento e a imagem aparece dentro do nó Salvar imagem.
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('nó em execução', '!!document.querySelector(".fnode[data-status=running]")', 120)
  await sleep(4000)
  await shot('14-fluxo-executando')
  await waitFor('imagem no nó de saída', '!!document.querySelector(".fnode[data-output] .fnode-images img")', 300)
  const lastRun = () => js('[...document.querySelectorAll(".flow-queue li")].pop()?.innerText.replace(/\\n/g, " · ") ?? ""')
  await waitFor('execução terminada na fila', '[...document.querySelectorAll(".flow-queue li")].pop()?.dataset.state === "done"', 60)
  await sleep(1200)
  console.log('fluxo executado:', await lastRun())
  await shot('12-fluxo-resultado')
  // Fila: o item diz o começo do texto (não "Sem título") e mostra a miniatura do resultado.
  const queued = await js('(() => { const l = [...document.querySelectorAll(".flow-queue li")].pop(); return { nome: l.querySelector(".flow-queue-name").innerText, miniatura: !!l.querySelector(".flow-queue-thumb img") } })()')
  console.log('item da fila:', JSON.stringify(queued))
  if (queued.nome === 'Sem título' || !queued.miniatura) throw new Error('A fila do editor deveria mostrar o começo do texto e a miniatura.')

  // Editor essencial, com teclado e mouse de verdade.
  const CTRL = 2
  const SHIFT = 8
  const key = async (k, mods = CTRL) => {
    const code = `Key${k.toUpperCase()}`
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), modifiers: mods })
    await sleep(250)
  }
  const mouse = async (type, [x, y], mods = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, modifiers: mods })
  const click = async (p, mods = 0) => {
    await mouse('mousePressed', p, mods)
    await mouse('mouseReleased', p, mods)
    await sleep(200)
  }
  const drag = async (from, to, mods = 0) => {
    await mouse('mousePressed', from, mods)
    for (let i = 1; i <= 15; i++) await mouse('mouseMoved', [from[0] + ((to[0] - from[0]) * i) / 15, from[1] + ((to[1] - from[1]) * i) / 15], mods), await sleep(16)
    await mouse('mouseReleased', to, mods)
    await sleep(300)
  }
  const frames = () => js('document.querySelectorAll(".react-flow__node-frames").length')
  const selected = () => js('document.querySelectorAll(".react-flow__node.selected").length')
  const idOf = t => js(`[...document.querySelectorAll('.react-flow__node-frames')].find(n => n.querySelector('header span')?.innerText === ${JSON.stringify(t)})?.dataset.id ?? ''`)
  const box = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height] : null })()`)
  const centerOf = async sel => {
    const b = await box(sel)
    if (!b) throw new Error(`Sumiu do editor: ${sel}`)
    return [b[0] + b[2] / 2, b[1] + b[3] / 2]
  }
  const pane = async () => {
    const b = await box('.react-flow__pane')
    return [b[0] + 16, b[1] + b[3] - 70]
  }
  const sampler = await idOf('Amostrador')
  if (!sampler) throw new Error('Nó Amostrador não está no fluxo.')
  const n0 = await frames()

  // Copiar, colar e duplicar.
  await click(await centerOf(`.react-flow__node[data-id="${sampler}"] header span`))
  await key('c')
  await mouse('mouseMoved', await pane())
  await key('v')
  await key('d')
  const afterPaste = await frames()
  // Desfazer duas vezes volta ao original; refazer traz um de volta.
  await key('z')
  await key('z')
  const afterUndo = await frames()
  await key('y')
  const afterRedo = await frames()
  await key('z')
  console.log(`copiar/colar/duplicar: ${n0} -> ${afterPaste} | desfazer 2x: ${afterUndo} | refazer: ${afterRedo}`)
  if (afterPaste !== n0 + 2 || afterUndo !== n0 || afterRedo !== n0 + 1) throw new Error('Copiar, colar, duplicar ou desfazer não funcionaram.')

  // Desfazer um arrasto devolve o nó ao lugar.
  const start = await box(`.react-flow__node[data-id="${sampler}"]`)
  const grab = await centerOf(`.react-flow__node[data-id="${sampler}"] header span`)
  await drag(grab, [grab[0] + 160, grab[1] + 90])
  const moved = await box(`.react-flow__node[data-id="${sampler}"]`)
  await key('z')
  const back = await box(`.react-flow__node[data-id="${sampler}"]`)
  console.log('arrastar e desfazer:', Math.round(moved[0] - start[0]), 'px ->', Math.round(back[0] - start[0]), 'px')
  if (Math.abs(moved[0] - start[0]) < 20 || Math.abs(back[0] - start[0]) > 2) throw new Error('Desfazer o arrasto não devolveu o nó.')

  // Seleção: Ctrl+A pega tudo; Shift + arrastar desenha um retângulo.
  await key('a')
  const all = await selected()
  await click(await pane())
  const texts = await js(`[...document.querySelectorAll('.react-flow__node-frames')].filter(n => n.querySelector('header span')?.innerText === 'Texto do prompt').map(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom] })`)
  const x1 = Math.min(...texts.map(t => t[0])) - 12
  const y1 = Math.min(...texts.map(t => t[1])) - 12
  // Segura o Shift no teclado (o editor lê a tecla, como quando a pessoa segura) enquanto arrasta.
  const shift = { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 }
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...shift, modifiers: SHIFT })
  await drag([x1, y1], [x1 + 60, Math.max(...texts.map(t => t[3])) - 20], SHIFT)
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...shift })
  const boxed = await selected()
  console.log(`selecionar tudo: ${all} de ${await frames()} | retângulo com Shift: ${boxed} nós`)
  if (all < n0 || boxed < 2) throw new Error('Seleção múltipla não funcionou.')

  // Agrupar (Ctrl+G) e arrastar o grupo pelo título leva os nós de dentro.
  await key('g')
  await waitFor('grupo criado', '!!document.querySelector(".fgroup")', 5)
  const inside = await js(`[...document.querySelectorAll('.react-flow__node-frames')].find(n => n.querySelector('header span')?.innerText === 'Texto do prompt').dataset.id`)
  const beforeGroup = await box(`.react-flow__node[data-id="${inside}"]`)
  const head = await box('.fgroup-header')
  await drag([head[0] + head[2] - 50, head[1] + head[3] / 2], [head[0] + head[2] + 70, head[1] + head[3] / 2 + 60])
  const afterGroup = await box(`.react-flow__node[data-id="${inside}"]`)
  console.log('grupo arrastado: nó de dentro andou', Math.round(afterGroup[0] - beforeGroup[0]), 'x', Math.round(afterGroup[1] - beforeGroup[1]), 'px')
  if (Math.abs(afterGroup[0] - beforeGroup[0]) < 40) throw new Error('Arrastar o grupo não levou os nós de dentro.')
  await shot('32-grupo')

  // Fila: duas execuções com seeds novas; a segunda espera e é cancelada; a primeira termina.
  const setSeed = n =>
    js(`(() => {
      const i = document.querySelector('.react-flow__node[data-id="${sampler}"] input[aria-label=seed]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${n}')
      i.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  await setSeed(Date.now() % 100000)
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('primeira execução rodando', '[...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "running")', 60)
  await setSeed((Date.now() % 100000) + 7)
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('segunda na fila', '[...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "waiting")', 10)
  await sleep(600)
  console.log('fila:', await js('document.querySelector(".flow-bar .btn.primary").innerText'), '|', await js('[...document.querySelectorAll(".flow-queue li")].map(l => l.innerText.replace(/\\n/g, " ")).join(" / ")'))
  await shot('33-fila')
  await js('[...document.querySelectorAll(".flow-queue li")].find(l => l.dataset.state === "waiting").querySelector(".btn").click()')
  await waitFor('segunda cancelada', '[...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "canceled")', 20)
  await waitFor('primeira pronta', '![...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "running" || l.dataset.state === "waiting")', 300)
  console.log('fila depois:', await js('[...document.querySelectorAll(".flow-queue li")].slice(-2).map(l => l.dataset.state + ": " + l.innerText.replace(/\\n/g, " ")).join(" / ")'))

  // Tempo de cada nó, e o que veio reaproveitado ao executar de novo sem mudar nada.
  const times = await js('[...document.querySelectorAll(".fnode-time")].map(t => t.closest(".fnode").querySelector("header span").innerText + " " + t.innerText).join(" | ")')
  console.log('tempo por nó:', times)
  if (!times) throw new Error('Os nós não mostraram o tempo da execução.')
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('execução reaproveitada', '!![...document.querySelectorAll(".flow-queue li")].pop() && [...document.querySelectorAll(".flow-queue li")].pop().dataset.state === "done" && document.querySelectorAll(".fnode-time[data-cached]").length > 0', 120)
  console.log('reaproveitados:', await js('document.querySelectorAll(".fnode-time[data-cached]").length'), 'nós')

  // Executar até aqui num nó do meio (Decodificar imagem): só o caminho até ele roda e a imagem aparece nele.
  const decode = await idOf('Decodificar imagem')
  await setSeed((Date.now() % 100000) + 13)
  await js(`document.querySelector('.react-flow__node[data-id="${decode}"] .fnode-play').click()`)
  await waitFor('imagem no nó Decodificar', `!!document.querySelector('.react-flow__node[data-id="${decode}"] .fnode-images img')`, 300)
  await sleep(1000)
  console.log('executar até aqui:', await lastRun())
  await shot('34-ate-aqui')

  // Abrir fluxos soltando arquivos no editor: .json do ComfyUI (simples e com subgrafo) e .png gerado pelo Frames.
  const dropText = (name, text) =>
    js(`(() => {
      const dt = new DataTransfer()
      dt.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}, { type: 'application/json' }))
      document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    })()`)
  const note = () => js('document.querySelector(".flow-note")?.innerText ?? ""')
  const templates = path.join(enginePaths(framesHome()).engine, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates')
  if (!existsSync(templates)) throw new Error('Modelos de fluxo do motor não encontrados em ' + templates)
  for (const [file, shotName] of [['image_sdxl_simple.json', '15-abrir-comfy'], ['image_z_image_turbo.json', '16-abrir-subgrafo']]) {
    await dropText(file, readFileSync(path.join(templates, file), 'utf8'))
    await waitFor('fluxo aberto: ' + file, 'document.querySelector(".flow-note")?.innerText.includes("aberto")', 10)
    await sleep(900)
    console.log('abrir', file, '->', await note(), '| nome:', await js('document.querySelector(".flow-name").value'))
    await shot(shotName)
  }

  // Imagem do próprio Frames traz o pedido dentro: abre e executa de novo.
  const last = JSON.parse(readFileSync(path.join(enginePaths(framesHome()).data, 'frames-history.json'), 'utf8'))[0].file
  // A página não pode buscar frames:// (só imagens vêm de lá); os bytes vão do disco direto para o arquivo solto.
  const b64 = readFileSync(path.join(enginePaths(framesHome()).data, 'output', last)).toString('base64')
  await js(`(() => {
    const bytes = Uint8Array.from(atob('${b64}'), c => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], ${JSON.stringify(last)}, { type: 'image/png' }))
    document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })()`)
  await sleep(1500)
  console.log('nota após soltar a imagem:', await note())
  await waitFor('fluxo aberto da imagem', 'document.querySelector(".flow-note")?.innerText.includes("formato de API")', 10)
  console.log('abrir', last, '->', await note())
  await sleep(900)
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('imagem no nó de saída (fluxo da imagem)', '!!document.querySelector(".fnode[data-output] .fnode-images img")', 300)
  await sleep(1200)
  console.log('fluxo da imagem executado:', await lastRun())
  await shot('17-fluxo-da-imagem')
  // Clique em outra tela logo depois de abrir um resultado dos Recentes: a abertura roda só depois da transição e não pode
  // puxar a tela de volta (os dois cliques no mesmo instante, o pior caso).
  await js('document.querySelectorAll(".top .tabs button")[0].click()')
  await waitFor('aba Imagem com Recentes', '!!document.querySelector(".recent .grid button")', 10)
  await sleep(600)
  await js(`(() => {
    const recent = document.querySelector('.recent .grid button')
    const agent = [...document.querySelectorAll('.nav-item')].find(b => b.innerText.trim() === 'Agente')
    if (!recent || !agent) throw new Error('Recentes ou o item Agente da lateral sumiram')
    recent.click()
    agent.click()
  })()`)
  await sleep(1500)
  if (!(await js(`!!document.querySelector('.page.agent')`))) throw new Error('O clique em Agente logo depois de abrir um resultado dos Recentes foi desfeito: a tela voltou para a Imagem.')
  console.log('clique logo depois de abrir um resultado: a tela ficou no Agente')
  console.log('verify: ok')
} catch (err) {
  console.error('verify: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app?.close()
}
