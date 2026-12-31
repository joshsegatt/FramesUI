// O que se bate no desenho: texto em cima de texto, texto escondido atrás de outra peça, texto cortado sem reticências, botão em cima de
// botão e qualquer coisa embaixo dos botões da janela. Roda dentro da página, no que está à vista agora; quem chama rola e muda de tela.
// Usado pelo verify:pages no app real, que antes planta um defeito de cada tipo e exige que ele apareça.

/** @returns {string[]} */
function scan() {
  const W = innerWidth
  const H = innerHeight
  /** @type {string[]} */
  const out = []
  const root = document.querySelector('dialog[open]:modal') ?? document.body
  // Quem não recebe o mouse também cobre: o véu e as palavras do Início têm pointer-events desligado.
  const style = document.createElement('style')
  style.textContent = '*{pointer-events:auto!important}'
  document.head.append(style)
  const name = (/** @type {Element} */ e) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`
  /** @param {Element | null} e */
  const see = e => {
    if (!e?.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) return false
    for (; e; e = e.parentElement) {
      const s = getComputedStyle(e)
      if (Number(s.opacity) < 0.05 || s.visibility === 'hidden' || s.display === 'none' || (s.clipPath !== 'none' && s.position === 'absolute' && /** @type {HTMLElement} */ (e).offsetWidth <= 2)) return false
    }
    return true
  }
  /** A folha em que a peça mora: uma folha aberta por cima da página é desenho, e só se compara com ela mesma. @param {Element} e */
  const sheet = e => {
    /** @type {Element | null} */
    let p = e
    for (; p && p !== document.body; p = p.parentElement) if (p.matches(':popover-open, dialog') || /fixed|sticky/.test(getComputedStyle(p).position)) return p
    return null
  }
  /** Peças empilhadas de propósito: as cartas das vitrines em leque. */
  const FAN = '.studio-reel, .cr-reel, [data-fan]'
  /** O pedaço que sobra depois do corte de cada pai que esconde o que passa. @param {Element} e @param {DOMRect} r */
  const cut = (e, r) => {
    let [l, t, x, b] = [r.left, r.top, r.right, r.bottom]
    // Só o corte de quem não rola é defeito, e só até a primeira peça que rola: o resto se alcança rolando.
    const hard = { l: -Infinity, t: -Infinity, x: Infinity, b: Infinity }
    let scrolls = false
    let dots = false
    let fixed = false
    /** @type {Element | null} */
    let p = e
    for (; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') dots = true
      if (!fixed && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) {
        const q = p.getBoundingClientRect()
        if (/auto|scroll/.test(s.overflowX + s.overflowY) || p.matches('.react-flow, .react-flow *, [data-may-cut]')) scrolls = true
        if (!scrolls) {
          if (s.overflowX !== 'visible') Object.assign(hard, { l: Math.max(hard.l, q.left), x: Math.min(hard.x, q.right) })
          if (s.overflowY !== 'visible') Object.assign(hard, { t: Math.max(hard.t, q.top), b: Math.min(hard.b, q.bottom) })
        }
        if (s.overflowX !== 'visible') [l, x] = [Math.max(l, q.left), Math.min(x, q.right)]
        if (s.overflowY !== 'visible') [t, b] = [Math.max(t, q.top), Math.min(b, q.bottom)]
      }
      if (s.position === 'fixed') fixed = true
      if (s.maskImage !== 'none') scrolls = true
    }
    return { l, t, x, b, hard, scrolls, dots }
  }
  /** @type {{ e: Element, text: string, l: number, t: number, x: number, b: number }[]} */
  const lines = []
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement
    const text = (n.textContent ?? '').trim()
    if (!e || !text || e.closest('script, style, option, svg, .sr-only, [aria-hidden="true"] .sr-only') || !see(e)) continue
    range.selectNodeContents(n)
    const size = Number.parseFloat(getComputedStyle(e).fontSize)
    for (const r of range.getClientRects()) {
      if (r.width < 2 || r.height < 2 || r.bottom < 1 || r.top > H - 1 || r.right < 1 || r.left > W - 1) continue
      const c = cut(e, r)
      // A caixa da linha é mais alta que as letras: mede-se a altura das letras.
      const pad = Math.max(0, (r.height - size * 0.78) / 2)
      const [top, foot] = [r.top + pad, r.bottom - pad]
      const { hard } = c
      if (!c.dots) {
        if (hard.b - top < 2 || foot - hard.t < 2 || hard.x - r.left < 2 || r.right - hard.l < 2) out.push(`linha escondida: "${text.slice(0, 40)}" (${name(e)})`)
        else if (r.right - hard.x > 2 || hard.l - r.left > 2 || foot - hard.b > 3 || hard.t - top > 3) out.push(`cortado: "${text.slice(0, 40)}" (${name(e)})`)
      }
      const [w, h] = [c.x - c.l, Math.min(c.b, foot) - Math.max(c.t, top)]
      if (w < 2 || h < 2) continue
      if (r.right > W + 2 && !c.scrolls) out.push(`passa da janela: "${text.slice(0, 40)}" (${name(e)})`)
      lines.push({ e, text, l: c.l, t: Math.max(c.t, top), x: c.x, b: Math.min(c.b, foot) })
    }
  }
  // Coberto por outra peça: quem está na frente em três pontos da linha tem de ser o próprio texto, um pai ou um filho dele.
  const shown = lines.filter(q => {
    let hid = 0
    /** @type {Element | null} */
    let who = null
    for (const k of [0.08, 0.5, 0.92]) {
      const [px, py] = [q.l + (q.x - q.l) * k, (q.t + q.b) / 2]
      if (px < 0 || py < 0 || px >= W || py >= H) return true
      const top = document.elementFromPoint(px, py)
      if (!top || top.contains(q.e) || q.e.contains(top) || top.closest('label, button, a')?.contains(q.e)) continue
      if (sheet(top) !== sheet(q.e) || (top.closest(FAN) && q.e.closest(FAN))) return false
      const s = getComputedStyle(top)
      const clear = s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && !/^(IMG|VIDEO|TEXTAREA|INPUT|SELECT)$/.test(top.tagName)
      if (clear && !lines.some(o => o.e === top)) continue
      hid++
      who = top
    }
    if (!hid || !who) return true
    // O que rola por baixo do topo é de propósito; o topo ganha um véu.
    if (who.closest('.top') || q.e.closest('.react-flow')) return false
    if (hid > 1) out.push(`atrás de ${name(who)}: "${q.text.slice(0, 40)}" (${name(q.e)})`)
    return hid < 2
  })
  // Com a página rolada, o que passa por baixo do topo é de propósito: ele ganha um véu.
  const rolled = (document.querySelector('main.work')?.scrollTop ?? 0) > 0
  for (let i = 0; i < shown.length; i++)
    for (let j = i + 1; j < shown.length; j++) {
      const [a, b] = [shown[i], shown[j]]
      if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e) || sheet(a.e) !== sheet(b.e) || (rolled && a.e.closest('.top') !== b.e.closest('.top'))) continue
      const [w, h] = [Math.min(a.x, b.x) - Math.max(a.l, b.l), Math.min(a.b, b.b) - Math.max(a.t, b.t)]
      if (w > 1 && h > 2) out.push(`texto em cima de texto: "${a.text.slice(0, 30)}" (${name(a.e)}) e "${b.text.slice(0, 30)}" (${name(b.e)})`)
      // Colados: duas palavras de peças diferentes na mesma linha, sem um espaço entre elas.
      else if (h > 4 && w > -2.5 && a.e.parentElement !== b.e.parentElement && !a.e.closest('kbd, .logo, .brand') && !b.e.closest('kbd')) out.push(`colados: "${a.text.slice(-24)}" (${name(a.e)}) e "${b.text.slice(0, 24)}" (${name(b.e)})`)
    }
  // Botões e campos.
  const keys = [...root.querySelectorAll('button, a[href], input:not([type=file], [type=range]), select, textarea, [role=button], .foot, .pick')].filter(e => see(e) && !e.closest('.react-flow'))
  const boxes = keys.map(e => ({ e, ...cut(e, e.getBoundingClientRect()) })).filter(q => q.x - q.l > 3 && q.b - q.t > 3 && q.b > 0 && q.t < H)
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j]
      if (a.e.contains(b.e) || b.e.contains(a.e) || a.e.closest('.top') !== b.e.closest('.top') || sheet(a.e) !== sheet(b.e) || (a.e.closest(FAN) && b.e.closest(FAN))) continue
      const [w, h] = [Math.min(a.x, b.x) - Math.max(a.l, b.l), Math.min(a.b, b.b) - Math.max(a.t, b.t)]
      if (w < 3 || h < 3) continue
      // Botão sobre um card inteiro clicável, ou o Gerar sobre o campo dele, é desenho; os dois pela metade não.
      const small = Math.min((a.x - a.l) * (a.b - a.t), (b.x - b.l) * (b.b - b.t))
      if ((w * h) / small > 0.95 && small * 3 < Math.max((a.x - a.l) * (a.b - a.t), (b.x - b.l) * (b.b - b.t))) continue
      const [px, py] = [(Math.max(a.l, b.l) + Math.min(a.x, b.x)) / 2, (Math.max(a.t, b.t) + Math.min(a.b, b.b)) / 2]
      const top = document.elementFromPoint(Math.min(W - 1, px), Math.min(H - 1, py))
      if (top && !a.e.contains(top) && !b.e.contains(top)) continue // uma terceira peça cobre as duas ali: uma folha aberta
      out.push(`botões se batem: ${name(a.e)} "${(/** @type {HTMLElement} */ (a.e).innerText ?? '').trim().slice(0, 24)}" e ${name(b.e)} "${(/** @type {HTMLElement} */ (b.e).innerText ?? '').trim().slice(0, 24)}"`)
    }
    // Os botões da janela (minimizar, maximizar, fechar) ficam por cima da página, no canto.
    if (a.t < 56 && a.x > W - 138 && !a.e.closest('main.work') && !sheet(a.e)) out.push(`embaixo dos botões da janela: ${name(a.e)}`)
  }
  style.remove()
  return [...new Set(out)]
}

/** O texto da função, para mandar à página. */
export const SCAN = `(${scan.toString()})()`

/** O miúdo: letra com menos de 12 px, o que se clica com menos de 24 px de altura e texto cortado com reticências sem a dica que o mostra
 * inteiro. Também roda dentro da página, no que está à vista. @returns {string[]} */
function fine() {
  /** @type {string[]} */
  const out = []
  const name = (/** @type {Element} */ e) => `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}`
  const see = (/** @type {Element} */ e) => {
    const r = e.getBoundingClientRect()
    return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && !e.closest('.sr-only, svg, [inert], .react-flow') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  }
  const text = (/** @type {Element} */ e) => (/** @type {HTMLElement} */ (e).innerText || e.getAttribute('aria-label') || '').trim().slice(0, 40)
  for (const e of document.querySelectorAll('body *')) {
    if (!see(e)) continue
    const s = getComputedStyle(e)
    if (Number.parseFloat(s.fontSize) < 12 && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent?.trim())) out.push(`letra de ${Number.parseFloat(s.fontSize)}px: "${text(e)}" (${name(e)})`)
    // Um link no meio de uma frase tem a altura da linha; a caixinha de marcar tem o rótulo inteiro como alvo.
    const target = e.matches('button, summary, select, input[type=range], [role=button]') && s.display !== 'inline'
    if (target && Math.round(e.getBoundingClientRect().height) < 24) out.push(`alvo de ${Math.round(e.getBoundingClientRect().height)}px: "${text(e)}" (${name(e)})`)
    const cut = s.overflowX === 'hidden' && ((s.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1) || (s.webkitLineClamp !== 'none' && e.scrollHeight > e.clientHeight + 2))
    if (cut && !e.matches('input, select') && !e.closest('[title]:not([title=""])') && !e.querySelector('[title]')) out.push(`cortado sem dica: "${text(e)}" (${name(e)})`)
  }
  return [...new Set(out)]
}
export const FINE = `(${fine.toString()})()`

/** Espera o que abre ou fecha acabar (até 5 s: numa máquina lenta 1 não bastava): no meio do caminho, uma gaveta pela metade parece texto cortado. */
export const SETTLE = `Promise.race([Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity).map(a => a.finished)), new Promise(ok => setTimeout(ok, 5000))]).then(() => true)`

/** Um defeito de cada tipo, plantado na página: se algum não aparecer, a medida não vale. */
export const PLANT = `(() => {
  const d = document.createElement('div')
  d.id = 'plantado'
  d.style.cssText = 'position:fixed;inset:80px auto auto 200px;z-index:2147483000;width:600px;height:300px;background:#222;color:#fff;font:16px sans-serif'
  d.innerHTML = '<p style="position:absolute;left:10px;top:10px;margin:0">plantado por baixo</p><p style="position:absolute;left:60px;top:14px;margin:0">plantado por cima</p>'
    + '<p style="position:absolute;left:10px;top:60px;margin:0">plantado coberto</p><i style="position:absolute;left:0;top:50px;width:300px;height:40px;background:#900"></i>'
    + '<p style="position:absolute;left:10px;top:120px;margin:0;width:60px;overflow:hidden;white-space:nowrap">plantado cortado no meio</p>'
    + '<button style="position:absolute;left:10px;top:170px;width:120px;height:30px">plantado um</button><button style="position:absolute;left:90px;top:180px;width:120px;height:30px">plantado dois</button>'
  document.body.append(d)
})()`
export const UNPLANT = `document.querySelector('#plantado').remove()`
export const PLANTED = [/texto em cima de texto: "plantado/, /atrás de i: "plantado coberto/, /cortado: "plantado cortado/, /botões se batem: .*plantado um/]
