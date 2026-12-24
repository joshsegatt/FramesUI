// Abre o app real e grava os prints e vídeos da documentação e do README em site/public/media/<idioma>.
// FRAMES_HOME precisa apontar para uma pasta com o motor, os modelos e um histórico apresentável. Uso: node scripts/docs-media.mjs en [cena...]
// Numa pasta vazia, "stock" vem primeiro: gera as imagens que aparecem no Histórico. Sem cena nenhuma, faz todas menos ela.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setLang, tr } from '../src/i18n.mjs'
import { launch, sleep } from './cdp.mjs'

const [lang = 'en', ...only] = process.argv.slice(2)
const out = path.resolve('site', 'public', 'media', lang)
mkdirSync(out, { recursive: true })
process.env.FRAMES_LANG = lang
setLang(lang)

const FOX = lang === 'pt-BR' ? 'uma raposa-vermelha numa floresta com neve, hora dourada, cinematográfico' : 'a red fox in a snowy forest, golden hour, cinematic'
const WAVES = lang === 'pt-BR' ? 'ondas chegando a uma praia de areia preta ao entardecer, câmera avançando devagar, cinematográfico' : 'waves rolling onto a black sand beach at dusk, slow dolly forward, cinematic'
/** O Histórico de uma pasta vazia: a parede de imagens que o guia mostra, com formatos variados. */
const STOCK = [
  ['a humpback whale gliding through golden clouds above a misty mountain valley, cinematic surreal wide shot', '16:9'],
  ['close-up portrait of an old fisherman in a yellow raincoat, rain on his face, harbor lights behind', '4:5'],
  ['a glass of iced coffee on a marble table, hard morning light, long shadows, product photography', '1:1'],
  ['a lone cabin with warm windows under the northern lights, snow, long exposure', '16:9'],
  ['a ceramic teapot shaped like a sleeping cat on a linen cloth, soft window light', '1:1'],
  ['a dancer in a flowing red dress mid jump, black background, dramatic side light', '9:16'],
  ['a vintage orange motorcycle parked in front of a teal garage door, afternoon sun', '16:9'],
  ['macro photo of a green beetle on a wet leaf, water drops, shallow depth of field', '1:1'],
  ['a narrow street in an old town after rain, a cyclist with an umbrella, neon reflections', '4:5'],
  ['an isometric tiny bakery made of paper, pastel colors, soft studio light', '1:1'],
  ['a snow leopard resting on a cliff at sunrise, telephoto lens', '16:9'],
  ['an astronaut sitting on a red velvet armchair in a wheat field, golden hour', '4:5'],
  ['a bowl of ramen with steam rising, dark wooden table, top light, food photography', '16:9'],
  ['a lighthouse on a cliff in a storm, a huge wave breaking, dramatic sky', '9:16'],
]

