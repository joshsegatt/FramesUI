// Mede a qualidade das imagens no motor de verdade: cada pedido de test/image-evals/prompts.json é gerado com seed fixa pelo
// mesmo fluxo pronto que a aba Imagem usa (readyTemplate, imagePrompt), e o juiz local (src/engine/judge.mjs) confere item por
// item (rostos e mãos à parte) e lê de volta o texto pedido. Precisa de placa de vídeo e do FramesUI fechado
// (dois motores disputariam a placa). Nada entra no Histórico: as imagens vão para .verify/eval-image/<rodada>/, com uma página.
// Mudança no pedido (tradução, reescrita, estilo) ou no modelo de imagem só entra se a nota não cair: rode antes e depois com
// --against last (ou o arquivo da rodada de antes) e a saída é erro quando caiu mais que o aceito (MAX_DROP em judge.mjs).
// O juiz também é medido: --gold julga só os casos de test/image-evals/judge-gold.json (rotulados olhando as imagens) e diz quantos
// itens errados ele pega e quantos defeitos vê; --rejudge <rodada|last> julga de novo as imagens de uma rodada, sem gerar (para
// mexer nas regras do juiz). Mudou judgeSystem ou o modelo de EYES: npm run eval:image -- --rejudge last --gold, e só entra na meta.
// Uso: npm run eval:image [-- --model <fluxo>] [--n <quantos>] [--tag <tipo>] [--seed <n>] [--against last|<result.json>]
//      [--rejudge last|<pasta da rodada>] [--gold] [--enhance]
// --enhance: cada pedido passa antes pelo Melhorar o pedido (src/engine/enhance.mjs), com o modelo de texto da tradução; o juiz
// confere contra o pedido original. --writer <arquivo> [--type <tipo>]: outro modelo de texto reescreve, com as regras do app; com --rules <json>, as
// regras do fabricante (t2i: as regras; prefix: o que vem antes do pedido): o pedido vai inteiro, com as aspas, e só volta ao original se a resposta perder um trecho.
// Com o arquivo do Upsampler e sem --rules, o caminho é o do app: pedido com texto e resposta recusada vão ao reescritor de sempre.
// --captions <json>: textos já reescritos fora do motor ({ writer, captions: { id: { text, seconds } } }), com a mesma conferência.
// --best <N>: o modo Melhor resultado (src/engine/best.mjs). Cada pedido sai em N opções (lote, a mesma seed); o juiz escreve a
// própria lista de itens a partir do pedido e escolhe uma, como no app. Depois todas as opções são julgadas com a lista do banco:
// a rodada diz a nota da primeira opção (o que sai sem o modo), a média das opções (escolher ao acaso) e a da escolhida.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { brainGraph, EYES } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { cardKinds, IMAGE_SIZES, imagePrompt, readyTemplate } from '../src/engine/image.mjs'
import { enhanceGraph, familyOf, readEnhanced } from '../src/engine/enhance.mjs'
import { checklistPrompt, checklistSystem, optionScore, pickBest, readChecklist, wantedText } from '../src/engine/best.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { caseScore, compareRuns, GOLD_ACCEPTED, GOLD_CAUGHT, goldAgreement, goldMismatch, judgePrompt, judgeSystem, readScore, summarize } from '../src/engine/judge.mjs'
import { readPrompt, readSystem, readText } from '../src/engine/lettering.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { PROMPT_MODELS } from '../src/engine/textmodels.mjs'
import { TRANSLATORS } from '../src/engine/translate.mjs'
import { hasLettering, readUpsampled, upsampleGraph } from '../src/engine/upsampler.mjs'

