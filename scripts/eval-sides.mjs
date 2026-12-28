// @ts-check
// Numa conversa, cada um fica do mesmo lado do quadro de um plano para o outro (sidesText em director.mjs)? Cinco duplas, cada uma com as
// folhas e o lugar feitos no Klein, e quatro planos: aberto e médio com os dois, e um fechado de cada um falando. Cada quadro sai com o
// texto de antes (sem o lado) e o de agora, nas mesmas seeds. Quem conta é quem olha a página em .verify/eval-sides/<rodada>: a troca de
// lado nos planos com os dois, para onde olha quem fala, e se o rosto continua inteiro com a boca à vista.
// Metas: o lado certo em 90% dos planos com os dois, e pelo menos 15 pontos acima de antes; os fechados não podem piorar.
// Uso: npm run eval:sides [-- --n 5] [--seeds 2]. Precisa do app fechado e do Klein.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, filmSize, frameText, leftToRight, placeCrop, placeText, SHEET_SIZE, sidesText, stillPrompt } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'

const arg = (/** @type {string} */ k, /** @type {number} */ or) => (process.argv.includes(k) ? Number(process.argv[process.argv.indexOf(k) + 1]) : or)
/** Quem fica à esquerda vem primeiro. @type {[any, any, string, [string, string, string, string]][]} */
const PAIRS = [
  [['Helena', 'oval face, tired eyes', 'long black hair', 'red wool coat'], ['Rui', 'square face, short beard', 'short gray hair', 'white shirt'], 'an old living room with a green sofa and a tall window', ['Helena and Rui argue beside the sofa', 'Rui holds out an envelope and Helena stares at it', 'Helena shakes her head slowly', 'Rui lowers his eyes and swallows']],
  [['Mei', 'round face, thin eyebrows', 'black bob', 'gray business suit'], ['Oscar', 'long face, glasses', 'curly brown hair', 'blue delivery jacket'], 'a modern office lobby with glass walls and plants', ['Mei and Oscar face each other near the reception desk', 'Oscar puts a small box on the desk in front of Mei', 'Mei raises one eyebrow', 'Oscar takes a deep breath']],
  [['Amara', 'heart-shaped face, dark brown skin', 'long braids', 'white nurse uniform'], ['Viktor', 'pale thin face', 'blond hair combed back', 'striped hospital pajamas'], 'a hospital room at night with a bed and a dim lamp', ['Amara stands and Viktor sits on the edge of the bed', 'Viktor grabs the wrist of Amara', 'Amara holds back tears', 'Viktor leans forward, desperate']],
  [['Diego', 'broad face, mustache', 'black slicked hair', 'brown leather apron'], ['Lucia', 'narrow face, freckles', 'red ponytail', 'yellow dress'], 'a small bakery kitchen with a wooden table and an oven', ['Diego and Lucia stand at the table covered in flour', 'Lucia throws a cloth on the table and Diego steps back', 'Diego clenches his jaw', 'Lucia smiles for the first time']],
  [['Yuki', 'soft round face', 'long straight brown hair', 'school uniform with a navy blazer'], ['Kenji', 'angular face', 'messy black hair', 'black hooded sweatshirt'], 'a rooftop at sunset with a wire fence and the city behind', ['Yuki and Kenji stand by the fence in the wind', 'Kenji gives Yuki a folded paper', 'Yuki covers half of her smile and lifts her chin', 'Kenji looks up, surprised']],
]
const home = framesHome()
const { data } = enginePaths(home)
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const run = path.join('.verify', 'eval-sides', new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-'))
mkdirSync(run, { recursive: true })
const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {string[]} */
const made = []
/** @type {any[]} */
const rows = []
const page = []
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  const encoder = EDIT_ENCODERS.map(e => have.find((/** @type {string} */ f) => path.basename(f) === e)).find(Boolean)
  if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
  const draw = async (/** @type {any} */ graph, /** @type {string} */ to) => {
    const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder)
    if (!out) throw new Error('The engine returned nothing.')
    made.push(path.join(data, 'output', out.filename))
    copyFileSync(path.join(data, 'output', out.filename), path.join(run, to))
    return `${out.filename} [output]`
  }
  const [width, height] = filmSize('9:16')
  const [w, h] = SHEET_SIZE
  for (const [n, [a, b, look, actions]] of PAIRS.slice(0, arg('--n', PAIRS.length)).entries()) {
    const cast = [a, b].map(([name, face, hair, outfit], i) => ({ id: `c${i + 1}`, name, look: `${face}, ${hair}, ${outfit}`, traits: { face, hair, outfit } }))
    const plan = /** @type {any} */ ({ studio: 'drama', look: 'Cinematic film still, natural colors, soft film grain.', cast, places: [{ id: 'p1', name: 'Place', look }] })
    const two = ['c1', 'c2']
    plan.shots = actions.map((action, i) => ({ seconds: 4, size: ['wide', 'medium', 'close', 'close'][i], camera: 'static', place: 'p1', cast: i < 2 ? (i ? [...two].reverse() : two) : [two[i - 2]], action, beat: action, after: 'cut', line: i < 2 ? null : { who: two[i - 2], text: 'x' } }))
    const sheets = []
    for (const [i, c] of cast.entries()) sheets.push({ image: await draw(stillPrompt({ text: castText(c, plan.look), encoder, seed: 7000 + n * 10 + i, width: w, height: h, refs: [] }), `${n}-sheet${i + 1}.png`), width: w, height: h, kind: /** @type {const} */ ('character') })
    const place = { image: await draw(stillPrompt({ text: placeText(plan.places[0], plan.look), encoder, seed: 7005 + n * 10, width, height, refs: [] }), `${n}-place.png`), width, height, kind: /** @type {const} */ ('style') }
    for (let k = 0; k < arg('--seeds', 2); k++)
      for (const [i, shot] of plan.shots.entries()) {
        const now = frameText(plan, shot, true)
        const said = sidesText(plan, shot)
        if (!said || !now.includes(said)) throw new Error(`No side in shot ${i + 1} of pair ${n}.`)
        const crop = placeCrop(plan, i, place)
        const refs = (/** @type {string[]} */ ids) => [...ids.map(id => sheets[two.indexOf(id)]), { ...place, ...(crop ? { crop } : {}) }]
        // Como era: as folhas e as fichas na ordem do plano, sem a frase do lado.
        const old = shot.cast.length === 2 ? { ...plan, cast: shot.cast.map((/** @type {string} */ id) => cast[two.indexOf(id)]) } : plan
        const before = frameText(old, shot, true).replace(`${sidesText(old, shot)} `, '')
        const files = []
        for (const [variant, text, ids] of /** @type {[string, string, string[]][]} */ ([['before', before, shot.cast], ['now', now, leftToRight(plan, shot)]])) {
          const to = `${n}-s${k + 1}-${shot.size}${i + 1}-${variant}.png`
          await draw(stillPrompt({ text, encoder, seed: 7100 + n * 100 + k * 10 + i, width, height, refs: refs(ids) }), to)
          files.push(to)
        }
        rows.push({ pair: n, seed: k + 1, shot: i + 1, size: shot.size, said, files })
        page.push(`<div><p>${said}</p>${files.map(f => `<figure><img src="${f}"><figcaption>${f}</figcaption></figure>`).join('')}</div>`)
        console.log(`${n} seed ${k + 1} shot ${i + 1}`)
      }
  }
} finally {
  writeFileSync(path.join(run, 'result.json'), JSON.stringify(rows, null, 1))
  writeFileSync(path.join(run, 'index.html'), `<!doctype html><meta charset="utf-8"><title>eval:sides</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px;display:flex;flex-wrap:wrap;gap:24px}figure{display:inline-block;margin:0 6px 0 0}img{height:420px}</style>${page.join('')}`)
  await engine.stop()
  for (const f of made) rmSync(f, { force: true })
  console.log(`result: ${run}`)
}
