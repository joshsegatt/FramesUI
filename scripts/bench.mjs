// Medição de leveza do editor de nós com fluxo pesado: abre o app de verdade, carrega um fluxo de 315 nós
// e mede abrir, arrastar, dar zoom e digitar. Uso: npm run bench [-- --no-card] (sem a parte que gera)
import { txt2img } from '../src/engine/client.mjs'
import { launch, sleep } from './cdp.mjs'

const COPIES = 45 // 45 x 7 nós = 315

// Fluxo pesado no formato de API: 45 cópias independentes do fluxo de texto para imagem.
const heavy = {}
for (let c = 0; c < COPIES; c++) {
  for (const [id, node] of Object.entries(txt2img({ ckpt: 'modelo.safetensors', prompt: `cena ${c}`, seed: c }))) {
    const inputs = Object.fromEntries(Object.entries(node.inputs).map(([k, v]) => [k, Array.isArray(v) ? [`${c}_${v[0]}`, v[1]] : v]))
    heavy[`${c}_${id}`] = { class_type: node.class_type, inputs }
  }
}

const app = await launch()
try {
  const { cdp, js, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await js('document.querySelectorAll(".top .tabs button")[2].click()')
  await waitFor('editor aberto', '!!document.querySelector(".react-flow__node")', 120)
  // Começa do fluxo padrão (o editor guarda o último fluxo; sem isso a medição de abrir pegaria o pesado já aberto).
  await js('[...document.querySelectorAll(".flow-bar .btn")].find(b => b.getAttribute("aria-label") === "Fluxo padrão").click()')
  await waitFor('fluxo padrão', 'document.querySelectorAll(".react-flow__node-frames").length === 7', 10)
  await sleep(800)

  // Abrir: do soltar o arquivo até todos os nós estarem medidos e desenhados.
  const open = await js(`new Promise((done, fail) => {
    const t0 = performance.now()
    setTimeout(() => fail(new Error('o fluxo pesado não abriu em 30 s: ' + document.querySelectorAll('.react-flow__node').length + ' nós, ' + document.querySelectorAll('.react-flow__edge').length + ' ligações; aviso: ' + (document.querySelector('.flow-note')?.innerText ?? 'nenhum'))), 30000)
    const dt = new DataTransfer()
    dt.items.add(new File([${JSON.stringify(JSON.stringify(heavy))}], 'pesado.json', { type: 'application/json' }))
    document.querySelector('.flow').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    const check = () => {
      const nodes = document.querySelectorAll('.react-flow__node')
      if (nodes.length === ${COPIES * 7} && document.querySelectorAll('.react-flow__edge').length >= ${COPIES * 9}) done(Math.round(performance.now() - t0))
      else requestAnimationFrame(check)
    }
    check()
  })`)
  await sleep(1500)
  // Medições sempre com o fluxo inteiro afastado (10%), como antes do zoom mínimo de 60% no "Ajustar à tela":
  // o número só muda se o código mudar, não porque o enquadramento inicial mudou.
  for (let i = 0; i < 20 && (await js('parseInt(document.querySelector(".flow-zoom-value").innerText)')) > 10; i++) {
    await js('document.querySelector(\'.flow-zoom [aria-label="Afastar"]\').click()')
    await sleep(250)
  }
  console.log('zoom no começo das medições:', await js('document.querySelector(".flow-zoom-value").innerText'))

  // Quadros por segundo e quadro mais lento enquanto algo acontece (eventos reais de mouse e teclado).
  const frames = () =>
    js(`(() => {
      window.__f = []
      let last = performance.now()
      const tick = now => { window.__f.push(now - last); last = now; if (window.__f.length < 100000) window.__r = requestAnimationFrame(tick) }
      window.__r = requestAnimationFrame(tick)
    })()`)
  // fps médio, p95 (95% dos quadros saem neste tempo ou menos), pior quadro e trancos (quadros acima de 50 ms).
  const stop = async () => {
    const f = await js('(() => { cancelAnimationFrame(window.__r); const f = window.__f.slice(1); return f })()')
    const total = f.reduce((a, b) => a + b, 0)
    const sorted = [...f].sort((a, b) => a - b)
    return { fps: Math.round((f.length / total) * 1000), p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]), slowest: Math.round(sorted.at(-1)), janks: f.filter(x => x > 50).length }
  }
  const show = (name, r) => console.log(`${name}: ${r.fps} fps, p95 ${r.p95} ms, pior ${r.slowest} ms, trancos ${r.janks}`)
  // Estilo extra só para experimentar (ex.: BENCH_CSS=".fnode{box-shadow:none}"); vazio na medição normal.
  if (process.env.BENCH_CSS) await js(`(() => { const st = document.createElement('style'); st.textContent = ${JSON.stringify(process.env.BENCH_CSS ?? '')}; document.head.append(st) })()`)

  // Arrastar um nó do meio por 1,5 s.
  const box = await js(`(() => { const n = document.querySelectorAll('.react-flow__node')[150].querySelector('header').getBoundingClientRect(); return [n.x + 20, n.y + 10] })()`)
  await frames()
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: box[0], y: box[1], button: 'left', clickCount: 1 })
  for (let i = 1; i <= 90; i++) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box[0] + i * 3, y: box[1] + Math.sin(i / 8) * 40, button: 'left', buttons: 1 })
    await sleep(16)
  }
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box[0] + 270, y: box[1], button: 'left', clickCount: 1 })
  const drag = await stop()

  // Zoom com a roda do mouse.
  const [cx, cy] = await js(`(() => { const r = document.querySelector('.react-flow__pane').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
  await frames()
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 40; i++) {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: i < 20 ? -60 : 60 })
      await sleep(25)
    }
  }
  const zoom = await stop()

  // Digitar num campo de texto de um nó.
  await js(`document.querySelectorAll('.fnode textarea')[10].focus()`)
  await frames()
  const t0 = Date.now()
  for (const ch of 'a misty forest at dawn, volumetric light') {
    await cdp('Input.dispatchKeyEvent', { type: 'char', text: ch })
    await sleep(15)
  }
  const typing = { ...(await stop()), ms: Date.now() - t0 }

  let busy
  if (!process.argv.includes('--no-card')) {
  // Arrastar enquanto o motor gera: fluxo padrão com seed nova, arrasta durante a execução.
  await js('[...document.querySelectorAll(".flow-bar .btn")].find(b => b.getAttribute("aria-label") === "Fluxo padrão").click()')
  await waitFor('fluxo padrão', 'document.querySelectorAll(".react-flow__node-frames").length === 7', 10)
  await sleep(800)
  await js(`(() => {
    const i = document.querySelector('.fnode input[aria-label=seed]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${Date.now() % 100000}')
    i.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await js('document.querySelector(".flow-bar .btn.primary").click()')
  await waitFor('gerando', '[...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "running") && !!document.querySelector(".fnode[data-status=running]")', 120)
  const g = await js(`(() => { const n = document.querySelectorAll('.react-flow__node-frames')[1].querySelector('header span').getBoundingClientRect(); return [n.x + 20, n.y + 8] })()`)
  await frames()
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: g[0], y: g[1], button: 'left', clickCount: 1 })
  for (let i = 1; i <= 90; i++) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g[0] + i * 2, y: g[1] + Math.sin(i / 8) * 30, button: 'left', buttons: 1 })
    await sleep(16)
  }
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g[0] + 180, y: g[1], button: 'left', clickCount: 1 })
  busy = await stop()
  await waitFor('geração terminada', '![...document.querySelectorAll(".flow-queue li")].some(l => l.dataset.state === "running" || l.dataset.state === "waiting")', 300)
  }

  console.log(`nós: ${COPIES * 7}`)
  console.log(`abrir: ${open} ms`)
  show('arrastar', drag)
  show('zoom (3 rodadas)', zoom)
  show('digitar', typing)
  if (busy) show('arrastar enquanto gera', busy)
} catch (err) {
  console.error('bench: FALHOU -', err.message)
  process.exitCode = 1
} finally {
  app.close()
}
