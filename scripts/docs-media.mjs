// Abre o app real e grava os prints e vídeos da documentação e do README em site/public/media/<idioma>.
// FRAMES_HOME precisa apontar para uma pasta com o motor, os modelos e um histórico apresentável. Uso: node scripts/docs-media.mjs en [cena...]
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

const app = await launch()
const { js, cdp, waitFor } = app
try {
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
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
  const button = (/** @type {string} */ text, scope = 'button, label.btn') => `[...document.querySelectorAll(${JSON.stringify(scope)})].find(b => b.innerText.trim() === ${JSON.stringify(text)})`
  const write = async (/** @type {string} */ text) => {
    await click('document.querySelector(".composer textarea")')
    await js('document.querySelector(".composer textarea").select()')
    for (const c of text) {
      await cdp('Input.insertText', { text: c })
      await sleep(22)
    }
  }
  const nav = async (/** @type {number} */ i) => {
    await click(`document.querySelectorAll('.nav-item')[${i}]`)
    await sleep(900)
  }
  const tab = (/** @type {number} */ i) => click(`document.querySelectorAll('.app > .top .tabs button')[${i}]`)
  const model = value => js(`(() => { const s = document.querySelector('.model-card select'); const o = [...s.options].find(o => ${value}.test(o.innerText)); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, o.value); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  const shownSrc = () => js('document.querySelector(".result > img, .result > video, .result .compare img")?.src ?? ""')
  const result = async (/** @type {string} */ before, seconds = 300) => {
    await waitFor('resultado', `!document.querySelector('.running') && (document.querySelector('.result > img, .result > video, .result .compare img')?.src ?? '') !== ${JSON.stringify(before)} && !!document.querySelector('.result') || !!document.querySelector('.stage .error')`, seconds)
    const error = await js('document.querySelector(".stage .error")?.innerText')
    if (error) throw new Error(error)
    await sleep(1600)
  }
  /** Abre um resultado pelo começo do texto, pelo Histórico (os Recentes do Início não mostram todos). */
  const open = async (/** @type {string} */ text) => {
    await nav(2)
    // Só o que foi gerado do texto: edições e ampliadas têm o mesmo texto e outro nome de arquivo.
    await js(`[...document.querySelectorAll('.tiles button')].find(b => b.innerText.includes(${JSON.stringify(text)}) && /Frames_\\d/.test(b.querySelector('img')?.src ?? '')).click()`)
    await waitFor('resultado aberto', '!!document.querySelector(".result")', 10)
    await sleep(1200)
  }

  await waitFor('lista de modelos', '[...document.querySelectorAll(".model-card option")].some(o => /Z-Image/.test(o.innerText))', 30)
  await model('/Z-Image/')
  /** @type {Record<string, () => Promise<void>>} */
  const scenes = {
    home: async () => {
      await js('document.querySelectorAll(".scenes button")[1].click()')
      await sleep(2300)
      writeFileSync(path.join(out, 'home.jpg'), await grab(90))
      console.log('home.jpg')
    },
    generate: async () => {
      // Uma antes, para o vídeo mostrar o tempo normal, sem a primeira carga.
      let before = await shownSrc()
      await write('a paper boat on a puddle, city lights')
      await click('document.querySelector(".composer .btn.primary")')
      await result(before)
      await nav(0)
      before = await shownSrc()
      await film('generate', async () => {
        await sleep(500)
        await write(tr('a red fox in a snowy forest, golden hour, cinematic'))
        await click('document.querySelector(".composer .btn.primary")')
        await glide(690, 300)
        await result(before)
        await sleep(1500)
      })
      await still('result')
    },
    edit: async () => {
      const fox = tr('a red fox in a snowy forest, golden hour, cinematic')
      // Uma antes: o vídeo mostra o tempo de sempre, não o da primeira carga do modelo.
      await open(fox)
      const cold = await shownSrc()
      await click(button(tr('Edit'), '.result .btn'))
      await write('make the fox slightly darker')
      await click('document.querySelector(".composer .btn.primary")')
      await result(cold)
      await open(fox)
      const before = await shownSrc()
      await film('edit', async () => {
        await click(button(tr('Edit'), '.result .btn'))
        await sleep(700)
        const [x, y, w, h] = await box('document.querySelector(".editing canvas")')
        const p = (a, b) => [x + w * a, y + h * b]
        await glide(...p(0.07, 0.8))
        await mouse(...at, 'mousePressed', { button: 'left', buttons: 1, clickCount: 1 })
        for (const [a, b] of [[0.08, 0.45], [0.12, 0.85], [0.16, 0.45], [0.2, 0.85], [0.24, 0.45], [0.26, 0.85], [0.08, 0.6], [0.26, 0.6]]) {
          const [x0, y0] = at
          const [x1, y1] = p(a, b)
          for (let i = 1; i <= 12; i++) {
            await mouse(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12, 'mouseMoved', { button: 'left', buttons: 1 })
            await sleep(12)
          }
        }
        await mouse(...at, 'mouseReleased', { button: 'left', clickCount: 1 })
        await write(tr('add a wooden signpost that says "HELLO"'))
        writeFileSync(path.join(out, 'edit.jpg'), await grab(88))
        await click('document.querySelector(".composer .btn.primary")')
        await result(before)
        await sleep(1800)
      })
      await still('edited')
    },
    upscale: async () => {
      await open('Extreme cinematic close-up')
      const before = await shownSrc()
      await click('document.querySelector("[popovertarget=upscale]")')
      await js(`[...document.querySelectorAll("#upscale button")].find(b => /^2x/.test(b.innerText)).click()`)
      await result(before)
      await js('document.querySelector(".work").scrollTo(0, 0)')
      await still('upscale')
    },
    cutout: async () => {
      await open('High-end product')
      const before = await shownSrc()
      await js('document.querySelector(".result figcaption [popovertarget]:not([popovertarget=upscale])").click()')
      await js(`${button(tr('Remove background'))}.click()`)
      await result(before)
      await still('cutout')
    },
    styles: async () => {
      await js('document.querySelector(".starts").scrollIntoView({ block: "center" })')
      const [x, y, w, h] = await box('document.querySelectorAll(".cards .card")[1]')
      await glide(x + w / 2, y + h / 2)
      await sleep(900)
      writeFileSync(path.join(out, 'styles.jpg'), await grab(88))
      console.log('styles.jpg')
      await js('document.querySelector(".work").scrollTo(0, 0)')
    },
    templates: async () => {
      await nav(1)
      await waitFor('galeria', 'document.querySelectorAll(".tpl").length > 50', 60)
      await sleep(1500)
      await still('templates')
      await js(`[...document.querySelectorAll('.tpl')].find(t => /LTX-2.3/.test(t.innerText) && /${tr('Ready')}/.test(t.innerText)).querySelector('.btn.primary, .tpl-foot .btn').click()`)
      await sleep(2500)
      await still('simple-mode')
    },
    history: async () => {
      await nav(2)
      await sleep(900)
      await still('history')
    },
    models: async () => {
      await nav(4)
      await waitFor('modelos', '!!document.querySelector(".model-row")', 30)
      await still('models')
    },
    extensions: async () => {
      await nav(5)
      await waitFor('extensões', '!!document.querySelector(".ext-list li")', 30)
      await still('extensions')
    },
    settings: async () => {
      await nav(6)
      await still('settings')
    },
    editor: async () => {
      await open('humpback whale')
      await js('document.querySelector(".result figcaption [popovertarget]:not([popovertarget=upscale])").click()')
      await js(`${button(tr('Open in Workflow'))}.click()`)
      await waitFor('nós', 'document.querySelectorAll(".react-flow__node").length > 4', 60)
      await sleep(2000)
      await js('[...document.querySelectorAll(".flow-zoom button")].at(-1).click()')
      await sleep(5000)
      await still('editor')
    },
    video: async () => {
      await tab(1)
      await sleep(1500)
      const before = await shownSrc()
      await write(tr('waves rolling onto a black sand beach at dusk, slow dolly forward, cinematic'))
      await click('document.querySelector(".composer .btn.primary")')
      await result(before, 900)
      await still('video')
    },
  }
  for (const [name, scene] of Object.entries(scenes)) if (!only.length || only.includes(name)) await scene()
} finally {
  app.close()
}
process.exit()
