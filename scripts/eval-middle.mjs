// @ts-check
// Olhar o meio do vídeo pega gente a mais, ou outra pessoa, sem alarme falso? Hoje só o último quadro é conferido. Isto mede as perguntas
// que o quadro do storyboard já responde (checkFlawsSystem e checkShotSystem) em três instantes de vídeos marcados olhando. Só entra no app
// se passar: BAD_GOAL dos ruins pegos e GOOD_GOAL dos bons aceitos, nos vídeos guardados para a prova final.
//   1. --collect [pasta ...]: junta os vídeos dos filmes deste PC, e os das pastas (as do verify:studios, do verify:montage e do eval:side), numa
//      pasta nova em .verify/eval-middle, com uma tira de oito quadros de cada um. Sem a placa.
//   2. Olhando as tiras e o vídeo, preencha "label" em cases.json: "good", "people" (alguém a mais) ou "person" (virou outra pessoa). O que
//      não dá para dizer, ou outro defeito, fica null e não conta.
//   3. --measure <pasta>: pergunta ao modelo que vê e mostra o resultado de cada regra. Os vídeos de "final" não aparecem: só com --final,
//      uma vez, depois de escolhida a regra.
// Uso: npm run eval:middle -- --collect .verify/studios .verify/montage   |   -- --measure <pasta> [--final] [--model <arquivo>]
//      |   -- --test (a conta, sem a placa). Precisa do ffmpeg.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph } from '../src/engine/agent.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { checkFlawsPrompt, checkFlawsSystem, checkShotPrompt, checkShotSystem, readFlawsCheck, readShotCheck } from '../src/engine/director.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { studioEyes } from '../src/engine/textmodels.mjs'

const BAD_GOAL = 0.7
const GOOD_GOAL = 0.9
/** Menos vídeos que isto não provam nada. */
const ENOUGH = 100
const LOOKS = [0.25, 0.5, 0.75]
const LABELS = ['good', 'people', 'person']
const args = process.argv.slice(2)
const arg = (/** @type {string} */ k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined)

/** @typedef {{ people: boolean | null, person: boolean | null }} Look o que se viu num instante; null: sem resposta que dê para ler, ou sem folha */
/** @typedef {{ id: string, film: string, clip: string, plan: any, shot: number, sheets: Record<string, string>, label: string | null, final: boolean }} Case */

/** As regras em prova: em quantos dos três instantes o defeito tem de aparecer. @type {Record<string, (l: Look[]) => boolean>} */
const count = (/** @type {Look[]} */ l, /** @type {keyof Look} */ k) => l.filter(x => x[k] === true).length
const RULES = {
  'people in 1 look': l => count(l, 'people') >= 1,
  'people in 2 looks': l => count(l, 'people') >= 2,
  'people in 1 or person in 2': l => count(l, 'people') >= 1 || count(l, 'person') >= 2,
  'people in 2 or person in 2': l => count(l, 'people') >= 2 || count(l, 'person') >= 2,
}
/** @param {{ label: string | null, looks: Look[] }[]} rows @param {(l: Look[]) => boolean} rule */
const score = (rows, rule) => {
  const [bad, good] = [rows.filter(r => r.label && r.label !== 'good'), rows.filter(r => r.label === 'good')]
  // Sem nenhuma resposta lida, o vídeo não foi conferido: não é um bom aceito.
  const read = (/** @type {{ looks: Look[] }} */ r) => r.looks.some(x => x.people !== null || x.person !== null)
  return { caught: bad.filter(r => rule(r.looks)).length, bad: bad.length, kept: good.filter(r => read(r) && !rule(r.looks)).length, good: good.length }
}
/** Pelo filme, e não pelo vídeo: dois planos do mesmo filme têm a mesma pessoa e o mesmo lugar. Um terço fica para o fim. @param {string} film */
const keptForLast = film => createHash('sha256').update(film).digest()[0] % 3 === 0

const seconds = (/** @type {string} */ file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }))

if (args.includes('--test')) {
  const look = (/** @type {boolean | null} */ people, /** @type {boolean | null} */ person = false) => ({ people, person })
  const rows = [
    { label: 'people', looks: [look(false), look(true), look(false)] },
    { label: 'person', looks: [look(false), look(false, true), look(false, true)] },
    { label: 'good', looks: [look(false), look(false), look(false)] },
    { label: 'good', looks: [look(null, null), look(null, null), look(null, null)] },
    { label: null, looks: [look(true), look(true), look(true)] },
  ]
  const got = Object.values(RULES).map(r => Object.values(score(rows, r)).join('/')).join(' ')
  const want = '1/2/1/2 0/2/1/2 2/2/1/2 1/2/1/2'
  console.log(got === want ? 'ok' : `WRONG: ${got}, expected ${want}`)
  process.exit(got === want ? 0 : 1)
}

