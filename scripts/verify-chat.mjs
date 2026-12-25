// Prova da conversa com o Agente no app real, numa pasta de dados à parte (a do usuário não é tocada):
// 1. foto do PC solta na conversa: entra no Histórico uma vez só, de pé, sem cópia na pasta de resultados; arquivo que não é imagem, não;
// 2. pergunta respondida palavra por palavra, sem marca solta (** ou -) em nenhum momento, e copiada como texto;
// 3. mensagem na vez: escrita enquanto um passo roda, vai sozinha depois; volta ao campo quando a pessoa para, e não vai nunca mais;
// 4. Esc enquanto pensa: "Parado.", sem erro; Ctrl+Enter roda o plano; seta para cima traz o último pedido;
// 5. reescrever uma mensagem e responder de novo trocam o que veio depois, com a imagem que estava aberta;
// 6. rolagem: subir para ler solta o fim, o botão volta; texto começado continua ao trocar de página; reabrindo, tudo no lugar;
// 7. os 8 idiomas na janela mínima, sem nada cortado.
// Uso: npm run verify:chat   (precisa de um modelo de texto do Agente que vê imagem e do Real-ESRGAN no PC)
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-chat`
const kind = engineKind(process.env, real)
const { data, engine: engineLink } = enginePaths(home, kind)
const models = path.join(data, 'models')
const historyFile = path.join(data, 'frames-history.json')
const agentFile = path.join(data, 'frames-agent.json')
const library = path.join(home, 'resultados')
const clean = () => {
  // Só os atalhos: o motor e os modelos de verdade ficam. Se o app atualizou o motor aqui dentro, o atalho virou engine-frames.old.
  for (const link of [engineLink, `${engineLink}.old`, models]) if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
/** @param {unknown} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
const LANGS = ['en', 'pt-BR', 'es', 'fr', 'de', 'ru', 'zh-CN', 'ja']

mkdirSync('.verify', { recursive: true })
clean()
for (const d of ['output', 'input']) mkdirSync(path.join(data, d), { recursive: true })
mkdirSync(library, { recursive: true })
symlinkSync(enginePaths(real, kind).engine, engineLink, 'junction')
symlinkSync(path.join(enginePaths(real, kind).data, 'models'), models, 'junction')
writeFileSync(historyFile, '[]')
process.env.FRAMES_HOME = home
process.env.FRAMES_ENGINE = kind
process.env.FRAMES_LANG = '' // o idioma muda no meio da prova
process.env.FRAMES_TEST_LIBRARY = library
const history = () => JSON.parse(readFileSync(historyFile, 'utf8'))
const photo = readFileSync('src/renderer/assets/styles/casa.jpg').toString('base64')
/** A mesma foto com a marca "deitada" da câmera (EXIF 6): tem de entrar de pé. */
const turned = (() => {
  const jpg = Buffer.from(photo, 'base64')
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0])
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const head = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255])
  return Buffer.concat([jpg.subarray(0, 2), head, body, jpg.subarray(2)]).toString('base64')
})()

/** @type {any} */
let app
const js = (/** @type {string} */ code) => app.js(code)
const waitFor = (/** @type {string} */ what, /** @type {string} */ code, /** @type {number} */ s) => app.waitFor(what, code, s)
const click = (/** @type {string} */ sel) =>
  js(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].pop(); if (!b) throw new Error('Sumiu: ' + ${JSON.stringify(sel)}); if (b.disabled) throw new Error('Desligado: ' + ${JSON.stringify(sel)}); b.click() })()`)