const arg = (/** @type {string} */ name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const root = path.join(import.meta.dirname, '..')
const evalDir = path.join(root, '.verify', 'eval-image')
/**
 * Rodadas já feitas, da mais antiga à mais nova. As do --best ficam à parte: a imagem delas é a escolhida entre várias, então não
 * servem de linha de base para uma rodada comum nem para o gabarito do juiz (e vice-versa).
 * @param {string} [prefix] @param {boolean} [best]
 */
const runs = (prefix, best = false) =>
  (existsSync(evalDir) ? readdirSync(evalDir) : [])
    .filter(d => (!prefix || d.startsWith(prefix)) && /-best\d-/.test(d) === best && existsSync(path.join(evalDir, d, 'result.json')))
    .sort((a, b) => statSync(path.join(evalDir, a, 'result.json')).mtimeMs - statSync(path.join(evalDir, b, 'result.json')).mtimeMs)
const goldOn = process.argv.includes('--gold')
/** @type {{ model: string, seed: number, cases: { id: number, checks: (boolean | null)[], sha256?: string }[] }} */
const gold = JSON.parse(readFileSync(path.join(root, 'test', 'image-evals', 'judge-gold.json'), 'utf8'))
/** Os casos do gabarito cuja imagem nesta rodada não é a rotulada (com a mesma seed, outra placa ou outro código faz outra imagem). @param {string} dir */
const goldOff = dir => {
  /** @type {{ results: { id: number, file?: string }[] }} */
  const run = JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8'))
  const hashes = Object.fromEntries(
    run.results.map(r => {
      const file = r.file && path.join(dir, r.file)
      return [r.id, file && existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null]
    }),
  )
  return goldMismatch(gold.cases, hashes)
}
// --rejudge: as imagens já geradas de outra rodada (o modelo e a seed vêm dela). --gold sem rodada (ou com "last"): a mais nova
// que tem as imagens rotuladas.
const rejudgeArg = arg('--rejudge')
/** @type {any} */
let source = null
if (rejudgeArg || goldOn) {
  const latest = runs().at(-1)
  const dir =
    goldOn && (!rejudgeArg || rejudgeArg === 'last')
      ? (runs(gold.model)
          .reverse()
          .map(d => path.join(evalDir, d))
          .find(d => !goldOff(d).length) ?? '')
      : rejudgeArg === 'last'
        ? latest
          ? path.join(evalDir, latest)
          : ''
        : path.resolve(String(rejudgeArg))
  if (!dir || !existsSync(path.join(dir, 'result.json'))) throw new Error(goldOn && !dir ? 'No run in .verify/eval-image has the labelled images (judge-gold.json sha256): copy the run the answer key was made from.' : `No run to judge again (${rejudgeArg}).`)
  source = { ...JSON.parse(readFileSync(path.join(dir, 'result.json'), 'utf8')), dir }
}
const enhanceOn = process.argv.includes('--enhance')
const writerArg = arg('--writer')
const rulesArg = arg('--rules')
const captionsArg = arg('--captions')
if (captionsArg && (!enhanceOn || writerArg || rulesArg)) throw new Error('--captions needs --enhance, without --writer or --rules.')
/** @type {{ writer: string, captions: Record<string, { text: string, seconds: number }> } | null} */
const ready = captionsArg ? JSON.parse(readFileSync(path.resolve(captionsArg), 'utf8')) : null
if ((writerArg || rulesArg) && !enhanceOn) throw new Error('--writer and --rules need --enhance.')
if (rulesArg && !writerArg) throw new Error('--rules needs --writer.')
/** @type {{ t2i?: string, prefix?: string } | null} */
const rules = rulesArg ? JSON.parse(readFileSync(path.resolve(rulesArg), 'utf8')) : null
if (rules && !rules.t2i && !rules.prefix) throw new Error('--rules: no "t2i" or "prefix" text in the file.')
const bestN = Math.min(4, Math.max(0, Math.round(Number(arg('--best') ?? 0)) || 0))
if (bestN && (rejudgeArg || goldOn)) throw new Error('--best makes new images: use it without --rejudge or --gold.')
if (bestN === 1) throw new Error('--best needs 2 to 4 options.')
if (enhanceOn && (rejudgeArg || goldOn)) throw new Error('--enhance makes new images: use it without --rejudge or --gold (the answer key is for the images of the prompts as written).')
const model = source?.model ?? (goldOn ? gold.model : arg('--model') ?? 'image_z_image_turbo_int8')
const seed = Number(source?.seed ?? (goldOn ? gold.seed : arg('--seed') ?? 1))
if (goldOn && (model !== gold.model || seed !== gold.seed)) throw new Error(`The answer key is for ${gold.model} with seed ${gold.seed}.`)
const tag = arg('--tag')
const n = Number(arg('--n') ?? 0)
// O gabarito vale para as imagens que foram olhadas: imagem nova (outra placa, outro arquivo, outro código) e parte da lista não medem o juiz.
if (goldOn && (tag || n)) throw new Error('--gold measures the whole answer key: use it without --tag or --n.')
if (goldOn) {
  const off = goldOff(source.dir)
  if (off.length) throw new Error(`${off.length} of ${gold.cases.length} images in ${path.basename(source.dir)} are not the labelled ones (cases ${off.slice(0, 8).join(', ')}${off.length > 8 ? '...' : ''}): rejudge the run the answer key was made from.`)
}

/** @type {{ cases: (import("../src/engine/judge.mjs").EvalCase & { format?: string })[] }} */
const bank = JSON.parse(readFileSync(path.join(root, 'test', 'image-evals', 'prompts.json'), 'utf8'))
let cases = bank.cases.filter(c => !tag || c.tag === tag)
// --n: uma amostra espalhada pela lista inteira (os tipos de pedido continuam todos lá), sempre a mesma.
if (n > 0 && n < cases.length) cases = Array.from({ length: n }, (_, i) => cases[Math.floor((i * cases.length) / n)])
if (source) cases = cases.filter(c => source.results.some((/** @type {any} */ r) => r.id === c.id && r.file))
if (goldOn) cases = cases.filter(c => gold.cases.some(g => g.id === c.id))
if (!cases.length) throw new Error(`No cases${tag ? ` with tag ${tag}` : ''}.`)

const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const templateFile = path.join(engineDir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates', `${model}.json`)
if (!existsSync(templateFile)) throw new Error(`No workflow named ${model}.`)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const has = (/** @type {string} */ folder, /** @type {string} */ file) => existsSync(path.join(data, 'models', folder, file))
// O fluxo como roda neste PC (a versão da placa, a leve, o caminho que tem arquivo): o mesmo pedido que a pessoa faz.
const template = readyTemplate(model, JSON.parse(readFileSync(templateFile, 'utf8')), has, cardKinds(settings.gpu ?? '', settings.vramGb ?? 0))

const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
const runName = `${model}${bestN ? `-best${bestN}` : ''}-${stamp}`
const runDir = path.join(evalDir, runName)
mkdirSync(runDir, { recursive: true })
const outputDir = path.join(data, 'output')

// A rodada de antes, para comparar: "last" é a mais recente deste modelo.
// Só compara a mesma lista de pedidos com a mesma seed: médias de listas diferentes (--n, --tag) não dizem se melhorou.
const ids = cases.map(c => c.id).join(',')
const againstArg = arg('--against')
/** @type {any} */
let before = null
if (againstArg) {
  const read = (/** @type {string} */ file) => ({ ...JSON.parse(readFileSync(file, 'utf8')), dir: path.dirname(file) })
  if (againstArg === 'last') {
    before =
      runs(`${model}-`, bestN > 0)
        .filter(d => d !== runName)
        .map(d => read(path.join(evalDir, d, 'result.json')))
        .filter(r => r.seed === seed && r.results.map((/** @type {any} */ x) => x.id).join(',') === ids)
        .at(-1) ?? null
    if (!before) throw new Error(`No earlier run of ${model} with the same cases and seed ${seed}.`)
  } else {
    if (!existsSync(path.resolve(againstArg))) throw new Error(`No earlier run at ${againstArg}.`)
    before = read(path.resolve(againstArg))
    if (before.seed !== seed) throw new Error(`The earlier run used seed ${before.seed}; use --seed ${before.seed} to compare.`)
    if (before.results.map((/** @type {any} */ x) => x.id).join(',') !== ids) throw new Error('The earlier run used other cases (--n, --tag): run the same list to compare.')
  }
}

const vram = Number(settings.vramGb) || 0
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {{ id: number, tag: string, prompt: string, sent?: string, enhanceSeconds?: number, file?: string, files?: string[], seconds?: number, pickSeconds?: number, error?: string, score: import('../src/engine/judge.mjs').Score | null, judged?: any, read?: string | null, raw?: string, checklist?: string[] | null, options?: { file: string, pick: number | null, people: number | null, gold: import('../src/engine/judge.mjs').Score | null }[], picked?: number }[]} */
const results = []
/** @type {string} */
let judgeName = ''
/** @type {string} */
let writerName = ''
try {
  const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
  // 0. Com --enhance, reescrever tudo antes (o modelo de texto fica carregado).
  /** @type {Map<number, { sent: string, seconds: number }>} */
  const enhanced = new Map()
  if (ready) {
    writerName = ready.writer
    let kept = 0
    for (const c of cases) {
      const got = ready.captions[c.id]
      if (!got) throw new Error(`--captions: no text for case ${c.id}.`)
      const ok = got.text.length > 20 && wantedText(c.prompt).every(q => got.text.includes(q))
      if (!ok) kept++
      enhanced.set(c.id, { sent: ok ? got.text : c.prompt, seconds: got.seconds })
    }
    console.log(`${cases.length} ready texts, ${kept} went as written`)
  } else if (enhanceOn) {
    const have = await options(engine.url, 'CLIPLoader', 'clip_name')
    const list = writerArg ? [TRANSLATORS.find(([file]) => file === writerArg) ?? [writerArg, arg('--type') ?? 'stable_diffusion']] : TRANSLATORS
    const writer = list.map(([file, type]) => ({ name: have.find(f => path.basename(f) === file), type })).find(w => w.name)
    if (!writer?.name) throw new Error('No local text model to rewrite with (TRANSLATORS in src/engine/translate.mjs).')
    writerName = path.basename(writer.name)
    let kept = 0
    // O Upsampler como no app (improveText em main.mjs), em duas voltas para não trocar de modelo a cada pedido.
    const upsampler = !rules && PROMPT_MODELS.find(m => m.file === writerName)
    /** @type {Map<number, { text: string, seconds: number }>} */
    const done = new Map()
    let usual = writer
    if (upsampler) {
      let refused = 0
      for (const c of cases.filter(c => !hasLettering(c.prompt))) {
        /** @type {unknown} */
        let answer
        const t = Date.now()
        await runGraph(engine.url, upsampleGraph(/** @type {string} */ (writer.name), writer.type, c.prompt), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
        const text = readUpsampled(answer, c.prompt)
        if (text) done.set(c.id, { text, seconds: (Date.now() - t) / 1000 })
        else {
          refused++
          console.log(`\nrefused ${c.id}: ${String(answer ?? '').slice(-160)}`)
        }
        process.stdout.write(`\rupsampled ${done.size}`)
      }
      const other = TRANSLATORS.map(([file, type]) => ({ name: have.find(f => path.basename(f) === file), type })).find(w => w.name)
      if (!other?.name) throw new Error('No local text model for the prompts with lettering (TRANSLATORS).')
      usual = other
      console.log(`\n${done.size} by the upsampler, ${refused} refused, ${cases.length - done.size} by ${path.basename(other.name)}`)
    }
    for (const [i, c] of cases.entries()) {
      const ready = done.get(c.id)
      if (ready) {
        enhanced.set(c.id, { sent: ready.text, seconds: ready.seconds })
        continue
      }
      /** @type {unknown} */
      let answer
      const t = Date.now()
      const graph = rules ? brainGraph(/** @type {string} */ (writer.name), writer.type, rules.t2i ?? '', (rules.prefix ?? '') + c.prompt, { max: 1200 }) : enhanceGraph(/** @type {string} */ (usual.name), usual.type, c.prompt, familyOf(model))
      await runGraph(engine.url, graph, undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
      const own = String(answer ?? '').replace(/\s+/g, ' ').trim()
      const text = rules ? (own.length > 20 && wantedText(c.prompt).every(q => own.includes(q)) ? own : null) : readEnhanced(answer, c.prompt)
      if (!text) kept++
      enhanced.set(c.id, { sent: text ?? c.prompt, seconds: (Date.now() - t) / 1000 })
      process.stdout.write(`\rrewritten ${i + 1}/${cases.length}`)
    }
    process.stdout.write(`\n${kept ? `  ${kept} answers out of format: those went as written\n` : ''}`)
  }
  // 1. Gerar tudo (o modelo de imagem fica carregado), depois julgar tudo (o juiz fica carregado).
  for (const [i, c] of cases.entries()) {
    if (source) {
      // Julgar de novo: a imagem da outra rodada volta à pasta do motor só para o juiz olhar (sai no fim, como as geradas).
      const old = source.results.find((/** @type {any} */ r) => r.id === c.id)
      copyFileSync(path.join(source.dir, old.file), path.join(outputDir, old.file))
      results.push({ id: c.id, tag: c.tag, prompt: c.prompt, file: old.file, seconds: old.seconds, score: null })
      continue
    }
    const [width, height] = IMAGE_SIZES[/** @type {any} */ (c).format ?? '1:1']
    const sent = enhanced.get(c.id)
    const graph = imagePrompt(template, objectInfo, { prompt: sent?.sent ?? c.prompt, width, height, batch: bestN || 1, seed }).prompt
    for (const node of Object.values(graph)) if (node.class_type.startsWith('SaveImage')) node.inputs.filename_prefix = 'FramesEval'
    const t = Date.now()
    const outputs = await runGraph(engine.url, graph)
    const outs = outputs.filter(o => o.type === 'output' && !o.subfolder)
    if (!outs.length) throw new Error(`The engine returned no image for case ${c.id}.`)
    results.push({ id: c.id, tag: c.tag, prompt: c.prompt, ...(sent ? { sent: sent.sent, enhanceSeconds: sent.seconds } : {}), file: outs[0].filename, ...(bestN ? { files: outs.map(o => o.filename) } : {}), seconds: (Date.now() - t) / 1000, score: null })
    process.stdout.write(`\rgenerated ${i + 1}/${cases.length}`)
  }
  if (!source) process.stdout.write('\n')

  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const judge = EYES.map(([file, type]) => ({ name: have.find(f => path.basename(f) === file), type })).find(e => e.name)
  if (!judge?.name) throw new Error('No local vision model to judge with (EYES in src/engine/agent.mjs).')
  judgeName = path.basename(judge.name)
  /** @param {string} system @param {string} prompt @param {string | null} file sem imagem: null @param {number} max */
  const ask = async (system, prompt, file, max) => {
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(/** @type {string} */ (judge.name), judge.type, system, prompt, { images: file ? [{ file, mp: 1 }] : [], max }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    return String(answer ?? '')
  }
  for (const [i, r] of results.entries()) {
    const c = cases[i]
    if (bestN) {
      // Como no app: a lista sai do pedido, sem ver as opções; cada opção é conferida contra ela e o texto pedido é lido de volta.
      const t = Date.now()
      const list = readChecklist(await ask(checklistSystem, checklistPrompt(c.prompt), null, 300))
      const want = wantedText(c.prompt)
      r.checklist = list
      r.options = []
      /** @type {(string | null)[]} */
      const reads = []
      for (const file of r.files ?? []) {
        const read = want.length || c.text?.length ? readText(await ask(readSystem, readPrompt, file, 160)) : null
        const mine = list ? readScore(await ask(judgeSystem, judgePrompt(c.prompt, list), file, 500), list.length) : null
        reads.push(read)
        r.options.push({ file, pick: optionScore(mine, want, read), people: mine?.people ?? null, gold: null })
      }
      r.pickSeconds = (Date.now() - t) / 1000
      // O gabarito do banco, em todas as opções (fora do tempo da escolha).
      for (const [k, o] of r.options.entries()) {
        const judged = readScore(await ask(judgeSystem, judgePrompt(c.prompt, c.checks), o.file, 500), c.checks.length)
        o.gold = judged ? caseScore(c, judged, reads[k]) : null
      }
      const { index } = pickBest(r.options.map(o => ({ score: o.pick, people: o.people })))
      r.picked = index
      r.file = r.options[index].file
      r.score = r.options[index].gold
      r.read = reads[index]
      process.stdout.write(`\rjudged ${i + 1}/${results.length}`)
      continue
    }
    const file = /** @type {string} */ (r.file)
    r.raw = await ask(judgeSystem, judgePrompt(c.prompt, c.checks), file, 500)
    r.judged = readScore(r.raw, c.checks.length)
    r.read = c.text?.length ? readText(await ask(readSystem, readPrompt, file, 160)) : null
    if (r.judged) r.score = caseScore(c, r.judged, r.read)
    else console.log(`  case ${c.id}: the judge answered out of format: ${r.raw.slice(0, 120)}`)
    process.stdout.write(`\rjudged ${i + 1}/${results.length}`)
  }
  process.stdout.write('\n')
} finally {
  await engine.stop()
  // As imagens saem da pasta do motor: ficam só na pasta da rodada.
  for (const file of results.flatMap(r => r.files ?? (r.file ? [r.file] : []))) {
    const from = path.join(outputDir, file)
    if (existsSync(from)) {
      copyFileSync(from, path.join(runDir, file))
      rmSync(from)
    }
  }
}

const summary = summarize(results)
const times = results.map(r => Number(r.seconds)).sort((a, b) => a - b)
const agreement = goldOn ? goldAgreement(gold.cases, results) : null
// --best: a escolhida contra a primeira opção, a média das opções e a melhor possível (tudo pelo gabarito do banco).
const best = bestN ? bestReport(results) : null
const result = { model, seed, ...(enhanceOn ? { enhance: writerName } : {}), ...(source ? { rejudged: path.basename(source.dir) } : {}), ...(agreement ? { gold: agreement } : {}), ...(best ? { best: { n: bestN, ...best } } : {}), judge: judgeName, gpu: settings.gpu ?? '', at: new Date().toISOString(), median_seconds: times[times.length >> 1], summary, results: results.map(({ raw, ...r }) => ({ ...r, raw: r.score ? undefined : raw })) }
writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(result, null, 2))
const cmp = before ? compareRuns(before, result) : null
writeFileSync(path.join(runDir, 'index.html'), page(result, cases, before, cmp))

const fmt = (/** @type {number | null} */ v) => (v === null ? '-' : v.toFixed(2))
console.log(`${model}${enhanceOn ? ` + enhance (${writerName})` : ''} (seed ${seed}, judge ${judgeName}): total ${fmt(summary.total)} | match ${fmt(summary.match)} | text ${fmt(summary.text)} | people ${fmt(summary.people)} (not in the total) | ${summary.judged}/${summary.cases} judged | ${result.median_seconds}s per image`)
if (best) {
  const sign = (/** @type {number} */ v) => `${v >= 0 ? '+' : ''}${v.toFixed(3)}`
  console.log(`  best of ${bestN}: picked ${best.picked.toFixed(2)} | first option ${best.first.toFixed(2)} | mean of the options ${best.mean.toFixed(2)} | best possible ${best.oracle.toFixed(2)}`)
  console.log(`  picked - first ${sign(best.gain)} ± ${best.se.toFixed(3)} (${best.up} up, ${best.down} down, ${best.same} same) | picked - mean ${sign(best.overMean)} | checklist out of format ${best.noList} | ${best.pickSeconds}s to pick (median)`)
}
console.log(`  by tag: ${Object.entries(summary.byTag).map(([k, v]) => `${k} ${fmt(v)}`).join(', ')}`)
console.log(`  page: ${path.join(runDir, 'index.html')}`)
if (cmp) {
  console.log(`  against ${path.basename(before.dir)}: ${Object.entries(cmp.delta).map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v.toFixed(2)}`).join(', ')}`)
  for (const d of cmp.changed.slice(0, 5)) if (Number(d.after) < Number(d.before)) console.log(`  dropped: case ${d.id} ${d.before} -> ${d.after}`)
  if (cmp.worse) {
    console.log('eval:image: the score dropped')
    process.exit(1)
  }
}
if (agreement) {
  const pct = (/** @type {number} */ a, /** @type {number} */ b) => `${a}/${b} (${b ? Math.round((100 * a) / b) : 0}%)`
  console.log(`  judge against the answer key: caught ${pct(agreement.caught, agreement.wrong)} wrong items, accepted ${pct(agreement.accepted, agreement.right)} right ones${agreement.unjudged ? `, ${agreement.unjudged} not judged` : ''}${agreement.missing ? `, ${agreement.missing} missing from the run` : ''}`)
  for (const m of agreement.misses) console.log(`    ${m}`)
  if (!agreement.ok) {
    console.log(`eval:image: the judge is below the goal (catch ${GOLD_CAUGHT * 100}%, accept ${GOLD_ACCEPTED * 100}%)`)
    process.exit(1)
  }
}
console.log('eval:image: ok')

/**
 * Página da rodada: o resumo e cada pedido com a imagem, as notas, o que o juiz não viu e o texto lido; com --against, a imagem
 * de antes ao lado.
 * @param {any} run @param {any[]} list @param {any} prev @param {ReturnType<typeof compareRuns> | null} diff
 */
function page(run, list, prev, diff) {
  const esc = (/** @type {unknown} */ s) => String(s ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`)
  const fmt = (/** @type {unknown} */ v) => (typeof v === 'number' ? v.toFixed(2) : '-')
  const prevById = new Map((prev?.results ?? []).map((/** @type {any} */ r) => [r.id, r]))
  // Caminho relativo (abre em qualquer visualizador); endereço completo só quando a rodada de antes está em outro disco.
  const prevSrc = (/** @type {string} */ file) => {
    const rel = path.relative(runDir, path.join(prev.dir, file))
    return path.isAbsolute(rel) ? pathToFileURL(rel).href : rel.replaceAll(path.sep, '/')
  }
  const axes = ['total', 'match', 'text', 'people']
  const head = axes.map(k => `<th>${k}</th>`).join('')
  const row = (/** @type {string} */ name, /** @type {any} */ s) => `<tr><td>${esc(name)}</td>${axes.map(k => `<td>${fmt(s[k])}</td>`).join('')}</tr>`
  const cards = run.results
    .map((/** @type {any} */ r) => {
      const c = list.find(x => x.id === r.id)
      const old = prevById.get(r.id)
      const missed = r.judged ? c.checks.filter((/** @type {string} */ _, /** @type {number} */ i) => !r.judged.checks[i]) : []
      const delta = old?.score && r.score ? r.score.total - old.score.total : 0
      return `<article class="${delta < 0 ? 'down' : delta > 0 ? 'up' : ''}">
<div class="imgs">${old?.file ? `<figure><img loading="lazy" src="${esc(prevSrc(old.file))}"><figcaption>before ${fmt(old.score?.total)}</figcaption></figure>` : ''}<figure><img loading="lazy" src="${esc(r.file)}"><figcaption>${prev ? 'now ' : ''}${fmt(r.score?.total)}</figcaption></figure></div>
<p class="prompt"><b>#${r.id}</b> <i>${esc(r.tag)}</i> ${esc(r.prompt)}</p>
${r.sent ? `<p class="why">Sent: ${esc(r.sent)}</p>` : ''}
<p class="scores">${axes.slice(1).map(k => (r.score?.[k] === undefined ? '' : `${k} ${fmt(r.score[k])}`)).filter(Boolean).join(' · ')} · ${fmt(r.seconds)}s</p>
${missed.length ? `<p class="miss">Not seen: ${missed.map(esc).join('; ')}</p>` : ''}
${c.text ? `<p class="read">Asked: ${c.text.map((/** @type {string} */ t) => `“${esc(t)}”`).join(', ')} · read: “${esc(r.read ?? '')}”</p>` : ''}
${r.judged?.why ? `<p class="why">${esc(r.judged.why)}</p>` : ''}${r.score ? '' : '<p class="miss">Not judged (answer out of format).</p>'}
</article>`
    })
    .join('\n')
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>eval:image ${esc(run.model)}</title>
<style>
body{margin:0;padding:24px;background:#101114;color:#f5f5f7;font:14px/1.45 Inter,system-ui,sans-serif}
h1{font-size:22px;margin:0 0 4px}.meta{color:#acb0bb;margin:0 0 16px}
table{border-collapse:collapse;margin:0 0 24px}td,th{padding:4px 12px;border-bottom:1px solid #303239;text-align:right}td:first-child,th:first-child{text-align:left}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
article{background:#1c1e23;border-radius:14px;padding:12px;border:1px solid #303239}article.down{border-color:#e5484d}article.up{border-color:#79dfb4}
.imgs{display:flex;gap:8px}figure{margin:0;flex:1;min-width:0}img{width:100%;border-radius:9px;display:block}figcaption{color:#acb0bb;font-size:12px;margin-top:4px}
p{margin:8px 0 0}.prompt i{color:#ff802e;font-style:normal}.scores,.why{color:#acb0bb;font-size:12px}.miss{color:#ff9b8f;font-size:12px}.read{font-size:12px}
</style>
<h1>eval:image · ${esc(run.model)}</h1>
<p class="meta">seed ${esc(run.seed)}${run.enhance ? ` · enhance ${esc(run.enhance)}` : ''} · judge ${esc(run.judge)} · ${esc(run.gpu)} · ${esc(run.at)} · ${fmt(run.median_seconds)}s per image${prev ? ` · against ${esc(path.basename(prev.dir))}` : ''}</p>
<table><tr><th></th>${head}</tr>${prev ? row('before', prev.summary) : ''}${row(prev ? 'now' : 'all', run.summary)}${diff ? `<tr><td>change</td>${axes.map(k => `<td>${diff.delta[k] === undefined ? '-' : (diff.delta[k] >= 0 ? '+' : '') + diff.delta[k].toFixed(2)}</td>`).join('')}</tr>` : ''}</table>
<table><tr><th>tag</th><th>total</th>${prev ? '<th>before</th>' : ''}</tr>${Object.entries(run.summary.byTag).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${fmt(v)}</td>${prev ? `<td>${fmt(prev.summary.byTag[k])}</td>` : ''}</tr>`).join('')}</table>
<main>
${cards}
</main></html>
`
}

/**
 * Resumo do --best: média do total pelo gabarito na escolhida, na primeira opção, na média das opções e na melhor de cada caso;
 * a diferença escolhida - primeira com o erro padrão (pares do mesmo pedido).
 * @param {any[]} list
 */
function bestReport(list) {
  const done = list.filter(r => r.options?.length && r.options.every((/** @type {any} */ o) => o.gold))
  const mean = (/** @type {number[]} */ v) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)
  const totals = done.map(r => r.options.map((/** @type {any} */ o) => o.gold.total))
  const diffs = done.map((r, i) => totals[i][r.picked] - totals[i][0])
  const avg = mean(diffs)
  const sd = Math.sqrt(mean(diffs.map(d => (d - avg) ** 2)) * (diffs.length / Math.max(1, diffs.length - 1)))
  const secs = list.map(r => Number(r.pickSeconds)).filter(Number.isFinite).sort((a, b) => a - b)
  return {
    cases: done.length,
    picked: mean(done.map((r, i) => totals[i][r.picked])),
    first: mean(totals.map(t => t[0])),
    mean: mean(totals.map(t => mean(t))),
    oracle: mean(totals.map(t => Math.max(...t))),
    gain: avg,
    se: sd / Math.sqrt(Math.max(1, diffs.length)),
    overMean: mean(done.map((r, i) => totals[i][r.picked] - mean(totals[i]))),
    up: diffs.filter(d => d > 0).length,
    down: diffs.filter(d => d < 0).length,
    same: diffs.filter(d => d === 0).length,
    noList: list.filter(r => r.options && !r.checklist).length,
    pickSeconds: secs[secs.length >> 1] ?? 0,
  }
}