const { data } = enginePaths(framesHome())

if (args.includes('--collect')) {
  const dir = path.join(import.meta.dirname, '..', '.verify', 'eval-middle', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
  mkdirSync(dir, { recursive: true })
  /** @type {Case[]} */
  const cases = []
  const seen = new Set()
  /** @param {string} film @param {any} plan @param {number} shot @param {string} clip @param {Record<string, string>} sheets */
  const add = (film, plan, shot, clip, sheets) => {
    if (!existsSync(clip)) return
    // O mesmo vídeo aparece no Histórico e na pasta da prova.
    const id = createHash('sha256').update(readFileSync(clip)).digest('hex').slice(0, 10)
    if (seen.has(id)) return
    seen.add(id)
    const each = seconds(clip) / 8
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', clip, '-vf', `fps=1/${each},scale=360:-2,tile=8x1`, '-frames:v', '1', path.join(dir, `${id}.jpg`)])
    const { cast, places } = plan
    cases.push({ id, film, clip, plan: { cast, places, shots: [plan.shots[shot]] }, shot, sheets, label: null, final: keptForLast(film) })
  }
  /** @param {any} doc @param {string} files */
  const film = (doc, files) => {
    const at = (/** @type {string} */ f) => path.join(files, path.basename(f))
    const sheets = Object.fromEntries(Object.entries(doc.sheets ?? {}).filter(([, f]) => f && existsSync(at(String(f)))).map(([k, f]) => [k, at(String(f))]))
    doc.plan.shots.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
      // O vídeo refeito também vale: é onde os defeitos estão.
      const redone = history.filter(e => e.director === doc.id && e.shot === i && /\.mp4$/i.test(e.file)).map(e => e.file)
      for (const f of new Set([doc.clips?.[i], ...(s.versions ?? []).map((/** @type {any} */ v) => v.clip), ...redone])) if (f) add(doc.id, doc.plan, i, at(f), sheets)
    })
  }
  const book = path.join(data, 'frames-history.json')
  /** @type {any[]} */
  const history = existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : []
  const films = path.join(data, 'films')
  for (const f of existsSync(films) ? readdirSync(films).filter(f => f.endsWith('.json')) : []) film(JSON.parse(readFileSync(path.join(films, f), 'utf8')), path.join(data, 'output'))
  for (const root of args.slice(args.indexOf('--collect') + 1).filter(a => !a.startsWith('--')))
    for (const f of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      const file = path.join(root, f)
      if (path.basename(f) === 'doc.json') film(JSON.parse(readFileSync(file, 'utf8')).doc, path.join(path.dirname(file), 'planos'))
      // O verify:studios guarda <studio>.json e cada plano em <studio>-<n>.mp4, sem as folhas.
      if (/^(?:drama|clip|anime|ad)\.json$/.test(path.basename(f))) {
        const doc = JSON.parse(readFileSync(file, 'utf8'))
        doc.plan.shots.forEach((/** @type {any} */ _, /** @type {number} */ i) => add(doc.id, doc.plan, i, file.replace(/\.json$/, `-${i}.mp4`), {}))
      }
      if (path.basename(f) !== 'result.json') continue
      const rows = JSON.parse(readFileSync(file, 'utf8'))
      for (const r of Array.isArray(rows) ? rows : []) {
        if (!r.action || !/\.mp4$/i.test(r.clip ?? '')) continue
        const shot = { size: 'wide', cast: ['c1'], action: r.action, place: 'p1' }
        add(`${path.dirname(f)}-${r.name}`, { cast: [{ id: 'c1', name: r.name, look: '' }], places: [], shots: [shot] }, 0, path.join(path.dirname(file), r.clip), {})
      }
    }
  writeFileSync(path.join(dir, 'cases.json'), JSON.stringify(cases, null, 1))
  const row = (/** @type {Case} */ c) => `<p>${c.id}, ${c.plan.shots[0].cast.length} in the cast: ${c.plan.shots[0].action} <a href="file:///${c.clip.replaceAll('\\', '/')}">video</a></p><img src="${c.id}.jpg">`
  writeFileSync(path.join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:middle</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}img{max-width:100%}a{color:#f93}</style>${cases.map(row).join('')}`)
  console.log(`${cases.length} videos of ${new Set(cases.map(c => c.film)).size} films, ${cases.filter(c => c.final).length} kept for the end. Fill in the labels: ${path.relative(process.cwd(), path.join(dir, 'cases.json'))}`)
  process.exit()
}

