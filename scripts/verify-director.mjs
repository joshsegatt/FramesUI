// Prova do Modo Diretor no app real: uma ideia em português, 9:16 e 10 s; o roteiro do modelo local (editável: troca a câmera de um
// plano); o elenco (folha de cada personagem e imagem de cada lugar); o storyboard com a conferência contra as folhas; os vídeos de
// cada plano no FastPAN2, ou no Wan 2.2 5B onde ele não está ou não cabe (o plano que continua começa no último quadro do anterior); e o filme montado. Confere o Histórico
// (director e shot em cada entrada, o filme com a soma das durações) e tira os prints de cada etapa. O documento do filme sai da
// lista "Seus projetos" no fim; as imagens e os vídeos ficam no Histórico, como os do Carrossel.
// Precisa do FLUX.2 Klein, do Wan 2.2 5B e de um modelo de texto (e de um que vê, para a conferência). Uso: npm run verify:director [-- --entry] (--entry: só a aba Studio e a entrada, sem gerar nada)
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const { data } = enginePaths(framesHome())
const readHistory = () => JSON.parse(readFileSync(path.join(data, 'frames-history.json'), 'utf8'))
const studioDoc = path.join(data, 'films', 'verify-studio.json')
// Os Elementos da pessoa: a prova salva um e devolve o arquivo como estava.
const elementsFile = path.join(data, 'elements.json')
const elementsBefore = existsSync(elementsFile) ? readFileSync(elementsFile, 'utf8') : null
const restoreElements = () => (elementsBefore === null ? rmSync(elementsFile, { force: true }) : writeFileSync(elementsFile, elementsBefore))
/** O filme que esta prova criou: sai da lista no fim. */
let made = ''
/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  /** O mouse de verdade (CDP) em cima do elemento, para o :hover e o pointerenter; mouseAway tira ele de cima. */
  const hoverOn = async (/** @type {string} */ el) => {
    await js(`${el}.scrollIntoView({ block: 'center' })`)
    const [x, y] = await js(`(() => { const b = ${el}.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] })()`)
    await app.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  }
  const mouseAway = () => app.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  /** Valor num campo controlado pelo React. @param {string} sel @param {string} value @param {'input' | 'change'} [ev] */
  const setValue = (sel, value, ev = 'input') =>
    js(`(() => {
      const el = ${sel}
      if (!el) throw new Error('Campo sumiu: ' + ${JSON.stringify(sel)})
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event(${JSON.stringify(ev)}, { bubbles: true }))
    })()`)
  /**
   * Clica no botão com o texto quando ele está ligado (falha se ele sumiu): o botão da etapa seguinte aparece antes de a conferência
   * do storyboard acabar, desligado, e o clique nele não faz nada. @param {string} scope @param {string} re
   */
  const click = async (scope, re) => {
    await waitFor(`botão ${re} ligado`, `!![...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText) && !b.disabled) || !![...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText)) === false`, 600)
    await js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(scope)})].find(b => ${re}.test(b.innerText)); if (!b) throw new Error('Botão sumiu: ' + ${JSON.stringify(re)}); b.click() })()`)
  }
  const failed = async (/** @type {string} */ what) => {
    if (await js(`!!document.querySelector('.director .error')`)) throw new Error(`${what} falhou: ` + (await js(`document.querySelector('.director .error').innerText`)))
  }

  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // Um projeto montado com o filme pronto mais novo do Histórico (folhas, quadros, vídeos e o filme), para a entrada mostrar "Seus
  // projetos" com a capa e a mesa ter o que mostrar (sai no fim).
  const last = readHistory().find((/** @type {any} */ e) => e.director && /film/.test(e.file))?.director
  if (last) {
    const own = readHistory().filter((/** @type {any} */ e) => e.director === last)
    const at = (/** @type {RegExp} */ ext, /** @type {number} */ k) => own.find((/** @type {any} */ e) => e.shot === k && ext.test(e.file))?.file ?? null
    const shots = [...new Set(own.filter((/** @type {any} */ e) => Number.isInteger(e.shot)).map((/** @type {any} */ e) => e.shot))].sort()
    const sheets = own.filter((/** @type {any} */ e) => !Number.isInteger(e.shot) && /\.png$/.test(e.file))
    const shot = (/** @type {number} */ k) => ({ seconds: 3 + (k % 2), size: k ? 'close' : 'wide', camera: k ? 'push_in' : 'static', place: 'p1', cast: ['c1'], action: `Mara walks toward the glowing door, step ${k + 1}`, beat: `Momento ${k + 1}`, after: k === 0 ? 'continue' : 'cut' })
    mkdirSync(path.join(data, 'films'), { recursive: true })
    writeFileSync(
      studioDoc,
      JSON.stringify({
        id: 'verify-studio',
        idea: 'uma astronauta acha uma porta de luz no deserto',
        format: '9:16',
        seconds: 10,
        at: Date.now(),
        seed: 1,
        plan: { title: 'Prova do Studio', logline: 'Uma astronauta acha uma porta de luz no deserto.', genre: 'scifi', look: 'anamorphic 35mm film, ochre and teal', cast: [{ id: 'c1', name: 'Mara', look: 'a woman in a white spacesuit' }], places: [{ id: 'p1', name: 'Deserto', look: 'sand dunes at sunset' }], shots: shots.map(shot) },
        sheets: { c1: sheets[1]?.file, p1: sheets[0]?.file },
        frames: shots.map(k => at(/\.png$/, k)),
        odd: shots.map(() => null),
        clips: shots.map(k => at(/\.mp4$/, k)),
        film: own.find((/** @type {any} */ e) => /film/.test(e.file))?.file,
      }),
    )
  }
  // O Diretor mora na aba Studio da pílula do topo (contornada): a entrada tem um cartão por studio e só o Cinema abre.
  await js(`(() => { const b = document.querySelector('.top .tabs.mode [role=tab][data-studio]'); if (!b) throw new Error('Aba sumiu: Studio'); b.click() })()`)
  await waitFor('entrada do Studio', `document.querySelectorAll('.studio-cards .studio-card').length === 5`, 10)
  fail(await js(`document.querySelector('.top .tabs.mode [data-studio]').innerText.trim() === 'Estúdio'`), 'A aba deveria se chamar Estúdio.')
  fail(await js(`![...document.querySelectorAll('.side .nav-item')].some(b => /Diretor/.test(b.innerText + b.getAttribute('aria-label')))`), 'O Diretor não deveria estar mais na lateral.')
  fail(await js(`[...document.querySelectorAll('.studio-card')].map(b => b.disabled).join() === 'false,false,false,false,false'`), 'Os cinco studios deveriam abrir.')
  fail(await js(`!document.querySelector('.studio-card .studio-soon')`), 'Nenhum studio deveria dizer Em breve.')
  fail(await js(`[...document.querySelectorAll('.studio-art')].every(a => a.querySelector('video')?.poster || a.querySelector('img')?.complete)`), 'Todo cartão deveria ter a arte parada.')
  await new Promise(r => setTimeout(r, 1200)) // a troca de página termina antes do print
  await shot('118-studio-entrada')
  if (last) fail(await js(`document.querySelector('.studio-projects .studio-cover img')?.complete && /Prova do Studio/.test(document.querySelector('.studio-projects').innerText) && /Filme pronto/.test(document.querySelector('.studio-projects').innerText)`), 'Seus projetos deveria mostrar o projeto com a capa e Filme pronto.')
  // O palco: a vitrine em leque (7 cenas, a do meio na frente) tocando sozinha, o título e a barra de criação do Cinema.
  fail(await js(`document.querySelectorAll('.studio-reel .studio-reel-card').length === 7 && document.querySelectorAll('.studio-reel [data-d="0"]').length === 1`), 'A vitrine deveria ter 7 cenas, uma no meio.')
  fail(await js(`/Leve sua história para a tela/i.test(document.querySelector('.studio-hero h1').textContent) && !!document.querySelector('.studio-stage .studio-composer #studio-idea')`), 'O palco deveria ter o título e a barra de criação.')
  // Nada solto na barra: um número sozinho numa linha é condição do React que imprimiu 0 (a nota do Klein imprimia).
  fail(await js(`!document.querySelector('.studio-stage .studio-composer').innerText.split('\\n').some(l => /^\\d+$/.test(l.trim()))`), 'A barra de criação tem um número solto.')
  await waitFor('vitrine tocando', `(() => { const v = document.querySelector('.studio-reel [data-d="0"] video'); return !v.paused && v.currentTime > 0.3 })()`, 15)
  // Só a do meio toca, como a do Higgsfield (as de lado ficam no primeiro quadro); clicar numa de lado traz ela para o meio, tocando.
  fail(await js(`[...document.querySelectorAll('.studio-reel-card:not([data-d="0"]) video')].every(v => v.paused)`), 'As cenas de lado da vitrine deveriam ficar paradas.')
  const side = await js(`[...document.querySelectorAll('.studio-reel-card')].findIndex(c => c.dataset.d === '1')`)
  await js(`document.querySelectorAll('.studio-reel-card')[${side}].click()`)
  await waitFor('cena de lado no meio, tocando', `(() => { const c = document.querySelectorAll('.studio-reel-card')[${side}]; return c.dataset.d === '0' && !c.querySelector('video').paused && [...document.querySelectorAll('.studio-reel-card:not([data-d="0"]) video')].every(x => x.paused) })()`, 10)
  // Os cartões tocam sozinhos (sem mouse nem foco), todos os que têm vídeo, feito no app.
  await js(`document.querySelector('.studio-cards').scrollIntoView({ block: 'center' })`)
  await waitFor('cartões tocando', `[...document.querySelectorAll('.studio-card video')].length === 5 && [...document.querySelectorAll('.studio-card video')].every(v => !v.paused && v.currentTime > 0.3)`, 20)
  await shot('119-studio-cartoes')
  // Fora da tela, para: a vitrine sai da vista (deslocada para cima) e todos os vídeos dela param; de volta, tocam de novo.
  await js(`document.querySelector('.studio-reel').style.translate = '0 -300vh'`)
  await waitFor('vitrine parada fora da tela', `[...document.querySelectorAll('.studio-reel video')].every(v => v.paused)`, 10)
  await js(`document.querySelector('.studio-reel').style.translate = ''; document.querySelector('.studio-stage').scrollIntoView({ block: 'start' })`)
  await waitFor('vitrine tocando de novo', `!document.querySelector('.studio-reel [data-d="0"] video').paused`, 10)
  // O look: a ficha abre a grade com Automático e os 8 prontos, cada um com o quadro e a faixa de cores tirada dele.
  await js(`[...document.querySelectorAll('.studio-stage .studio-chip')].find(b => /Visual/.test(b.innerText)).click()`)
  await waitFor('grade de looks', `document.querySelector('.studio-picker[open]')?.querySelectorAll('.studio-tile').length === 9 && [...document.querySelectorAll('.studio-picker[open] .studio-tile img')].every(i => i.complete && i.naturalWidth > 0) && [...document.querySelectorAll('.studio-picker[open] .studio-swatches')].filter(s => s.children.length === 7).length === 8`, 10)
  await shot('125-studio-looks')
  await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Noir/.test(b.innerText)).click()`)
  await waitFor('look escolhido', `!document.querySelector('.studio-picker[open]') && /Noir/.test([...document.querySelectorAll('.studio-stage .studio-chip')].find(b => /Visual/.test(b.innerText)).innerText)`, 5)
  await js(`[...document.querySelectorAll('.studio-stage .studio-chip')].find(b => /Visual/.test(b.innerText)).click()`)
  await waitFor('grade de looks de novo', `!!document.querySelector('.studio-picker[open]')`, 5)
  await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Automático/.test(b.innerText)).click()`)
  await waitFor('look automático', `/Automático/.test([...document.querySelectorAll('.studio-stage .studio-chip')].find(b => /Visual/.test(b.innerText)).innerText)`, 5)
  // Foco no cartão do Cinema: o vídeo dele segue tocando.
  await js(`document.querySelector('.studio-card').focus()`)
  await waitFor('vídeo do Cinema tocando', `(() => { const v = document.querySelector('.studio-card video'); return !v.paused && v.currentTime > 0.3 })()`, 15)
  await shot('119-studio-cinema-foco')
  if (process.argv.includes('--entry')) {
    // A mesa do projeto: etapas, elenco, cartões ligados, linha do tempo e o painel; mexer grava no documento.
    if (last) {
      await js(`document.querySelector('.studio-project').click()`)
      await waitFor('mesa', `document.querySelectorAll('.desk-shots > li').length >= 2`, 10)
      const n = Number(await js(`document.querySelectorAll('.desk-shots > li').length`))
      fail(await js(`document.querySelectorAll('.desk-steps li').length === 4 && document.querySelectorAll('.desk-steps li[data-state=done]').length === 4`), 'As 4 etapas deveriam estar feitas.')
      fail(await js(`document.querySelectorAll('.desk-link').length === ${n - 1} && document.querySelector('.desk-link').dataset.after === 'continue'`), 'Os planos deveriam estar ligados, o primeiro continuando.')
      fail(await js(`document.querySelectorAll('.desk-time li').length === ${n} && !!document.querySelector('.desk-panel video.director-film')`), 'A linha do tempo e o filme no painel deveriam aparecer.')
      // Os cartões dos planos tocam sozinhos (sem mouse em cima).
      await waitFor('cartões dos planos tocando', `[...document.querySelectorAll('.desk-card video')].length > 0 && [...document.querySelectorAll('.desk-card video')].every(v => !v.paused)`, 15)
      // A estreia: o filme em tela grande com o título, tocando; fecha no botão.
      await js(`document.querySelector('.studio-premiere-open').click()`)
      await waitFor('estreia tocando', `(() => { const d = document.querySelector('.studio-premiere[open]'); const v = d?.querySelector('video'); return !!v && !v.paused && v.currentTime > 0.3 && /Prova do Studio/i.test(d.querySelector('h2').innerText) })()`, 15)
      await shot('128-studio-estreia')
      await js(`[...document.querySelectorAll('.studio-premiere[open] .btn')].find(b => /Fechar/.test(b.innerText)).click()`)
      await waitFor('estreia fechada e parada', `!document.querySelector('.studio-premiere[open]') && document.querySelector('.studio-premiere video').paused`, 5)
      // O look do filme na mesa: a ficha mostra "Do roteiro" (o look da prova não é um dos prontos).
      fail(await js(`/Do roteiro/.test([...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Visual/.test(b.innerText))?.innerText ?? '')`), 'A ficha do look deveria dizer Do roteiro.')
      await new Promise(r => setTimeout(r, 1200))
      await shot('121-mesa')
      await js(`document.querySelectorAll('.desk-card')[1].click()`)
      await waitFor('painel do plano 2', `document.querySelector('.desk-panel h2')?.innerText === 'Plano 2'`, 5)
      // Enquadramento e câmera em grade: 5 quadros e 10 vídeos da mesma cena, os vídeos tocando enquanto o seletor está aberto.
      await js(`[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Enquadramento/.test(b.innerText)).click()`)
      await waitFor('grade de enquadramentos', `document.querySelector('.studio-picker[open]')?.querySelectorAll('.studio-tile img').length === 5 && [...document.querySelectorAll('.studio-picker[open] .studio-tile img')].every(i => i.complete && i.naturalWidth > 0)`, 10)
      await shot('126-studio-enquadramento')
      await js(`document.querySelector('.studio-picker[open] header .icon-btn').click()`)
      // A ficha da câmera: o quadro parado vira o vídeo do movimento com o mouse em cima e volta ao começo quando ele sai.
      const camChip = `[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Câmera/.test(b.innerText))`
      fail(await js(`!!${camChip}.querySelector('video')?.paused`), 'A ficha da câmera deveria ter o vídeo parado.')
      await hoverOn(camChip)
      await waitFor('ficha da câmera tocando com o mouse', `(() => { const v = ${camChip}.querySelector('video'); return !v.paused && v.currentTime > 0.2 })()`, 8)
      await mouseAway()
      await waitFor('ficha da câmera parada sem o mouse', `(() => { const v = ${camChip}.querySelector('video'); return v.paused && v.currentTime === 0 })()`, 5)
      await js(`[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Câmera/.test(b.innerText)).click()`)
      await waitFor('vídeos de câmera tocando', `(() => { const v = [...document.querySelectorAll('.studio-picker[open] .studio-tile video')]; return v.length === 10 && v.slice(0, 4).every(x => !x.paused && x.currentTime > 0.2) })()`, 20)
      // "Usar" aparece no quadro com o mouse em cima, menos no já escolhido.
      const other = `[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(t => t.getAttribute('aria-pressed') !== 'true')`
      fail(await js(`getComputedStyle(${other}.querySelector('.studio-tile-use')).opacity === '0'`), 'Usar deveria estar escondido sem o mouse.')
      await hoverOn(other)
      await waitFor('Usar no quadro com o mouse', `getComputedStyle(${other}.querySelector('.studio-tile-use')).opacity === '1' && ${other}.querySelector('.studio-tile-use').innerText.trim() === 'Usar'`, 3)
      fail(await js(`!document.querySelector('.studio-picker[open] .studio-tile[aria-pressed="true"] .studio-tile-use')`), 'O quadro escolhido não deveria ter Usar.')
      await shot('127-studio-camera')
      await mouseAway()
      await js(`document.querySelector('.studio-picker[open] header .icon-btn').click()`)
      await waitFor('seletor fechado, vídeos parados', `!document.querySelector('.studio-picker[open]') && !document.querySelector('.studio-picker video')`, 5)
      await shot('122-mesa-plano')
      // Mover para a direita: o plano 2 vira o 3 e o documento grava a ordem nova.
      const before = String(await js(`document.querySelectorAll('.desk-beat')[1].innerText`))
      await js(`document.querySelector('.desk-tools [aria-label="Mover para a direita"]').click()`)
      await waitFor('plano movido', `document.querySelectorAll('.desk-beat')[2].innerText === ${JSON.stringify(before)}`, 5)
      // Arrastar o terceiro cartão para o começo (os mesmos eventos que o mouse manda).
      const third = String(await js(`document.querySelectorAll('.desk-beat')[2].innerText`))
      await js(`(() => {
        const cards = document.querySelectorAll('.desk-card'), slots = document.querySelectorAll('.desk-slot'), data = new DataTransfer()
        cards[2].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }))
        slots[0].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
      })()`)
      await js(`document.querySelectorAll('.desk-slot')[0].dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }))`)
      await waitFor('cartão arrastado', `document.querySelectorAll('.desk-beat')[0].innerText === ${JSON.stringify(third)}`, 5)
      // E de volta, para a ordem conferida abaixo.
      await js(`document.querySelector('.desk-card').click()`)
      await js(`document.querySelector('.desk-tools [aria-label="Mover para a direita"]').click()`)
      await js(`document.querySelectorAll('.desk-card')[1].click()`)
      await js(`document.querySelector('.desk-tools [aria-label="Mover para a direita"]').click()`)
      await waitFor('ordem de volta', `document.querySelectorAll('.desk-beat')[2].innerText === ${JSON.stringify(third)}`, 5)
      // Corte e continuação: a primeira ligação vira corte.
      await js(`document.querySelector('.desk-link').click()`)
      await waitFor('corte', `document.querySelector('.desk-link').dataset.after === 'cut'`, 5)
      await new Promise(r => setTimeout(r, 900))
      const saved = JSON.parse(readFileSync(studioDoc, 'utf8'))
      fail(saved.plan.shots[2].beat === 'Momento 2' && saved.plan.shots[0].after === 'cut' && !saved.film, 'A ordem nova e o corte deveriam ser gravados, sem o filme montado antes.')
      await js(`document.querySelector('.desk-chip').click()`)
      await waitFor('painel do personagem', `document.querySelector('.desk-panel h2')?.innerText === 'Mara'`, 5)
      // A ficha: filme de antes dela mostra os campos vazios; preencher o cabelo grava no filme e tira a folha antiga.
      fail(await js(`document.querySelectorAll('.desk-traits input').length === 9 && document.querySelectorAll('.desk-traits .desk-missing').length === 5`), 'A ficha deveria ter 9 campos, 5 obrigatórios vazios.')
      await setValue(`[...document.querySelectorAll('.desk-traits .field')].find(f => /Cabelo/.test(f.innerText)).querySelector('input')`, 'short black chin-length bob')
      await shot('123-mesa-personagem')
      // Salvar nos Elementos: volta em "Meus elementos" na entrada, e clicar abre o Cinema com ele escolhido.
      await js(`[...document.querySelectorAll('.desk-actions .btn')].find(b => /Salvar nos meus elementos/.test(b.innerText)).click()`)
      await waitFor('elemento salvo', `!![...document.querySelectorAll('.desk-actions .btn')].find(b => /Atualizar nos meus elementos/.test(b.innerText))`, 10)
      const kept = JSON.parse(readFileSync(elementsFile, 'utf8'))[0]
      fail(kept.name === 'Mara' && kept.kind === 'cast' && kept.traits?.hair === 'short black chin-length bob', 'O elemento deveria ser gravado com a ficha.')
      // Trocar o look do filme feito: o clique só escolhe e pede confirmação; Cancelar não muda nada; Trocar refaz tudo, menos a
      // folha da Mara (agora nos Elementos), se ela tiver uma (a ficha mudada acima já tirou); a imagem do lugar sai.
      await new Promise(r => setTimeout(r, 1200)) // a tela grava meio segundo depois da última mudança
      const beforeLook = JSON.parse(readFileSync(studioDoc, 'utf8'))
      await js(`document.querySelector('.desk-total').click()`)
      await js(`[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Visual/.test(b.innerText)).click()`)
      await waitFor('looks na mesa', `document.querySelector('.studio-picker[open]')?.querySelectorAll('.studio-tile').length === 8`, 5)
      await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Noir/.test(b.innerText)).click()`)
      await waitFor('confirmação do look', `/Trocar para Noir/.test(document.querySelector('.studio-picker[open] .studio-picker-confirm')?.innerText ?? '')`, 5)
      await shot('129-studio-trocar-look')
      await js(`[...document.querySelectorAll('.studio-picker-confirm .btn')].find(b => /Cancelar/.test(b.innerText)).click()`)
      await waitFor('confirmação cancelada', `!document.querySelector('.studio-picker-confirm')`, 5)
      fail(JSON.parse(readFileSync(studioDoc, 'utf8')).plan.look === 'anamorphic 35mm film, ochre and teal', 'Cancelar não deveria trocar o look.')
      await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Noir/.test(b.innerText)).click()`)
      await waitFor('confirmação de novo', `!!document.querySelector('.studio-picker-confirm')`, 5)
      await js(`[...document.querySelectorAll('.studio-picker-confirm .btn')].find(b => /Trocar o visual/.test(b.innerText)).click()`)
      await waitFor('look trocado', `!document.querySelector('.studio-picker[open]') && document.querySelectorAll('.desk-steps li[data-state=done]').length === 0`, 5)
      let restyled = null
      for (let i = 0; i < 20 && !/black and white/.test(restyled?.plan.look ?? ''); i++) {
        await new Promise(r => setTimeout(r, 300))
        restyled = JSON.parse(readFileSync(studioDoc, 'utf8'))
      }
      fail(/black and white/.test(restyled?.plan.look ?? ''), 'O look novo deveria ser gravado.')
      fail(restyled.frames.every((/** @type {any} */ f) => f === null) && restyled.clips.every((/** @type {any} */ c) => c === null) && !restyled.film, 'Trocar o look deveria tirar quadros, vídeos e o filme.')
      fail(restyled.sheets.c1 === beforeLook.sheets.c1 && !!beforeLook.sheets.p1 && !restyled.sheets.p1, `A folha da Mara (salva) deveria ficar como estava e a imagem do lugar sair: ${JSON.stringify({ before: beforeLook.sheets, sheets: restyled.sheets, elements: restyled.elements })}`)
      await js(`document.querySelector('.studio-back').click()`)
      await waitFor('volta ao Studio', `!!document.querySelector('.studio-cards')`, 10)
      await waitFor('meus elementos', `/Mara/.test(document.querySelector('.studio-elements')?.innerText ?? '')`, 10)
      await js(`document.querySelector('.studio-elements .studio-project').click()`)
      await waitFor('Cinema com Mara', `!!document.querySelector('.director-start') && /Mara/.test(document.querySelector('.director-start .studio-picked')?.innerText ?? '')`, 10)
      // O "@" na ideia mostra a lista dos elementos.
      await js(`(() => { const t = document.querySelector('#studio-idea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'um filme com @Ma'); t.setSelectionRange(16, 16); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      await waitFor('lista do @', `/Mara/.test(document.querySelector('.studio-mention')?.innerText ?? '')`, 5)
      await shot('124-studio-arroba')
      await js(`document.querySelector('.studio-picked .icon-btn').click()`)
      await js(`document.querySelector('.studio-back').click()`)
      await waitFor('volta ao Studio', `!!document.querySelector('.studio-cards')`, 10)
    }
    await js(`document.querySelector('.studio-card').click()`)
    await waitFor('Cinema', `document.querySelector('.page.director h1')?.textContent === 'Cinema'`, 10)
    await shot('120-studio-cinema')
    await js(`document.querySelector('.studio-back').click()`)
    await waitFor('volta ao Studio', `!!document.querySelector('.studio-cards')`, 10)
    console.log('verify:director --entry: ok')
    rmSync(studioDoc, { force: true })
    restoreElements()
    await app.close()
    process.exit(0)
  }
  await js(`document.querySelector('.studio-card').click()`)
  await waitFor('página do Cinema', `document.querySelector('.page.director h1')?.textContent === 'Cinema'`, 10)
  if (await js(`!document.querySelector('.director-start .studio-composer')`)) throw new Error('O FLUX.2 Klein não está no PC: a prova precisa dele.')

  // 1. A ideia e o roteiro.
  await setValue(`document.querySelector('.director-start .studio-composer textarea')`, 'uma astronauta sozinha encontra uma porta de luz no deserto e atravessa, clima de cinema e mistério')
  await click('.director-start .studio-composer .tabs button', '/Vertical/')
  await click('.director-start .studio-composer .tabs button', '/^10/')
  await shot('110-diretor-ideia')
  await click('.director-start .studio-composer .btn.primary', '/Escrever o roteiro/')
  await waitFor('roteiro', `document.querySelectorAll('.desk-shots > li').length >= 2 || !!document.querySelector('.director .error')`, 240)
  await failed('O roteiro')
  const shots = Number(await js(`document.querySelectorAll('.desk-shots > li').length`))
  const cast = Number(await js(`document.querySelectorAll('.desk-cast > li').length`))
  console.log(`roteiro: ${shots} planos, ${cast} personagens e lugares: ${await js(`document.querySelector('.desk-title h1').textContent`)}`)
  fail(cast >= 1, 'O roteiro deveria ter pelo menos um lugar.')
  // A pessoa troca a câmera do primeiro plano: vale no roteiro gravado.
  await js(`document.querySelector('.desk-card').click()`)
  await js(`[...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Câmera/.test(b.innerText)).click()`)
  await waitFor('seletor de câmera', `document.querySelector('.studio-picker[open]')?.querySelectorAll('.studio-tile').length === 10`, 5)
  await js(`[...document.querySelectorAll('.studio-picker[open] .studio-tile')].find(b => /Aproximar|Push in/.test(b.innerText)).click()`)
  await waitFor('câmera escolhida', `!document.querySelector('.studio-picker[open]') && /Aproximar|Push in/.test([...document.querySelectorAll('.desk-panel .studio-chip')].find(b => /Câmera/.test(b.innerText)).innerText)`, 5)
  await shot('111-diretor-roteiro')
  for (let i = 0; i < 20 && !made; i++) {
    await new Promise(r => setTimeout(r, 300))
    made = String(await js(`(async () => (await window.api.films()).find(f => f.id !== 'verify-studio')?.id ?? '')()`))
  }
  fail(!!made, 'O filme deveria ser gravado em data/films.')
  // A tela grava meio segundo depois da última mudança.
  let camera = ''
  for (let i = 0; i < 20 && camera !== 'push_in'; i++) {
    await new Promise(r => setTimeout(r, 300))
    camera = JSON.parse(readFileSync(path.join(data, 'films', `${made}.json`), 'utf8')).plan.shots[0].camera
  }
  fail(camera === 'push_in', `A câmera trocada deveria ser gravada (está ${camera}).`)

  // 2. O elenco.
  await click('.desk-next', '/Fazer o elenco/')
  await waitFor('elenco', `[...document.querySelectorAll('.desk-cast .desk-avatar')].every(p => p.querySelector('img')) || !!document.querySelector('.director .error')`, 600)
  await failed('O elenco')
  await shot('112-diretor-elenco')

  // 3. O storyboard, com a conferência.
  await click('.desk-next', '/Fazer o storyboard/')
  await waitFor('storyboard', `/Filmar os planos/.test(document.querySelector('.desk-next').innerText) && !document.querySelector('.desk-next').disabled || !!document.querySelector('.director .error')`, 900)
  await failed('O storyboard')
  await shot('113-diretor-storyboard')

  // 4. Os vídeos de cada plano.
  await click('.desk-next', '/Filmar os planos/')
  await waitFor('planos filmados', `/Montar o filme/.test(document.querySelector('.desk-next').innerText) && !document.querySelector('.desk-next').disabled || !!document.querySelector('.director .error')`, 3600)
  await failed('Os vídeos')
  fail(await js(`document.querySelectorAll('.desk-shots video').length === ${shots}`), 'Cada plano deveria mostrar o vídeo dele.')
  await shot('114-diretor-planos')

  // 5. O filme.
  await click('.desk-next', '/Montar o filme/')
  await waitFor('filme', `!!document.querySelector('video.director-film') || !!document.querySelector('.director .error')`, 600)
  await failed('A montagem')
  await js(`(() => { const v = document.querySelector('video.director-film'); v.scrollIntoView({ block: 'center' }); v.currentTime = 1 })()`)
  await new Promise(r => setTimeout(r, 1500))
  await shot('115-diretor-filme')

  // O Histórico: cada etapa com director (e shot nos planos); o filme com a soma das durações.
  const mine = readHistory().filter((/** @type {any} */ e) => e.director === made)
  const clips = mine.filter((/** @type {any} */ e) => e.kind === 'video' && Number.isInteger(e.shot))
  const film = mine.find((/** @type {any} */ e) => e.kind === 'video' && !Number.isInteger(e.shot))
  fail(new Set(clips.map((/** @type {any} */ e) => e.shot)).size === shots, `O Histórico deveria ter um vídeo por plano (tem ${clips.length}).`)
  // Os dois arredondam o tempo do arquivo (o do filme em décimos), então a soma pode diferir em até um décimo.
  fail(!!film && Math.abs(film.duration - clips.filter((/** @type {any} */ e, /** @type {number} */ i, /** @type {any[]} */ a) => a.findIndex(x => x.shot === e.shot) === i).reduce((/** @type {number} */ s, /** @type {any} */ e) => s + e.duration, 0)) <= 0.1, 'O filme deveria entrar no Histórico com a soma das durações dos planos.')
  fail(JSON.stringify(clips[0].graph).includes('Wan22ImageToVideoLatent'), 'Os planos deveriam sair do FastPAN2 ou do Wan 2.2 5B.')
  console.log(`quem filmou: ${[...new Set(clips.map((/** @type {any} */ e) => e.model))].join(', ')}`)
  console.log(`filme: ${film.file}, ${film.duration} s, ${clips.length} vídeos de plano, ${mine.length} entradas no Histórico`)
  console.log('verify:director: ok')
} catch (err) {
  console.error('verify:director: FALHOU -', /** @type {Error} */ (err).message)
  if (app) await app.shot('falha').catch(() => {})
  process.exitCode = 1
} finally {
  rmSync(studioDoc, { force: true })
  restoreElements()
  await app?.close()
  if (made) rmSync(path.join(data, 'films', `${made}.json`), { force: true })
}