const nav = (/** @type {string} */ name) => js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === ${JSON.stringify(name)}); if (!b) throw new Error('Lateral sem ' + ${JSON.stringify(name)}); b.click() })()`)
const write = (/** @type {string} */ text) =>
  js(`(() => { const t = document.querySelector('.agent-composer textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
const field = () => js(`document.querySelector('.agent-composer textarea').value`)
/** Tecla de verdade, no que estiver com o foco. */
const key = async (/** @type {string} */ k, modifiers = 0) => {
  const code = { Enter: 13, Escape: 27, ArrowUp: 38 }[k]
  const base = { key: k, code: k, windowsVirtualKeyCode: code, modifiers }
  await app.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  await sleep(120)
}
/** Escreve e manda com Enter. */
const say = async (/** @type {string} */ text) => {
  await write(text)
  await sleep(100)
  await key('Enter')
}
const drop = (/** @type {string} */ b64, name = 'IMG_2034.jpg', type = 'image/jpeg') =>
  js(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} }))
    const el = document.querySelector('.page.agent')
    for (const t of ['dragenter', 'dragover', 'drop']) (el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })), await new Promise(r => setTimeout(r, 120)))
  })()`)
const turns = () => js(`[...document.querySelectorAll('.agent-log > li')].map(li => ({ who: li.classList.contains('agent-person') ? 'person' : 'agent', state: li.dataset.state ?? '', queued: li.dataset.queued !== undefined, text: (li.querySelector('p, .agent-reply')?.innerText ?? '').trim(), error: li.querySelector('.agent-error')?.innerText ?? '' }))`)
const IDLE = `!document.querySelector('.agent-halt') && !document.querySelector('.agent-turn[data-state=thinking], .agent-turn[data-state=running], .agent-turn[aria-busy]')`
const answered = async (/** @type {string} */ what, s = 180) => {
  await sleep(300)
  await waitFor(what, IDLE, s)
}
const last = async () => (await turns()).filter((/** @type {any} */ t) => t.who === 'agent').pop()

const setLang = async (/** @type {string} */ lang) => {
  await js(`window.api.setLang(${JSON.stringify(lang)})`)
  await js('location.reload()')
  await sleep(1500)
  await waitFor(`${lang}: app de volta`, `!!document.querySelector('.foot .ready') && document.documentElement.lang === ${JSON.stringify(lang)}`, 60)
}
const open = async () => {
  app = await launch()
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await setLang('pt-BR')
  await nav('Agente')
  await waitFor('página do agente', `!!document.querySelector('.page.agent .agent-composer') && !!document.querySelector('.agent-brain')`, 60)
  // O que a tela copia fica aqui: a prova não mexe na área de transferência de quem roda.
  await js(`navigator.clipboard.writeText = t => window.__noCopy ? Promise.reject(new Error('x')) : (window.__copied = t, Promise.resolve())`)
}

try {
  await open()

  // 1. Foto do PC.
  await drop(Buffer.from('isto não é uma imagem').toString('base64'), 'nota.png', 'image/png')
  await waitFor('aviso de arquivo que não abre', `!!document.querySelector('.toast.alarm')`, 10)
  fail(history().length === 0, 'Arquivo que não é imagem entrou no Histórico.')
  await click('.toast.alarm .btn')
  await drop(photo)
  await waitFor('foto aberta na conversa', `!!document.querySelector('.agent-open img')?.complete && document.querySelector('.agent-open b').innerText === 'IMG_2034'`, 15)
  await drop(photo)
  await sleep(1500)
  let list = history()
  fail(list.length === 1 && list[0].tool === 'photo' && existsSync(path.join(data, 'output', list[0].file)), `A foto deveria entrar uma vez só: ${JSON.stringify(list)}`)
  fail(!list[0].saved && readdirSync(library).length === 0, 'A foto da pessoa ganhou outra cópia na pasta de resultados.')
  const flat = list[0]
  await drop(turned, 'deitada.jpg')
  await waitFor('foto deitada', `document.querySelector('.agent-open b')?.innerText === 'deitada'`, 15)
  list = history()
  fail(list.length === 2 && list[0].width === flat.height && list[0].height === flat.width, `A foto deitada deveria entrar de pé: ${list[0].width}x${list[0].height}`)
  fail(!readFileSync(path.join(data, 'output', list[0].file)).includes('Exif'), 'Os dados da câmera ficaram no arquivo.')
  await drop(photo) // a mesma de antes: volta a ser a aberta
  await waitFor('a primeira de novo', `document.querySelector('.agent-open b')?.innerText === 'IMG_2034'`, 10)

  // 2. Resposta ao vivo.
  await js(`(() => {
    window.__seen = []
    const look = () => { const r = [...document.querySelectorAll('.agent-turn')].pop()?.querySelector('.agent-reply'); if (r) { const t = r.innerText; if (window.__seen.at(-1) !== t) window.__seen.push(t) } window.__raf = requestAnimationFrame(look) }
    look()
  })()`)
  await say('me explica em uma lista o que dá para fazer com esta foto')
  await answered('resposta da pergunta')
  await waitFor('texto inteiro', `!document.querySelector('.agent-reply[data-live]')`, 10)
  const seen = await js(`(cancelAnimationFrame(window.__raf), window.__seen)`)
  const answer = await last()
  fail(answer.text.length > 60 && !answer.error, `Resposta curta demais: ${JSON.stringify(answer)}`)
  fail(seen.length > 8, `A resposta deveria chegar aos poucos (${seen.length} momentos).`)
  fail(!seen.some((/** @type {string} */ t) => /\*\*|^\s*[-*]\s/m.test(t)), 'Uma marca de formatação apareceu na tela.')
  const jump = Math.max(...seen.map((/** @type {string} */ t, /** @type {number} */ i) => (i ? t.length - seen[i - 1].length : t.length)))
  console.log(`resposta: ${answer.text.length} letras em ${seen.length} momentos, maior salto ${jump}`)
  fail(await js(`getComputedStyle(document.querySelector('.agent-reply ul')).listStyleType === 'disc'`), 'A lista pedida deveria ter marcadores.')
  await app.shot('200-chat-resposta')
  fail(history().length === 2, 'Uma pergunta não deveria gerar nada.')
  await click('.agent-turn [data-act=copy]')
  const copied = await js('window.__copied')
  fail(copied?.length > 60 && !/\*\*/.test(copied), `Copiado errado: ${copied}`)
  await waitFor('visto de copiado', `!!document.querySelector('.agent-act[data-done]')`, 2)
  await js('window.__noCopy = true')
  await sleep(1800)
  await click('.agent-turn [data-act=copy]')
  await waitFor('aviso de cópia que falhou', `!!document.querySelector('.toast.alarm')`, 5)
  await click('.toast.alarm .btn')
  await js('window.__noCopy = false')

  // Seta para cima no campo vazio.
  await js(`document.querySelector('.agent-composer textarea').focus()`)
  await key('ArrowUp')
  fail((await field()) === 'me explica em uma lista o que dá para fazer com esta foto', `Seta para cima: ${await field()}`)

  // 4. Esc enquanto pensa.
  await say('faz um relatório comprido sobre cada detalhe desta foto')
  await waitFor('pensando', `!!document.querySelector('.agent-turn[data-state=thinking]')`, 5)
  await key('Escape')
  await answered('parou', 30)
  let t = await last()
  fail(t.state === 'stopped' && !t.error, `Parar não é erro: ${JSON.stringify(t)}`)

  // 3. Na vez, e Ctrl+Enter.
  await say('amplia 2x')
  await answered('plano de ampliar')
  t = await last()
  fail(t.state === 'ready', `Deveria esperar o clique: ${JSON.stringify(t)}`)
  await app.shot('201-chat-plano')
  // Na vez com o plano esperando não existe (mandar agora é outro pedido); o plano roda no Ctrl+Enter.
  await js(`document.querySelector('.agent-composer textarea').focus()`)
  await key('Enter', 2)
  await waitFor('rodando pelo Ctrl+Enter', `!!document.querySelector('.agent-turn[data-state=running]')`, 5)
  await say('que cores tem esta foto?')
  await say('outra coisa que não vai')
  let now = await turns()
  fail(now.filter((/** @type {any} */ x) => x.queued).length === 2 && (await field()) === '', `Duas mensagens deveriam ficar na vez: ${JSON.stringify(now.slice(-3))}`)
  await app.shot('202-chat-na-vez')
  await click('.agent-person[data-queued] [data-act=drop]')
  await sleep(200)
  await waitFor('a da vez foi sozinha', `[...document.querySelectorAll('.agent-person')].pop().innerText.includes('que cores') && !document.querySelector('.agent-person[data-queued]')`, 240)
  await answered('resposta da que estava na vez')
  now = await turns()
  fail(now.at(-2).text === 'que cores tem esta foto?' && now.at(-1).who === 'agent' && now.at(-1).text && !now.some((/** @type {any} */ x) => x.text.includes('não vai')), `Ordem errada: ${JSON.stringify(now.slice(-3))}`)
  list = history()
  fail(list[0].tool === 'upscale' && list[0].width === flat.width * 2, 'A foto deveria ter sido ampliada 2x.')
  fail(await js(`!!document.querySelector('.agent-worklog, .agent-tools')`), 'O registro do que ele fez sumiu.')

  // Responder de novo: troca a resposta, sem somar mensagem.
  const count = now.length
  await click('.agent-turn [data-act=redo]')
  await answered('resposta refeita')
  now = await turns()
  fail(now.length === count && now.at(-2).text === 'que cores tem esta foto?', `Responder de novo somou mensagem: ${count} -> ${now.length}`)

  // Parar com uma na vez: ela volta ao campo e nada mais anda.
  await say('amplia 2x')
  await answered('outro plano')
  await click('.agent-actions .btn.primary')
  await waitFor('rodando', `!!document.querySelector('.agent-turn[data-state=running]')`, 5)
  await say('e depois tira o fundo')
  await key('Escape')
  await answered('parado', 60)
  fail((await last()).state === 'stopped', `Esc deveria parar: ${JSON.stringify(await last())}`)
  fail((await field()) === 'e depois tira o fundo', `A da vez deveria voltar ao campo: ${await field()}`)
  let before = (await turns()).length
  await sleep(4000)
  fail((await turns()).length === before && history().length === list.length, 'Depois de parar, alguma coisa continuou sozinha.')

  // Mensagens compridas na vez: ao parar, voltam inteiras, e passar do limite avisa em vez de cortar.
  await write('')
  await say('amplia 2x')
  await answered('mais um plano')
  await click('.agent-actions .btn.primary')
  await waitFor('rodando', `!!document.querySelector('.agent-turn[data-state=running]')`, 5)
  for (const c of ['a', 'b']) await say(`${`${c} `.repeat(700)}fim-${c}`)
  await key('Escape')
  await answered('parado de novo', 60)
  const whole = await field()
  fail(whole.includes('fim-a') && whole.includes('fim-b') && whole.length > 2700, `Texto da vez perdido: ${whole.length} letras`)
  await js(`document.querySelector('.agent-composer textarea').focus()`)
  const kept = (await turns()).length
  await key('Enter')
  await waitFor('aviso do limite', `!!document.querySelector('.toast.alarm')`, 5)
  fail((await field()) === whole && (await turns()).length === kept, 'O pedido comprido demais foi mandado ou sumiu.')
  await click('.toast.alarm .btn')
  await write('')
  before = (await turns()).length

  // 5. Reescrever a primeira mensagem: desistir não muda nada; mandar troca tudo o que veio depois.
  await write('')
  await click('.agent-person:first-child [data-act=edit]')
  fail((await field()).startsWith('me explica'), 'A mensagem deveria voltar ao campo.')
  await waitFor('imagem daquele pedido', `document.querySelector('.agent-open b')?.innerText === 'IMG_2034'`, 5)
  await app.shot('203-chat-reescrever')
  await key('Escape')
  fail((await field()) === '' && (await turns()).length === before && !(await js(`!!document.querySelector('.agent-editing')`)), 'Desistir de reescrever deveria deixar tudo como estava.')

  // 6. Rolagem, com a conversa comprida.
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1100, height: 560, deviceScaleFactor: 1, mobile: false })
  await sleep(600)
  await js(`document.querySelector('.agent-log').scrollTo({ top: 0, behavior: 'instant' })`)
  await waitFor('botão de voltar ao fim', `!!document.querySelector('.agent-end')`, 5)
  await sleep(500)
  fail(await js(`document.querySelector('.agent-log').scrollTop < 5`), 'A conversa puxou para baixo quem estava lendo.')
  await click('.agent-end')
  await waitFor('no fim', `(() => { const l = document.querySelector('.agent-log'); return l.scrollHeight - l.scrollTop - l.clientHeight < 4 && !document.querySelector('.agent-end') })()`, 5)
  await app.cdp('Emulation.clearDeviceMetricsOverride')

  await click('.agent-person:first-child [data-act=edit]')
  await say('em uma frase: o que é isto?')
  await answered('resposta da reescrita')
  now = await turns()
  fail(!(await js(`!!document.querySelector('.agent-turn .agent-reply :is(ul, ol)')`)), `Pediu uma frase e veio uma lista: ${now[1].text}`)
  fail(now.length === 2 && now[0].text === 'em uma frase: o que é isto?' && now[1].text, `A conversa deveria recomeçar dali: ${JSON.stringify(now)}`)
  fail(history().length === list.length, 'Reescrever apagou imagem do Histórico.')

  // Texto começado, e a conversa ao reabrir.
  await write('rascunho que fica')
  await nav('Histórico')
  await sleep(600)
  await app.shot('204-chat-historico')
  fail(await js(`document.body.innerText.includes('IMG_2034') || !!document.querySelector('.gallery, .grid')`), 'O Histórico não abriu.')
  await nav('Agente')
  await sleep(400)
  fail((await field()) === 'rascunho que fica', 'O texto começado sumiu ao trocar de página.')
  await sleep(1500)
  const saved = JSON.parse(readFileSync(agentFile, 'utf8')).chats[0].turns
  fail(saved.length === 2 && !saved.some((/** @type {any} */ x) => x.state === 'queued'), `Conversa gravada errada: ${JSON.stringify(saved.map((/** @type {any} */ x) => x.state))}`)
  app.close()
  await sleep(5000)
  await open()
  await waitFor('conversa de volta', `document.querySelectorAll('.agent-log > li').length === 2`, 15)
  fail(!(await js(`!!document.querySelector('.agent-reply[data-live]')`)), 'Resposta antiga não deveria se escrever de novo.')

  // 7. Os 8 idiomas na janela mínima, com um plano esperando, uma mensagem sendo reescrita e o menu Anexar.
  await say('amplia 2x')
  await answered('plano para os idiomas')
  await click('.agent-person:first-child [data-act=edit]')
  await app.cdp('Emulation.setDeviceMetricsOverride', { width: 1120, height: 700, deviceScaleFactor: 1, mobile: false })
  for (const lang of LANGS) {
    await setLang(lang)
    await js(`document.querySelector('.nav-item:has([data-icon=agent])').click()`)
    await waitFor(`${lang}: conversa`, `document.querySelectorAll('.agent-log > li').length >= 2`, 15)
    await click('.agent-person:first-child [data-act=edit]')
    await sleep(500)
    const cut = await js(`(() => {
      const out = []
      for (const el of document.querySelectorAll('.page.agent button, .page.agent small, .page.agent .agent-editing span, .page.agent .agent-worklog summary')) {
        const r = el.getBoundingClientRect()
        if (!r.width || el.closest('[popover]') || el.matches('.agent-step small, .agent-open *')) continue
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') out.push('cortado: ' + el.innerText.slice(0, 40))
        if (r.right > innerWidth + 1 || r.left < 0) out.push('fora: ' + el.innerText.slice(0, 40))
        if (el.matches('.btn, .agent-ctl') && el.innerText.trim() && r.height > 46) out.push('duas linhas: ' + el.innerText.slice(0, 40))
      }
      if (document.documentElement.scrollWidth > innerWidth) out.push('a página rola de lado')
      return out
    })()`)
    fail(!cut.length, `${lang}: ${cut.join(' | ')}`)
    await app.shot(`205-chat-${lang}`)
  }
  // 8. Com movimento reduzido, o avatar não se anima, mas a cara acompanha o que aconteceu: não fica pensando depois da resposta.
  await app.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await js(`(() => { window.caras = []; window.vigia = setInterval(() => { const c = [...document.querySelectorAll('.cue-face')].pop()?.dataset.face; if (c && caras.at(-1) !== c) caras.push(c) }, 30) })()`)
  await say('que cores tem esta foto?')
  await answered('resposta com movimento reduzido')
  await sleep(4500)
  const faces = await js('(clearInterval(vigia), caras)')
  fail(faces.includes('thinking') && faces.at(-1) !== 'thinking', `Com movimento reduzido, o avatar ficou preso: ${faces.join(', ')}`)
  console.log(`movimento reduzido: ${faces.join(' > ')}`)
  console.log('APROVADO: conversa do Agente.')
} catch (err) {
  await app?.shot('209-chat-falhou').catch(() => {})
  throw err
} finally {
  app?.close()
  await sleep(4000)
  clean()
}