const dir = arg('--measure')
if (!dir) throw new Error('Use --collect, --measure <folder> or --test.')
const last = args.includes('--final')
/** @type {Case[]} */
const all = JSON.parse(readFileSync(path.join(dir, 'cases.json'), 'utf8'))
const odd = all.filter(c => c.label !== null && !LABELS.includes(c.label))
if (odd.length) throw new Error(`Unknown labels: ${odd.map(c => `${c.id} ${c.label}`).join(', ')}`)
const cases = all.filter(c => c.label && c.final === last)
if (!cases.length) throw new Error('No labeled videos.')
const labeled = all.filter(c => c.label).length
if (labeled < ENOUGH) console.log(`Only ${labeled} labeled videos: ${ENOUGH} are needed for an answer.`)

const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
const input = path.join(data, 'input')
/** @type {string[]} */
const used = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const asked = arg('--model')
  const eyes = asked ? { name: have.find(f => path.basename(f) === asked), type: 'stable_diffusion' } : studioEyes(have, vram).sharp
  if (!eyes?.name) throw new Error('No vision model for the Studio.')
  /** @param {string} system @param {string} prompt @param {number} max @param {{ file: string, mp: number }[]} images */
  const ask = async (system, prompt, max, images) => {
    const seen = images.map(i => ({ ...i, folder: /** @type {const} */ ('input') }))
    /** @type {unknown} */
    let answer = ''
    await runGraph(engine.url, brainGraph(String(eyes.name), eyes.type, system, prompt, { images: seen, max }), undefined, undefined, undefined, undefined, { onOutputs: x => (answer = x.out?.text?.[0]) })
    return answer
  }
  /** @param {string} from @param {string} name @param {string[]} [cut] */
  const put = (from, name, cut = []) => {
    const file = `eval-middle-${name}.png`
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...cut, '-i', from, '-frames:v', '1', path.join(input, file)])
    used.push(file)
    return file
  }
  const rows = []
  const started = Date.now()
  for (const c of cases) {
    const shot = c.plan.shots[0]
    // Como no app: só entra na pergunta quem tem folha.
    const cast = shot.cast.filter((/** @type {string} */ id) => c.sheets[id])
    const sheets = cast.map((/** @type {string} */ id) => ({ file: put(c.sheets[id], `${c.id}-${id}`), mp: 0.5 }))
    const length = seconds(c.clip)
    /** @type {Look[]} */
    const looks = []
    for (const at of LOOKS) {
      const file = put(c.clip, `${c.id}-${at * 100}`, ['-ss', String(length * at)])
      const flaws = readFlawsCheck(await ask(checkFlawsSystem, checkFlawsPrompt, 120, [{ file, mp: 1 }]), c.plan, shot)
      const who = cast.length ? readShotCheck(await ask(checkShotSystem, checkShotPrompt(c.plan, { ...shot, cast }), 240, [...sheets, { file, mp: 0.5 }]), shot.size) : null
      looks.push({ people: flaws && flaws.includes('people'), person: who && !who.ok })
    }
    rows.push({ id: c.id, label: c.label, looks })
    console.log(`${c.id} ${String(c.label).padEnd(6)} people ${looks.map(l => (l.people === null ? '?' : Number(l.people))).join('')} person ${looks.map(l => (l.person === null ? '?' : Number(l.person))).join('')}`)
  }
  writeFileSync(path.join(dir, last ? 'final.json' : 'result.json'), JSON.stringify({ eyes: path.basename(String(eyes.name)), rows }, null, 1))
  console.log(`${path.basename(String(eyes.name))}, ${((Date.now() - started) / 1000 / cases.length).toFixed(1)} s per video`)
  let passed = false
  for (const [name, rule] of Object.entries(RULES)) {
    const s = score(rows, rule)
    const ok = s.bad > 0 && s.good > 0 && s.caught / s.bad >= BAD_GOAL && s.kept / s.good >= GOOD_GOAL
    passed ||= ok
    console.log(`${ok ? 'pass' : 'FAIL'} ${name}: caught ${s.caught}/${s.bad} (goal ${BAD_GOAL * 100}%), accepted ${s.kept}/${s.good} (goal ${GOOD_GOAL * 100}%)`)
  }
  if (!passed) process.exitCode = 1
} finally {
  for (const f of used) rmSync(path.join(input, f), { force: true })
  await engine.stop()
}
