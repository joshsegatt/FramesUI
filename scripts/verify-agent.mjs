// Prova do FramesUI Agent no app real: abre o Agente com a imagem do palco, pede em português duas mudanças, confere o plano
// (nada roda antes do clique), roda e confere o histórico (a segunda parte do resultado da primeira), cancela um plano, faz uma
// pergunta fora do que ele faz e pede uma mudança sem imagem aberta. Uso: npm run verify:agent
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, openGenerated, sleep } from './cdp.mjs'

mkdirSync('.verify', { recursive: true })
const historyFile = path.join(enginePaths(framesHome()).data, 'frames-history.json')
const readHistory = () => JSON.parse(readFileSync(historyFile, 'utf8'))
/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}

let app
/** A Wikipédia estava ligada antes da prova (volta a ficar no fim). */
let webBefore = false
try {
  app = await launch()
  const { js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // A prova usa a pasta de dados de verdade: a Wikipédia começa desligada aqui e volta a como estava no fim.
  webBefore = await js('window.api.agentWeb()')
  if (webBefore) await js('window.api.setAgentWeb(false)')
  // Uma imagem gerada no palco: o agente trabalha nela.
  await openGenerated(app)
  await waitFor('imagem no palco', String.raw`/Frames_\d+_\.png$/.test(document.querySelector(".result > img")?.src ?? "")`, 10)
  const opened = await js('decodeURIComponent(document.querySelector(".result > img").src.split("/").pop())')

  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Agente'); if (!b) throw new Error('Item da lateral sumiu: Agente'); b.click() })()`)
  await waitFor('página do agente', `document.querySelector('.page.agent h1')?.textContent === 'Agente'`, 10)
  // A conversa salva volta ao abrir: a prova começa uma nova (e confere que a de antes ficou em Conversas).
  if (await js(`!!document.querySelector('.agent-new:not(:disabled)')`)) {
    await js(`document.querySelector('.agent-new:not(:disabled)').click()`)
    await waitFor('conversa nova', `!!document.querySelector('.agent-empty')`, 5)
    fail(await js(`!!document.querySelector('[popovertarget=agent-chats]')`), 'A conversa de antes deveria ficar em Conversas.')
  }
  await waitFor('imagem em que ele trabalha', `!!document.querySelector('.agent-open img')?.src.endsWith(${JSON.stringify(encodeURIComponent(opened))})`, 5)
  fail((await js(`document.querySelector('.agent-run-menu input[type=radio]:checked')?.value ?? 'sumiu'`)) === 'review', 'Executar sem perguntar deveria começar desligado (Revisar antes de executar marcado).')
  fail(await js(`!!document.querySelector('.agent-empty .agent-suggestions button')`), 'Os pedidos prontos do começo sumiram.')
  const seeing = await js(`!!document.querySelector('.agent-brain svg')`)
  console.log('modelo:', await js(`document.querySelector('.agent-brain')?.innerText ?? ''`), seeing ? '(vê imagens)' : '')
  // A resposta chega escrita ao vivo: um observador marca se o cursor de texto ao vivo apareceu.
  await js(`(() => { window.__live = false; new MutationObserver(() => { if (document.querySelector('.agent-reply[data-live]')) window.__live = true }).observe(document.querySelector('.agent-log'), { subtree: true, childList: true, attributes: true }) })()`)
  await shot('90-agente')

  const ask = async (/** @type {string} */ text) => {
    const turns = await js(`document.querySelectorAll('.agent-turn').length`)
    await js(`(() => {
      const t = document.querySelector('.agent-composer textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)})
      t.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await sleep(200)
    await js(`(() => { const b = document.querySelector('.agent-composer .agent-send'); if (!b || b.disabled) throw new Error('Botão de mandar sumiu ou desligado'); b.click() })()`)
    await waitFor(`resposta a "${text}"`, `document.querySelectorAll('.agent-turn').length === ${turns + 1} && !document.querySelector('.agent-turn[data-state=thinking]')`, 120)
    return js(`(() => { const t = [...document.querySelectorAll('.agent-turn')].pop(); return { reply: t.querySelector('.agent-body > .agent-reply')?.innerText ?? '', activity: [...t.querySelectorAll('.agent-tools li')].map(li => li.dataset.kind + ':' + li.dataset.state), steps: [...t.querySelectorAll('.agent-plan > ol > li b')].map(b => b.innerText), state: t.dataset.state ?? '', error: t.querySelector('.agent-error')?.innerText ?? '' } })()`)
  }

  // Duas mudanças na imagem aberta: o plano aparece e nada roda antes do clique.
  const before = readHistory().length
  const plan = await ask('deixa de noite e depois tira o fundo')
  console.log('plano:', JSON.stringify(plan))
  fail(!plan.error, `O agente falhou: ${plan.error}`)
  fail(plan.state === 'ready', 'O plano deveria esperar o clique.')
  fail(await js('window.__live'), 'A resposta deveria chegar escrita ao vivo.')
  if (seeing) fail(plan.activity.includes('look:done'), `Modelo que vê deveria olhar a imagem aberta: ${plan.activity.join(' ')}`)
  fail(plan.steps.length === 2 && /^Trocar a luz: Noite · a partir da imagem aberta$/.test(plan.steps[0]) && /^Remover fundo · a partir do passo 1$/.test(plan.steps[1]), `Plano errado: ${plan.steps.join(' | ')}`)
  await sleep(1500)
  fail(readHistory().length === before, 'Nada deveria rodar antes de a pessoa confirmar.')
  await shot('91-agente-plano')
  await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-actions .btn.primary').click()`)
  // Sair da página no meio do plano e voltar: o plano segue e a conversa continua a mesma (a página fecha ao sair).
  await waitFor('plano rodando', `[...document.querySelectorAll('.agent-turn')].pop().dataset.state === 'running'`, 30)
  const nav = label => js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === ${JSON.stringify(label)}); if (!b) throw new Error('Item da lateral sumiu: ${label}'); b.click() })()`)
  await nav('Histórico')
  await sleep(2000)
  await nav('Agente')
  await waitFor('conversa de volta', `!!document.querySelector('.agent-turn .agent-plan')`, 10)
  await waitFor('plano rodado', `(() => { const t = [...document.querySelectorAll('.agent-turn')].pop(); return t.dataset.state === 'done' || t.dataset.state === 'error' })()`, 300)
  const error = await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-error')?.innerText ?? ''`)
  fail(!error, `O plano falhou: ${error}`)
  const [cut, night] = readHistory()
  console.log('histórico:', night.tool, night.light?.name, night.file, '->', cut.tool, cut.file)
  fail(readHistory().length === before + 2 && night.tool === 'relight' && night.light?.name === 'night' && cut.tool === 'cutout', 'O histórico deveria ter a luz trocada e depois o recorte.')
  // O recorte partiu da imagem que a luz trocada fez: a original dele é aquela imagem.
  const source = readFileSync(path.join(enginePaths(framesHome()).data, 'output', night.file))
  const input = readFileSync(path.join(enginePaths(framesHome()).data, 'input', cut.startImage))
  fail(source.equals(input), 'Remover fundo deveria partir do resultado do passo 1.')
  fail((await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelectorAll('.agent-results button').length`)) === 2, 'Cada passo deveria mostrar o resultado.')
  await waitFor('agora trabalha no recorte', `!!document.querySelector('.agent-open img')?.src.endsWith(${JSON.stringify(encodeURIComponent(cut.file))})`, 5)
  fail((await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelectorAll('.agent-mark[data-state=done]').length`)) === 2, 'Os dois passos deveriam ficar marcados como prontos.')
  if (seeing) {
    // Com modelo que vê, ele confere o que saiu e diz como ficou.
    await waitFor('conferência do resultado', `!![...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-review[data-ok]')`, 120)
    const review = await js(`(() => { const r = [...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-review'); return { ok: r.dataset.ok, reply: r.querySelector('.agent-reply')?.innerText ?? '', next: [...r.querySelectorAll('.agent-next button')].map(b => b.innerText) } })()`)
    console.log('conferência:', JSON.stringify(review))
    fail(review.reply.length > 0, 'A conferência deveria dizer como ficou.')
  }
  await sleep(800)
  await shot('92-agente-pronto')

  // Edição de uma coisa só: com o SAM 3.1 no PC, o Agente acha a xícara pelo texto e ela vira a pintura (a edição guarda a
  // máscara). Só quando o que está aberto é a xícara da prova e o SAM está baixado.
  const data = enginePaths(framesHome()).data
  const sam = existsSync(path.join(data, 'models', 'checkpoints', 'sam3.1_multiplex_fp16.safetensors'))
  // O pedido sai do que está aberto (a imagem da prova muda): uma coisa só que dá para pintar.
  const things = [[/lighthouse/i, 'deixa o farol vermelho'], [/cup/i, 'deixa a xícara vermelha'], [/fox/i, 'deixa a raposa branca']]
  const thing = things.find(([re]) => re.test(readHistory()[0]?.prompt ?? ''))
  if (sam && thing) {
    const logFile = path.join(data, 'logs', 'frames.log')
    const logStart = readFileSync(logFile, 'utf8').length
    const red = await ask(thing[1])
    console.log('uma coisa só:', JSON.stringify(red))
    fail(red.steps.length === 1 && /^Editar/.test(red.steps[0]), `Deveria ser uma edição: ${red.steps.join(' | ')}`)
    const count = readHistory().length
    await js(`[...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-actions .btn.primary').click()`)
    await waitFor('edição de uma coisa só', `(() => { const t = [...document.querySelectorAll('.agent-turn')].pop(); return t.dataset.state === 'done' || t.dataset.state === 'error' })()`, 300)
    const found = readFileSync(logFile, 'utf8').slice(logStart).match(/Agent: found "([^"]+)" on ([\d.]+)% of the image/)
    console.log('achou:', found?.[0] ?? 'nada no log')
    const made = readHistory()[0]
    fail(readHistory().length === count + 1 && made.tool === 'edit' && !!found && !!made.mask, 'A edição deveria achar a coisa (SAM) e guardar a pintura.')
    // Com modelo que vê, ele confere a edição antes de aceitar outro pedido.
    await waitFor('conferência da edição', `(() => { const t = [...document.querySelectorAll('.agent-turn')].pop(); return !t.querySelector('.agent-review') || !!t.querySelector('.agent-review[data-ok]') })()`, 240)
    await sleep(800)
    await shot('95-agente-uma-coisa')
  } else console.log('uma coisa só: sem o SAM ou sem imagem conhecida aberta, sem a prova')

  // Pergunta sobre a imagem: responde sem passos, olhando para ela.
  if (seeing) {
    const what = await ask('o que tem nessa imagem?')
    console.log('pergunta:', JSON.stringify(what))
    fail(!what.steps.length && what.reply.length > 0 && !what.error, 'Pergunta sobre a imagem: resposta sem passos.')
  }

  // Plano cancelado não roda.
  const beforeFox = readHistory().length
  const fox = await ask('uma raposa na neve, 2 opções')
  console.log('plano:', JSON.stringify(fox))
  fail(fox.steps.length === 1 && /^Gerar 2 imagens/.test(fox.steps[0]), `Plano errado: ${fox.steps.join(' | ')}`)
  await js(`[...[...document.querySelectorAll('.agent-turn')].pop().querySelectorAll('.agent-actions .btn')].find(b => b.innerText.trim() === 'Cancelar').click()`)
  await waitFor('não rodou', `[...document.querySelectorAll('.agent-turn')].pop().querySelector('.agent-note')?.innerText === 'Não executado.'`, 5)
  fail(readHistory().length === beforeFox, 'O plano cancelado não deveria rodar.')

  // Fora do que ele faz: responde sem passos.
  const off = await ask('qual a capital da França?')
  console.log('fora do assunto:', JSON.stringify(off))
  fail(!off.steps.length && off.reply.length > 0 && !off.error, 'Pergunta fora do assunto: resposta sem passos.')

  // Sem imagem aberta, uma mudança: a tela pede para abrir uma.
  await js(`document.querySelector('.agent-open button[aria-label="Parar de usar esta imagem"]').click()`)
  await waitFor('sem imagem aberta', `!document.querySelector('.agent-open')`, 5)
  const none = await ask('amplia 2x')
  console.log('sem imagem:', JSON.stringify(none))
  // Com resultados do pedido anterior na conversa, ampliar o último também é uma leitura certa (como faria o ChatGPT): só não pode
  // inventar uma imagem aberta. O que não pode: passo que parte de "open" ou erro.
  const asked = !none.steps.length && /Abra uma imagem antes/.test(none.reply)
  const usedLast = none.steps.length === 1 && /^Ampliar 2x · a partir do resultado anterior/.test(none.steps[0])
  fail((asked || usedLast) && !none.error, `Sem imagem aberta: pedir para abrir uma, ou ampliar o resultado anterior (veio: ${none.reply} | ${none.steps.join(' | ')}).`)
  await sleep(500)
  await shot('93-agente-conversa')

  // Wikipédia: começa desligada; ligada no botão da caixa de texto, vale nos Ajustes e volta a desligar.
  const web = () => js(`document.querySelector('.agent-web')?.getAttribute('aria-pressed') ?? 'sumiu'`)
  fail((await web()) === 'false', `A consulta à Wikipédia deveria começar desligada (${await web()}).`)
  await js(`document.querySelector('.agent-web').click()`)
  await waitFor('Wikipédia ligada', `document.querySelector('.agent-web')?.getAttribute('aria-pressed') === 'true'`, 5)
  const landmark = await ask('um pôster da Sagrada Família à noite')
  console.log('com Wikipédia:', JSON.stringify(landmark))
  fail(!landmark.error && landmark.steps.length === 1 && /^Gerar/.test(landmark.steps[0]), `Plano errado: ${landmark.steps.join(' | ')}`)
  await shot('94-agente-wikipedia')
  await js(`(() => { const b = [...[...document.querySelectorAll('.agent-turn')].pop().querySelectorAll('.agent-actions .btn')].find(b => b.innerText.trim() === 'Cancelar'); if (!b) throw new Error('Botão sumiu: Cancelar do plano da Wikipédia'); b.click() })()`)
  await js(`document.querySelector('.agent-web').click()`)
  await waitFor('Wikipédia desligada', `document.querySelector('.agent-web')?.getAttribute('aria-pressed') === 'false'`, 5)
  await sleep(300)
  fail((await js(`window.api.agentWeb()`)) === false, 'Desligar a Wikipédia deveria valer nos ajustes.')
  console.log('verify:agent: ok')
} catch (err) {
  console.error('verify:agent: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  if (webBefore) await app?.js('window.api.setAgentWeb(true)').catch(() => {})
  app?.close()
  await sleep(1500)
}