const app = await launch()
const { js, cdp, waitFor } = app
try {
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  // O tamanho em que a janela abre, com mais pontos: o guia e o README mostram o print em telas densas.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1.5, mobile: false })
  const grab = async (/** @type {number} */ quality) => Buffer.from((await cdp('Page.captureScreenshot', { format: 'jpeg', quality })).data, 'base64')
  const still = async (/** @type {string} */ name) => {
    await mouse(2, 2)
    await sleep(900)
    writeFileSync(path.join(out, `${name}.jpg`), await grab(88))
    console.log(`${name}.jpg`)
  }
  /** Grava a tela enquanto job roda. @param {string} name @param {() => Promise<void>} job */
  const film = async (name, job) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-docs-'))
    const times = []
    let on = true
    const loop = (async () => {
      while (on) {
        const shot = await grab(92)
        writeFileSync(path.join(dir, `${times.length}.jpg`), shot)
        times.push(Date.now())
      }
    })()
    await job()
    on = false
    await loop
    writeFileSync(path.join(dir, 'list.txt'), times.map((t, i) => `file '${i}.jpg'\nduration ${(((times[i + 1] ?? t + 80) - t) / 1000).toFixed(3)}`).join('\n'))
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=24,scale=1280:-2', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, `${name}.mp4`)])
    rmSync(dir, { recursive: true, force: true })
    console.log(`${name}.mp4: ${((times.at(-1) - times[0]) / 1000).toFixed(0)}s, ${times.length} quadros`)
  }
  let at = [700, 400]
  const mouse = (x, y, type = 'mouseMoved', more = {}) => ((at = [x, y]), cdp('Input.dispatchMouseEvent', { type, x, y, ...more }))
  /** Leva o mouse até lá como uma pessoa levaria. */
  const glide = async (x, y, ms = 450) => {
    const [x0, y0] = at
    const start = Date.now()
    for (let t = 0; t < 1; ) {
      t = Math.min(1, (Date.now() - start) / ms)
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      await mouse(x0 + (x - x0) * e, y0 + (y - y0) * e)
      await sleep(12)
    }
  }
  const box = async (/** @type {string} */ find) => {
    const r = await js(`(() => { const e = ${find}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height] })()`)
    if (!r) throw new Error(`Sumiu da tela: ${find}`)
    return r
  }
  const click = async (/** @type {string} */ find) => {
    const [x, y, w, h] = await box(find)
    await glide(x + w / 2, y + h / 2)
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(...at, type, { button: 'left', clickCount: 1 })
    await sleep(250)
  }
  const button = (/** @type {string} */ text, scope = 'button, label.btn') => `[...document.querySelectorAll(${JSON.stringify(scope)})].find(b => b.textContent.trim() === ${JSON.stringify(text)})`
  const write = async (/** @type {string} */ text) => {
    await click('document.querySelector(".composer textarea")')
    await js('document.querySelector(".composer textarea").select()')
    for (const c of text) {
      await cdp('Input.insertText', { text: c })
      await sleep(22)
    }
  }
  /** Item da lateral pelo ícone (home, agent, carousel, templates, history, favorites, models, extensions, settings): a ordem muda, o ícone não. */
  const nav = async (/** @type {string} */ icon) => {
    // Lote, Modelos pagos e Extensões moram no menu Mais.
    if (await js(`!!document.querySelector('#side-more [data-icon=${icon}]')`)) await click(`document.querySelector('[popovertarget=side-more]')`)
    await click(`document.querySelector('.nav-item:has([data-icon=${icon}])')`)
    await sleep(900)
  }
  /** O formato, na ficha do campo do Início. */
  const shape = (/** @type {string} */ key) => js(`(() => { const s = document.querySelector('.composer .pick select'); if (![...s.options].some(o => o.value === '${key}')) throw new Error('Sem o formato ${key}'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${key}'); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  /** Gera uma imagem do texto na aba Imagem e espera ela aparecer. */
  const make = async (/** @type {string} */ text, format = '16:9') => {
    await nav('home')
    const before = await shownSrc()
    await shape(format)
    await write(text)
    await click('document.querySelector(".composer .btn.primary")')
    await result(before)
  }
  const tab = (/** @type {number} */ i) => click(`document.querySelectorAll('.app > .top .tabs button')[${i}]`)
  const model = value => js(`(() => { const s = document.querySelector('.model-card select'); const o = [...s.options].find(o => ${value}.test(o.textContent)); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const shownSrc = () => js('document.querySelector(".result > img, .result > video, .result .compare img")?.src ?? ""')
  const result = async (/** @type {string} */ before, seconds = 300) => {
    await waitFor('resultado', `!document.querySelector('.running') && (document.querySelector('.result > img, .result > video, .result .compare img')?.src ?? '') !== ${JSON.stringify(before)} && !!document.querySelector('.result') || !!document.querySelector('.stage .error')`, seconds)
    const error = await js('document.querySelector(".stage .error")?.innerText')
    if (error) throw new Error(error)
    await sleep(1600)
  }
  /** Abre um resultado pelo começo do texto, pelo Histórico (os Recentes do Início não mostram todos). */
  const open = async (/** @type {string} */ text) => {
    await nav('history')
    // Só o que foi gerado do texto: edições e ampliadas têm o mesmo texto e outro nome de arquivo.
    await js(`[...document.querySelectorAll('.tiles button')].find(b => b.textContent.includes(${JSON.stringify(text)}) && /Frames_\\d/.test(b.querySelector('img')?.src ?? '')).click()`)
    await waitFor('resultado aberto', '!!document.querySelector(".result")', 10)
    await sleep(1200)
  }

  await waitFor('lista de modelos', '[...document.querySelectorAll(".model-card option")].some(o => /Z-Image/.test(o.textContent))', 30)
  await model('/Z-Image/')
  /** @type {Record<string, () => Promise<void>>} */
  const scenes = {
    stock: async () => {
      for (const [text, format] of STOCK) await make(text, format)
    },
    home: async () => {
      await nav('home')
      await js('document.querySelectorAll(".opening-scenes button")[0].click()')
      await mouse(2, 2)
      await sleep(2600)
      writeFileSync(path.join(out, 'home.jpg'), await grab(90))
      console.log('home.jpg')
    },
    // Antes das cenas que geram: depois delas a parede vira pares de original e editada.
    history: async () => {
      await nav('history')
      await sleep(900)
      await still('history')
    },
    styles: async () => {
      await nav('home')
      await js('document.querySelector(".starts").scrollIntoView({ block: "center" })')
      const [x, y, w, h] = await box('document.querySelectorAll(".cards .card")[1]')
      await glide(x + w / 2, y + h / 2)
      await sleep(900)
      writeFileSync(path.join(out, 'styles.jpg'), await grab(88))
      console.log('styles.jpg')
      await js('document.querySelector(".work").scrollTo(0, 0)')
    },
    generate: async () => {
      // Uma antes, para o vídeo mostrar o tempo normal, sem a primeira carga.
      await nav('home')
      await shape('16:9')
      let before = await shownSrc()
      await write('a paper boat on a puddle, city lights')
      await click('document.querySelector(".composer .btn.primary")')
      await result(before)
      await nav('home')
      before = await shownSrc()
      await film('generate', async () => {
        await sleep(500)
        await write(FOX)
        await click('document.querySelector(".composer .btn.primary")')
        await glide(690, 300)
        await result(before)
        await sleep(1500)
      })
      await still('result')
    },
    edit: async () => {
      // Uma antes: o vídeo mostra o tempo de sempre, não o da primeira carga do modelo.
      await open(FOX)
      const cold = await shownSrc()
      await click(button(tr('Edit'), '.result .btn'))
      await write('make the snow slightly brighter')
      await click('document.querySelector(".composer .btn.primary")')
      await result(cold)
      await open(FOX)
      const before = await shownSrc()
      await film('edit', async () => {
        await click(button(tr('Edit'), '.result .btn'))
        await sleep(700)
        const [x, y, w, h] = await box('document.querySelector(".editing canvas")')
        const p = (a, b) => [x + w * a, y + h * b]
        // Pinta o pescoço da raposa para o cachecol. A pose muda a cada geração: olhe o result.jpg e diga onde ele está em FRAMES_DOCS_NECK.
        const [nx, ny] = (process.env.FRAMES_DOCS_NECK ?? '0.61,0.6').split(',').map(Number)
        await glide(...p(nx - 0.05, ny - 0.07))
        await mouse(...at, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 })
        for (const [a, b] of [[0.05, -0.07], [0.05, 0], [-0.05, 0], [-0.05, 0.07], [0.05, 0.07], [0.03, -0.04], [-0.03, 0.04]]) {
          const [x0, y0] = at
          const [x1, y1] = p(nx + a, ny + b)
          for (let i = 1; i <= 12; i++) {
            await mouse(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12, 'mouseMoved', { button: 'left', buttons: 1 })
            await sleep(12)
          }
        }
        await mouse(...at, 'mouseReleased', { button: 'left', clickCount: 1 })
        await write(lang === 'pt-BR' ? 'coloque um cachecol de tricô vermelho no pescoço da raposa' : 'put a red knitted scarf around the fox\'s neck')
        writeFileSync(path.join(out, 'edit.jpg'), await grab(88))
        await click('document.querySelector(".composer .btn.primary")')
        await result(before)
        await sleep(1800)
      })
      await still('edited')
    },
    upscale: async () => {
      await make(lang === 'pt-BR' ? 'retrato editorial de uma mulher de cabelo platinado curto e sardas, brinco de argola dourado, fundo verde-oliva, luz suave de janela' : 'editorial portrait of a woman with short platinum hair and freckles, gold hoop earring, olive green backdrop, soft window light')
      const before = await shownSrc()
      await click('document.querySelector("[popovertarget=upscale]")')
      await js(`[...document.querySelectorAll("#upscale button")].find(b => /^2x/.test(b.innerText)).click()`)
      await result(before)
      await js('document.querySelector(".work").scrollTo(0, 0)')
      await still('upscale')
    },
    cutout: async () => {
      await make(lang === 'pt-BR' ? 'frasco de perfume âmbar de luxo com tampa dourada sobre uma pedra de travertino, fotografia de produto em estúdio' : 'a luxury amber perfume bottle with a gold cap on a travertine ledge, studio product photography')
      const before = await shownSrc()
      await js('document.querySelector(".result figcaption [popovertarget]:not([popovertarget=upscale])").click()')
      await js(`${button(tr('Remove background'))}.click()`)
      await result(before)
      await still('cutout')
    },
    templates: async () => {
      await nav('templates')
      await waitFor('galeria', 'document.querySelectorAll(".tpl").length > 50', 60)
      await sleep(1500)
      await still('templates')
      // Um fluxo pronto que já está no PC e abre no modo simples (botão Usar).
      await js(`(() => { const b = [...document.querySelectorAll('.tpl')].filter(t => t.querySelector('.tpl-status.ok')).flatMap(t => [...t.querySelectorAll('.tpl-foot .btn')]).find(b => b.textContent.trim() === ${JSON.stringify(tr('Use'))}); if (!b) throw new Error('Nenhum fluxo pronto no PC com Usar'); b.click() })()`)
      await sleep(2500)
      await still('simple-mode')
    },
    // O fluxo pronto do LTX-2.3 (imagem para vídeo) no formulário simples: imagem, formato, duração e seed.
    'app-simple-mode': async () => {
      await nav('templates')
      await waitFor('galeria', 'document.querySelectorAll(".tpl").length > 50', 60)
      await click(`document.querySelector('.tpl-search')`)
      for (const ch of 'LTX-2.3') await cdp('Input.insertText', { text: ch })
      await sleep(1200)
      await js(`(() => { const t = [...document.querySelectorAll('.tpl')].find(t => /LTX-2\\.3/.test(t.querySelector('h2')?.textContent ?? '') && t.querySelector('.tpl-status.ok') && /${tr('Image to video').slice(0, 6)}|image to video|imagem para v/i.test(t.innerText)); if (!t) throw new Error('LTX-2.3 imagem para vídeo não está pronto no PC'); [...t.querySelectorAll('.tpl-foot .btn')].find(b => b.textContent.trim() === ${JSON.stringify(tr('Use'))}).click() })()`)
      await sleep(2500)
      await still('app-simple-mode')
    },
    models: async () => {
      await nav('models')
      await waitFor('modelos', '!!document.querySelector(".model-row")', 30)
      await still('models')
    },
    extensions: async () => {
      await nav('extensions')
      await waitFor('extensões', '!!document.querySelector(".ext-list li")', 30)
      await still('extensions')
    },
    settings: async () => {
      await nav('settings')
      await still('settings')
    },
    editor: async () => {
      await open('humpback whale')
      await js('document.querySelector(".result figcaption [popovertarget]:not([popovertarget=upscale])").click()')
      await js(`${button(tr('Open in Workflow'))}.click()`)
      await waitFor('nós', 'document.querySelectorAll(".react-flow__node").length > 4', 60)
      await sleep(2000)
      // Só a aba deste fluxo: o perfil das provas guarda as de antes. Uma por vez, e a que tem mudança pergunta antes de fechar.
      for (let left = await js('document.querySelectorAll(".flow-tab").length'); left > 1; left--) {
        await js('document.querySelector(".flow-tab:not([data-on]) .flow-tab-close").click()')
        await sleep(200)
        await js('document.querySelector(".confirm-box[open] .btn.danger")?.click()')
        await waitFor('aba fechada', `document.querySelectorAll('.flow-tab').length === ${left - 1}`, 10)
      }
      await js('[...document.querySelectorAll(".flow-zoom button")].at(-1).click()')
      await sleep(5000)
      await still('editor')
    },
    video: async () => {
      await nav('home')
      await tab(1)
      await sleep(1500)
      if (!(await js('window.api.videoStatus().then(s => !!s?.ready)'))) {
        await still('video')
        await tab(0)
        return
      }
      await model('/LTX/')
      const before = await shownSrc()
      await write(WAVES)
      await click('document.querySelector(".composer .btn.primary")')
      await result(before, 900)
      await still('video')
      await tab(0)
    },
    agent: async () => {
      await nav('agent')
      await js(`document.querySelector('.agent-new:not(:disabled)')?.click()`)
      // O Cue 3D carrega na primeira vez: espera o canvas e deixa ele olhar para o mouse.
      await waitFor('Cue em 3D', '!!document.querySelector(".agent-empty canvas")', 20)
      await sleep(1500)
      await glide(1100, 260, 900)
      await sleep(1400)
      writeFileSync(path.join(out, 'agent.jpg'), await grab(88))
      console.log('agent.jpg')
    },
    carousel: async () => {
      await nav('carousel')
      await waitFor('Carrossel', '!!document.querySelector(".carousel-start")', 15)
      await js(`(() => {
        const t = document.querySelector('.carousel-start textarea')
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(lang === 'pt-BR' ? '3 dicas para um café melhor em casa, para uma cafeteria' : '3 tips for better coffee at home, for a coffee shop')})
        t.dispatchEvent(new Event('input', { bubbles: true }))
      })()`)
      await js(`(async () => { const st = document.querySelector('.carousel-start .stepper'); if (!st) throw new Error('O número de slides sumiu.'); const [less, more] = st.querySelectorAll('button'); const now = () => parseInt(st.querySelector('output').textContent); for (let i = 0; i < 30 && now() !== 3; i++) { (now() > 3 ? less : more).click(); await new Promise(r => setTimeout(r, 30)) } if (now() !== 3) throw new Error('Não chegou a 3 slides.') })()`)
      await js(`document.querySelector('.carousel-start .btn.primary').click()`)
      await waitFor('plano', `document.querySelectorAll('.carousel-list > li').length === 3 || !!document.querySelector('.carousel .error')`, 180)
      await js(`document.querySelector('.carousel-actions .btn.primary').click()`)
      await waitFor('capas', `document.querySelectorAll('.carousel-covers button').length === 4 || !!document.querySelector('.carousel .error')`, 400)
      await js(`document.querySelectorAll('.carousel-covers button')[1].click()`)
      await waitFor('capa escolhida', `!!document.querySelector('.carousel-list > li:first-child canvas')`, 10)
      // Com a capa escolhida, o botão das ações passa a ser "Fazer N slides no estilo da capa".
      await waitFor('botão dos slides', `!!document.querySelector('.carousel-actions .btn.primary:not(:disabled)') && !document.querySelector('.carousel-covers')`, 15)
      await js(`document.querySelector('.carousel-actions .btn.primary:not(:disabled)').click()`)
      await waitFor('slides', `[...document.querySelectorAll('.carousel-list > li')].every(li => li.querySelector('canvas')) && !document.querySelector('.carousel-status') || !!document.querySelector('.carousel .error')`, 400)
      const error = await js(`document.querySelector('.carousel .error')?.innerText`)
      if (error) throw new Error(error)
      await sleep(1500)
      await js('document.querySelector(".work").scrollTo(0, 0)')
      await still('carousel')
    },
  }
  for (const [name, scene] of Object.entries(scenes)) if (only.length ? only.includes(name) : name !== 'stock') await scene()
} finally {
  app.close()
}
process.exit()
