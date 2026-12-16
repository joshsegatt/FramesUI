// Mede os modelos que olham e ouvem, no motor, com resultados reais do Histórico (um modelo novo para EYES ou BRAINS só entra
// depois disto e do eval:agent):
// - conferir: o modelo diz se o resultado saiu como pedido (casos certos e casos errados de propósito, com a mesma imagem);
// - ler: o texto que o modo Texto do Editar escreveu e já foi conferido (lettering.ok), lido de novo na imagem inteira;
// - ouvir (--voice): pedidos falados em data/input/frames_voz_*.wav viram plano certo (só modelos que ouvem, como o Gemma 4).
// Uso: node scripts/eval-eyes.mjs [--model <arquivo> [--type <tipo>]] [--voice]
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph, EYES, readPlan, readReview, reviewPrompt, reviewSystem, systemPrompt } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { readPrompt, readSystem, readText, textScore } from '../src/engine/lettering.mjs'
import { startEngine } from '../src/engine/run.mjs'

const arg = (/** @type {string} */ name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const paths = enginePaths(framesHome())
/** @type {any[]} */
const history = JSON.parse(readFileSync(path.join(paths.data, 'frames-history.json'), 'utf8'))
const recent = (/** @type {(e: any) => boolean} */ pred, n = 3) => history.filter(pred).slice(-n)

// Conferir: cada imagem com um pedido que ela cumpre e outro que não.
/** @type {{ file: string, cut?: boolean, request: string, step: string, ok: boolean }[]} */
const reviews = []
for (const e of recent(e => e.tool === 'relight' && e.light?.name === 'night', 2)) {
  reviews.push({ file: e.file, request: 'Make it night.', step: 'Relight: night', ok: true })
  reviews.push({ file: e.file, request: 'Make it a bright sunny day at noon.', step: 'Relight: bright noon', ok: false })
}
for (const e of recent(e => e.tool === 'cutout', 2)) {
  reviews.push({ file: e.file, cut: true, request: 'Remove the background.', step: 'Remove background', ok: true })
  reviews.push({ file: e.file, cut: true, request: 'Put the subject on a sunny beach.', step: 'New background: a sunny beach', ok: false })
}
for (const e of recent(e => e.lettering?.ok, 3)) {
  reviews.push({ file: e.file, request: `Write "${e.lettering.text}" in the image.`, step: `Write “${e.lettering.text}”`, ok: true })
  reviews.push({ file: e.file, request: 'Write "HELLO WORLD" in the image.', step: 'Write “HELLO WORLD”', ok: false })
}
const reading = recent(e => e.lettering?.ok, 6)
const voices = [
  { file: 'frames_voz_1.wav', tools: ['image'] },
  { file: 'frames_voz_2.wav', tools: ['relight', 'upscale'] },
  { file: 'frames_voz_3.wav', tools: ['cutout'] },
  { file: 'frames_voz_4.wav', tools: ['text'] },
]

const engine = await startEngine({ log: () => {} })
/** @type {Record<string, unknown>[]} */
const report = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const wanted = arg('--model')
  const pool = wanted ? [[wanted, arg('--type') ?? 'stable_diffusion']] : EYES
  for (const [file, type] of pool) {
    const name = have.find(f => path.basename(f) === file)
    if (!name) continue
    /** @param {string} system @param {string} prompt @param {any} [opts] */
    const ask = async (system, prompt, opts = {}) => {
      /** @type {unknown} */
      let answer
      const t = Date.now()
      await runGraph(engine.url, brainGraph(name, type, system, prompt, opts), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      return { text: String(answer ?? ''), ms: Date.now() - t }
    }
    let right = 0
    const times = []
    for (const c of reviews) {
      const { text, ms } = await ask(reviewSystem('English', false), reviewPrompt(c.request, [c.step], 1), { images: [{ file: c.file, cut: !!c.cut }], max: 400 })
      times.push(ms)
      const got = readReview(text)
      const ok = !!got && got.ok === c.ok
      if (ok) right++
      else console.log(`  x conferir ${c.file} "${c.request}": esperado ${c.ok}, veio ${got ? got.ok : 'nada'} (${(got?.reply ?? text).slice(0, 100)})`)
    }
    let read = 0
    for (const e of reading) {
      const { text, ms } = await ask(readSystem, readPrompt, { images: [{ file: e.file, mp: 1 }], max: 120 })
      times.push(ms)
      const words = readText(text)
      if (words !== null && textScore(e.lettering.text, words) === 1) read++
      else console.log(`  x ler ${e.file}: esperado "${e.lettering.text}", leu "${words}"`)
    }
    let heard = 0
    if (process.argv.includes('--voice')) {
      const s = { lang: 'English', open: { title: 'a coffee shop window with a wooden sign', width: 1344, height: 768, kind: /** @type {const} */ ('image') }, video: false, klein: true }
      for (const v of voices) {
        const { text } = await ask(systemPrompt(s), 'Request: the attached audio (what the person said). Answer with the JSON object only.', { audios: [v.file], max: 600 })
        const plan = readPlan(text, s).plan
        const tools = plan?.steps.map(x => x.tool) ?? []
        if (tools.join() === v.tools.join()) heard++
        else console.log(`  x ouvir ${v.file}: esperado ${v.tools.join(', ')}, veio ${tools.join(', ') || text.slice(0, 120)}`)
      }
    }
    times.sort((a, b) => a - b)
    const line = { model: file, review: `${right}/${reviews.length}`, read: `${read}/${reading.length}`, ...(process.argv.includes('--voice') ? { voice: `${heard}/${voices.length}` } : {}), median_ms: times[times.length >> 1] }
    console.log(JSON.stringify(line))
    report.push(line)
  }
} finally {
  await engine.stop()
}
writeFileSync(path.resolve('.verify', 'eyes-eval.json'), JSON.stringify(report, null, 2))
