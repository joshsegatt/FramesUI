// Mede o Modo Diretor no motor, sem o app (feche o FramesUI antes: a placa fica com este script).
// 1. Roteiros: o modelo de texto local (o primeiro de BRAINS que cabe na placa, como no app) escreve o roteiro de ideias em vários
//    idiomas, gêneros, formatos e durações; conta quantos saem certos em até 3 respostas (como o app tenta), o tempo, os planos, a
//    soma dos segundos e quantos itens da ficha de cada personagem vieram; a última ideia usa um personagem salvo (Elementos), que
//    tem de estar no filme. Meta: PLAN_GOAL.
// 2. --film: um filme inteiro pelo mesmo caminho do app, a partir do roteiro da primeira ideia (ou de --idea): folha de cada
//    personagem e de cada lugar no Klein, o primeiro quadro de cada plano com as folhas de referência (ou o último quadro do plano
//    anterior, quando ele continua), a conferência de cada quadro pelo modelo que vê (refeito uma vez quando reprova), um vídeo
//    por plano no Wan 2.2 5B e a montagem no motor. Mede o tempo de cada etapa e quantos quadros passaram de primeira.
// Resultado, imagens e vídeos em .verify/eval-director/<rodada>/ (saem da pasta do motor e nunca entram no Histórico).
// 3. --only clips: o lugar segura no vídeo? Para cada ideia de CLIP_IDEAS, o roteiro, as folhas e o primeiro quadro dos planos que
//    mexem (câmera ou gente andando); cada quadro vira vídeo com o texto de antes (sem o lugar) e o de agora, nas mesmas seeds. O
//    último quadro de cada vídeo é conferido contra a imagem do lugar (checkPlaceSystem); faixas de quadros e uma página em
//    clips.html para olhar. Também guarda o quadro de antes e o de agora (frameText) de cada plano.
// 4. --only gold: mede a conferência do lugar contra test/director-evals/place-gold.json (quadros rotulados olhando).
// 5. --studio anime|drama|ad|clip|all: os roteiros dos outros studios (STUDIO_IDEAS), com as regras de cada um (falas, produto, canto).
//    --studio stories: as dez histórias prontas do Drama (stories.mjs), nos 8 idiomas, e quantas viradas de momento caem num corte (até 1 s de diferença). --shift 3: cada
//    história noutro idioma.
//    --studio series: um episódio de Drama e o seguinte (series.mjs): vale quando o segundo traz alguém do primeiro e não repete um plano dele.
//    --studio long: o episódio de 60 s do Drama nos 8 idiomas, e quantos planos repetem outro.
//    --studio fight: só as lutas do Anime (carga, golpe e depois; o tempo de cada plano sai na lista).
// Uso: npm run eval:director [-- --film] [--studio all] [--only plans|film|clips|gold] [--n <ideias>] [--idea "<texto>"] [--seconds 15] [--format 9:16] [--seeds 2]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { brainGraph, EYES } from '../src/engine/agent.mjs'
import { brainsFor, FILM_EYES, pickBrain } from '../src/engine/textmodels.mjs'
import { options, runGraph } from '../src/engine/client.mjs'
import { castText, craftErrors, placeCrop, checkFlawsPrompt, checkFlawsSystem, checkPlacePrompt, checkPlaceSystem, checkShotPrompt, checkShotSystem, directorPrompt, directorSystem, DRIFT_NEGATIVE, filmSize, frameText, joinPrompt, keepSaved, lastFramePrompt, leftToRight, motionText, placeText, readDirector, readFlawsCheck, readPlaceCheck, readShotCheck, sameAction, scriptTokens, SHEET_SIZE, stillPrompt, TRAITS } from '../src/engine/director.mjs'
import { EDIT_ENCODERS } from '../src/engine/edit.mjs'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { memoryArgs, memoryMode, startEngine } from '../src/engine/run.mjs'
import { isFight, SPOKEN, wrongTongue } from '../src/engine/studios.mjs'
import { asEpisode, episodeText, membersOf, nextEpisode, retold } from '../src/engine/series.mjs'
import { STORIES, storySeconds, storyText } from '../src/engine/stories.mjs'
import { LANGS, setLang } from '../src/i18n.mjs'
import { REPLY_LANGS } from '../src/engine/agent.mjs'
import { VIDEO_TEMPLATE, videoPrompt } from '../src/engine/video.mjs'

const PLAN_GOAL = 0.85
// A conferência do lugar: pega quantos quadros fora do lugar e aceita quantos certos (como o juiz do eval:image).
const PLACE_CATCH_GOAL = 0.7
const PLACE_ACCEPT_GOAL = 0.9
/** O pedaço da imagem do lugar que o app manda em cada plano. @param {any} plan @param {number} i @param {number} width @param {number} height */
const crop = (plan, i, width, height) => {
  const at = placeCrop(plan, i, { width, height })
  return at ? { crop: at } : {}
}
const FLAWS_ACCEPT_GOAL = 0.8
/** As ideias do --only clips: histórias diferentes da do exemplo do roteiro, com gente andando, porta, rua e chuva. */
const CLIP_IDEAS = [
  { lang: 'English', idea: 'a lone astronaut finds a glowing door in the desert and steps through it, cinematic and mysterious', seconds: 15, format: '9:16' },
  { lang: 'Brazilian Portuguese', idea: 'uma menina corre na chuva para pegar o último ônibus da noite, suspense e alívio no fim', seconds: 15, format: '9:16' },
  { lang: 'English', idea: 'an old lighthouse keeper climbs the stairs of his lighthouse in a storm to fix the lamp, then watches a ship pass safely', seconds: 15, format: '16:9' },
]

const args = process.argv.slice(2)
const arg = (/** @type {string} */ name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined)
const only = arg('--only') ?? (args.includes('--film') ? 'all' : 'plans')
const n = Number(arg('--n')) || Infinity

/** Ideias: idioma da resposta, duração e formato. Sem pedido do banco do eval:image. */
const IDEAS = [
  { lang: 'English', idea: 'a lone astronaut finds a glowing door in the desert and steps through it, cinematic and mysterious', seconds: 15, format: '9:16' },
  { lang: 'Brazilian Portuguese', idea: 'um pescador velho volta ao mar numa manhã de neblina e encontra algo brilhando na rede', seconds: 20, format: '16:9' },
  { lang: 'Brazilian Portuguese', idea: 'comercial de 15 segundos de um café artesanal, da torra à xícara, clima aconchegante', seconds: 15, format: '9:16' },
  { lang: 'Brazilian Portuguese', idea: 'uma menina corre na chuva para pegar o último ônibus da noite, suspense e alívio no fim', seconds: 30, format: '9:16' },
  { lang: 'English', idea: 'a chef plates a dessert in a busy restaurant kitchen, fast cuts, energetic', seconds: 12, format: '16:9' },
  { lang: 'English', idea: 'two old friends meet again on a train platform after many years, warm and emotional', seconds: 25, format: '16:9' },
  { lang: 'Spanish', idea: 'un ciclista sube una montaña al amanecer y llega a la cima justo cuando sale el sol', seconds: 20, format: '9:16' },
  { lang: 'Spanish', idea: 'una casa abandonada en el bosque, alguien entra con una linterna, terror', seconds: 15, format: '16:9' },
  { lang: 'French', idea: 'une fleuriste ouvre sa boutique un matin de printemps à Paris', seconds: 15, format: '9:16' },
  { lang: 'German', idea: 'ein Roboter repariert nachts eine alte Straßenlaterne in einer leeren Stadt', seconds: 20, format: '16:9' },
  { lang: 'Japanese', idea: '雪の降る夜、小さなラーメン屋に最後の客がやって来る', seconds: 15, format: '9:16' },
  { lang: 'Simplified Chinese', idea: '一只小狐狸在秋天的森林里寻找回家的路', seconds: 20, format: '16:9' },
  // Com um personagem salvo (Elementos, chamado com @ na ideia): ele tem de estar no filme, com a ficha salva.
  {
    lang: 'Brazilian Portuguese',
    idea: '@Mara volta ao deserto à noite e encontra a porta de luz apagada',
    seconds: 15,
    format: '9:16',
    saved: [{ kind: 'cast', name: 'Mara', look: 'a determined woman astronaut in her thirties', traits: { face: 'oval face, small scar on the left eyebrow', skin: 'warm light olive skin', eyes: 'dark brown almond eyes', hair: 'short black chin-length bob', outfit: 'worn white spacesuit with orange stripes, no helmet', feet: 'heavy white space boots' } }],
  },
].slice(0, n)

const COFFEE = 'The product: a matte black cylindrical coffee bag with a flat bottom, a folded top and a cream paper label on the front.'
const BOTTLE = 'The product: a tall clear glass water bottle with a bamboo cap and a thin green silicone ring near the base.'
const POP = 'The song: "bright pop song, female voice, synths, 110 bpm". Its words: "City lights are calling me home, I leave the past on the open road, sing it louder, never alone". The story follows them, but no words appear on screen.'
/** Ideias dos outros studios: extra é o que o app acrescenta ao pedido (o produto da foto, a música). */
const STUDIO_IDEAS = [
  { studio: 'anime', lang: 'Brazilian Portuguese', idea: 'uma garota de cabelo prateado corre pelos telhados para pegar o último trem voador', seconds: 15, format: '9:16' },
  { studio: 'anime', lang: 'Japanese', idea: '田舎の夏休み、少年が川で不思議な狐に出会う', seconds: 20, format: '16:9' },
  { studio: 'anime', lang: 'English', idea: 'two rival swordsmen face each other in a burning field, one of them lowers his sword', seconds: 15, format: '16:9' },
  { studio: 'anime', lang: 'Spanish', idea: 'una piloto de robot gigante defiende su ciudad al amanecer', seconds: 30, format: '16:9' },
  { studio: 'anime', lang: 'Brazilian Portuguese', idea: 'uma espadachim enfrenta um demônio de fogo no topo de um templo na chuva', seconds: 15, format: '9:16' },
  { studio: 'anime', lang: 'English', idea: 'two rival sorcerers battle over a frozen river at night, blue light against red light', seconds: 15, format: '16:9' },
  { studio: 'anime', lang: 'Japanese', idea: '廃駅で少年剣士と影の怪物が戦う、最後は一撃', seconds: 20, format: '9:16' },
  { studio: 'anime', lang: 'Spanish', idea: 'una boxeadora pelea contra un gigante de hierro en una fábrica abandonada', seconds: 15, format: '9:16' },
  { studio: 'anime', lang: 'French', idea: 'un moine affronte un dragon de vent au sommet d une montagne', seconds: 15, format: '16:9' },
  { studio: 'anime', lang: 'Russian', idea: 'бой девушки с молнией против каменного великана на мосту', seconds: 20, format: '16:9' },
  { studio: 'drama', lang: 'Brazilian Portuguese', idea: 'Helena descobre que a melhor amiga vai casar com o ex-marido dela', seconds: 20, format: '9:16' },
  { studio: 'drama', lang: 'Brazilian Portuguese', idea: 'o porteiro do prédio é o verdadeiro dono da empresa e o gerente humilha ele sem saber', seconds: 30, format: '9:16' },
  { studio: 'drama', lang: 'English', idea: 'a nurse recognizes the patient who ruined her family ten years ago', seconds: 15, format: '9:16' },
  { studio: 'drama', lang: 'Spanish', idea: 'un hombre vuelve a casa después de cinco años desaparecido y su hija no lo reconoce', seconds: 20, format: '9:16' },
  { studio: 'drama', lang: 'Japanese', idea: '亡くなったはずの社長が会議室に現れる', seconds: 15, format: '9:16' },
  { studio: 'drama', lang: 'French', idea: 'une avocate découvre que son client est son père', seconds: 20, format: '9:16' },
  { studio: 'ad', lang: 'Brazilian Portuguese', idea: 'café artesanal numa cozinha de fazenda ao amanhecer, clima aconchegante', seconds: 15, format: '9:16', extra: COFFEE },
  { studio: 'ad', lang: 'English', idea: 'a runner stops at the top of a hill and drinks, fresh and energetic', seconds: 15, format: '9:16', extra: BOTTLE },
  { studio: 'ad', lang: 'German', idea: 'Kaffee in einer stillen Berghütte im Winter', seconds: 10, format: '16:9', extra: COFFEE },
  { studio: 'ad', lang: 'Simplified Chinese', idea: '清晨的瑜伽课，安静又清新', seconds: 20, format: '9:16', extra: BOTTLE },
  { studio: 'clip', lang: 'Brazilian Portuguese', idea: 'uma cantora dirige à noite e volta para a cidade onde cresceu', seconds: 15, format: '9:16', extra: POP },
  { studio: 'clip', lang: 'English', idea: 'a singer performs alone on a rooftop while the city wakes up', seconds: 20, format: '16:9', extra: POP },
  { studio: 'clip', lang: 'French', idea: 'un chanteur traverse une fête foraine vide', seconds: 30, format: '9:16', extra: POP },
  { studio: 'clip', lang: 'Russian', idea: 'певица едет в ночном поезде и вспоминает лето', seconds: 20, format: '16:9', extra: POP },
]
/** As histórias prontas, uma por idioma, como o campo da ideia as recebe. Os textos do script voltam ao inglês. */
const storyIdeas = () => {
  const list = STORIES.map((s, i) => {
    const lang = Object.keys(LANGS)[(i + (Number(arg('--shift')) || 0)) % Object.keys(LANGS).length]
    setLang(lang)
    return { studio: 'drama', story: s.key, lang: REPLY_LANGS[lang] ?? 'English', idea: storyText(s, storySeconds(s)), seconds: storySeconds(s), beats: s.beats, format: '9:16' }
  })
  setLang('en')
  return list
}
/** Uma luta no Anime ganha as regras dela, como no app. @param {any} b */
/** O episódio de 60 s do Drama, um em cada idioma do app (--studio long). */
const LONG_IDEAS = [
  ['Brazilian Portuguese', 'uma costureira descobre que o vestido de noiva que está fazendo é para a noiva do próprio marido'],
  ['English', 'a night guard finds out the painting he protects was stolen from his grandmother'],
  ['Spanish', 'dos hermanas se reencuentran en la lectura del testamento de su padre'],
  ['French', 'un cuisinier reconnaît la recette de sa mère disparue dans un grand restaurant'],
  ['German', 'eine Lehrerin entdeckt, dass ihr neuer Schüler der Sohn ihres Rivalen ist'],
  ['Russian', 'врач узнаёт, что пациент без памяти раньше был её женихом'],
  ['Japanese', '新人の家政婦が、屋敷の主人の本当の娘だと気づかれる'],
  ['Simplified Chinese', '外卖员救了一位老人，才发现他是自己失散多年的爷爷'],
].map(([lang, idea]) => ({ studio: 'drama', lang, idea, seconds: 60, format: '9:16' }))
/** Planos que repetem outro: a mesma ação ou a mesma fala. @param {any[]} shots */
const repeats = shots => shots.filter((s, i) => shots.slice(0, i).some(x => sameAction(x.action, s.action) || (s.line && x.line?.text.toLowerCase() === s.line.text.toLowerCase()))).length
const isFightIdea = b => b.studio === 'anime' && isFight(b.idea)
/** O nome do idioma como em SPOKEN. @param {string} lang */
const spokenOf = lang => (lang === 'Simplified Chinese' ? SPOKEN['zh-CN'] : lang)
// --eyes <arquivo>: outro modelo que vê no lugar do de EYES, nas conferências.
const eyesArg = arg('--eyes')
const wantStudio = arg('--studio')
const CASES = /** @type {any[]} */ (wantStudio === 'stories' ? storyIdeas().slice(0, n) : wantStudio === 'series' ? [...STUDIO_IDEAS.filter(i => i.studio === 'drama'), ...LONG_IDEAS.map(i => ({ ...i, seconds: 20 }))].slice(0, n) : wantStudio === 'long' ? LONG_IDEAS.slice(0, n) : wantStudio ? STUDIO_IDEAS.filter(i => wantStudio === 'all' || i.studio === wantStudio || (wantStudio === 'fight' && isFight(i.idea))).slice(0, n) : IDEAS)
if (!CASES.length) throw new Error(`No ideas for the studio "${wantStudio}".`)

const end = (/** @type {string} */ t) => t.trim().replace(/[.\s]+$/, '')
/** O vídeo como era: sem o lugar. @param {any} plan @param {any} shot */
const motionBefore = (plan, shot) => {
  const now = motionText(plan, shot)
  const place = plan.places.find((/** @type {any} */ p) => p.id === shot.place)
  if (!place) return now
  const sentence = ` Setting: ${end(place.look)}. The whole shot stays in this same place: the background and the surroundings never change.`
  if (!now.includes(sentence)) throw new Error('motionBefore: the setting sentence changed, update the baseline')
  return now.replace(sentence, '')
}

const home = framesHome()
const { data, engine: engineDir } = enginePaths(home)
const outputDir = path.join(data, 'output')
const templatesDir = path.join(engineDir, '.venv', 'Lib', 'site-packages', 'comfyui_workflow_templates_json', 'templates')
const settings = existsSync(path.join(data, 'frames-settings.json')) ? JSON.parse(readFileSync(path.join(data, 'frames-settings.json'), 'utf8')) : {}
const vram = Number(settings.vramGb) || 0
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')
const runDir = path.join(import.meta.dirname, '..', '.verify', 'eval-director', stamp)
mkdirSync(runDir, { recursive: true })

const engine = await startEngine({ log: () => {}, extraArgs: memoryArgs(memoryMode(settings.memory ?? 'auto', vram), settings.gpu ?? '', vram) })
/** @type {Record<string, any>} */
const result = { stamp }
/** Arquivos que o script deixou na pasta do motor: vão para a rodada no fim. */
const made = new Set()
let failed = false
try {
  const have = await options(engine.url, 'CLIPLoader', 'clip_name')
  /** @param {[string, string][]} list */
  const pick = list => pickBrain(list, have, vram)
  /** @param {{ name?: string, type: string }} brain @param {string} system @param {string} prompt @param {number} max @param {any[]} [images] */
  const ask = async (brain, system, prompt, max, images = []) => {
    /** @type {unknown} */
    let answer
    await runGraph(engine.url, brainGraph(/** @type {string} */ (brain.name), brain.type, system, prompt, { images, max }), undefined, undefined, undefined, undefined, { onOutputs: o => (answer = o.out?.text?.[0]) })
    return String(answer ?? '')
  }
  // --model <arquivo> [--type <tipo>]: mede um candidato no lugar do que o app usaria.
  const wanted = arg('--model')
  const brain = pick(wanted ? [brainsFor('director').find(([file]) => file === wanted) ?? [wanted, arg('--type') ?? 'stable_diffusion']] : brainsFor('director'))
  if (!brain?.name) throw new Error('No local text model (brainsFor in src/engine/textmodels.mjs).')
  /** Roteiro como o app faz: até 3 respostas, com os problemas de volta. @param {{ lang: string, idea: string, seconds: number, format: any, saved?: any[], members?: any[], studio?: any, extra?: string, before?: any }} b */
  const planOf = async b => {
    const system = directorSystem({ lang: b.lang, studio: b.studio, fight: isFightIdea(b) })
    const first = () => directorPrompt(b.idea, b.format, b.seconds, b.members ?? b.saved ?? [], b.extra ?? '', isFightIdea(b) ? 'fast' : 'auto')
    let prompt = first()
    /** @type {any} */
    let read = null
    let tries = 0
    const answers = []
    for (tries = 1; tries <= 3; tries++) {
      const answer = await ask(brain, system, prompt, scriptTokens(b.seconds))
      answers.push(answer)
      read = readDirector(answer, { seconds: b.seconds, studio: b.studio, fight: isFightIdea(b), ...(tries < 3 ? { spoken: spokenOf(b.lang) } : { lenient: true }) })
      const again = read.plan && b.before && tries < 3 ? retold(read.plan, b.before, tries > 1) : []
      if ((read.plan && !again.length) || read.refused) break
      prompt = `${first()}\nYour last answer had these problems, fix them: ${[...(read.errors ?? []), ...again].join(' ')}`
    }
    if (read?.plan && b.saved?.length) read = { ...read, plan: keepSaved(read.plan, b.saved) }
    return { read, tries: Math.min(tries, 3), answers }
  }

  if (only === 'plans' || only === 'all') {
    console.log(`plans with ${path.basename(brain.name)}`)
    const plans = []
    for (const b of CASES) {
      const t = Date.now()
      let { read, tries, answers } = await planOf(b)
      const first = wantStudio === 'series' ? read?.plan : undefined
      if (first) {
        // Como o app: a ideia vazia, com o que já aconteceu no pedido.
        ;({ read, tries, answers } = await planOf({ ...b, idea: 'The story goes on', members: membersOf(first), before: first, extra: episodeText(first, nextEpisode({ plan: first })) }))
        if (read?.plan) {
          const next = asEpisode(read.plan, first)
          const again = retold(next, first)
          const back = next.cast.some((/** @type {any} */ c) => first.cast.some((/** @type {any} */ x) => x.name.toLowerCase() === c.name.toLowerCase()))
          console.log(`     1: ${first.title}: ${first.logline}\n     2: ${next.title}: ${next.logline}`)
          read = again.length || !back ? { errors: [back ? `repeats the episode before: ${again.join(' / ')}` : 'nobody from the episode before'] } : { plan: next }
        }
      }
      const seconds = (Date.now() - t) / 1000
      // O personagem salvo tem de estar no filme (o nome é o que liga a ficha salva).
      const lost = (b.saved ?? []).filter((/** @type {any} */ e) => !read?.plan?.[e.kind].some((/** @type {any} */ m) => m.name.toLowerCase() === e.name.toLowerCase())).map((/** @type {any} */ e) => e.name)
      // Fala noutra língua que não a da pessoa: o roteiro passa na conferência na 3ª resposta, mas não conta como certo.
      const foreign = (read?.plan?.shots ?? []).filter((/** @type {any} */ s) => s.line && wrongTongue(s.line.text, spokenOf(b.lang))).map((/** @type {any} */ s) => s.line.text)
      const plan = lost.length || foreign.length ? null : read?.plan
      if (foreign.length) read = { errors: [`lines in another language: ${foreign.join(' / ')}`] }
      if (lost.length) read = { errors: [`saved element not in the film: ${lost.join(', ')}`] }
      // Quantos itens da ficha o modelo preencheu, de 9 por personagem.
      const traits = plan?.cast.length ? plan.cast.reduce((/** @type {number} */ s, /** @type {any} */ c) => s + Object.keys(c.traits ?? {}).length, 0) / plan.cast.length : 0
      const total = plan ? plan.shots.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.seconds, 0) : 0
      const sizes = plan ? plan.shots.map((/** @type {any} */ s) => `${s.size}/${s.camera}/${s.angle ?? 'eye'}/${Object.values(s.feel ?? {})[0] ?? '-'}${s.after === 'continue' ? '+' : ''}`) : []
      // Regras de montagem que sobraram na 3ª resposta (o app aceita o filme assim mesmo).
      const craft = plan ? craftErrors(plan.shots, b.studio ?? 'cinema', plan.cast.length, isFightIdea(b)) : []
      if (craft.length) console.log(`     craft: ${craft.join(' ')}`)
      plans.push({ ...b, craft, ok: !!plan, tries, seconds, total, sizes, traits, errors: plan ? [] : (read?.errors ?? [read?.refused]), plan, ...(first ? { first } : {}), answers })
      console.log(`${plan ? 'ok ' : 'FAIL'} ${b.lang.slice(0, 10).padEnd(10)} ${b.seconds}s->${total}s ${tries}x ${seconds.toFixed(1)}s ${plan ? `${plan.genre} cast ${plan.cast.length} (${traits.toFixed(1)}/${TRAITS.length} traits) places ${plan.places.length} [${sizes.join(' ')}]` : (read?.errors ?? [read?.refused]).slice(0, 2).join(' ')}`)
    }
    // O que é de cada studio, para olhar: as falas, onde o produto aparece e quem canta.
    for (const p of plans.filter(p => p.studio && p.plan)) {
      const own = p.plan.shots.map((/** @type {any} */ s) => (p.studio === 'drama' ? `${s.seconds}s ${s.line ? `${s.line.who}: ${s.line.text}` : '-'}` : p.studio === 'ad' ? (s.product ? 'P' : '-') : p.studio === 'clip' ? `${s.seconds}s${s.sings ? ' sings' : ''}` : `${s.fx ? `[${s.fx}] ` : ''}${s.action}`))
      const cuts = p.plan.shots.map((/** @type {any} */ _, /** @type {number} */ i) => p.plan.shots.slice(0, i).reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.seconds, 0))
      const turns = (p.beats ?? []).slice(1).map((/** @type {any} */ _, /** @type {number} */ i) => p.beats.slice(0, i + 1).reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0))
      const met = turns.filter((/** @type {number} */ at) => cuts.some((/** @type {number} */ c) => Math.abs(c - at) <= 1)).length
      console.log(`  ${p.studio} "${p.plan.title}"${turns.length ? ` moments ${met}/${turns.length}` : ''}: ${own.join(' | ')}`)
    }
    if (wantStudio === 'long') console.log(`long: ${plans.map(p => (p.plan ? `${p.plan.shots.length} shots, ${repeats(p.plan.shots)} repeated` : 'no plan')).join(' | ')}`)
    const ok = plans.filter(p => p.ok).length / plans.length
    console.log(`plans: ${(ok * 100).toFixed(0)}% ok (goal ${PLAN_GOAL * 100}%), ${(plans.reduce((s, p) => s + p.tries, 0) / plans.length).toFixed(2)} answers per plan, ${(plans.reduce((s, p) => s + p.seconds, 0) / plans.length).toFixed(1)} s per plan`)
    result.plans = { model: path.basename(brain.name), ok, cases: plans }
    if (ok < PLAN_GOAL) failed = true
  }

  if (only === 'film' || only === 'all') {
    const b = { ...IDEAS[0], ...(arg('--idea') ? { idea: String(arg('--idea')), lang: 'English' } : {}), ...(arg('--seconds') ? { seconds: Number(arg('--seconds')) } : {}), ...(arg('--format') ? { format: String(arg('--format')) } : {}) }
    const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
    if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
    const eyes = pick(eyesArg ? [[eyesArg, 'stable_diffusion']] : FILM_EYES)
    const t0 = Date.now()
    const { read } = await planOf(b)
    if (!read?.plan) throw new Error(`No film plan: ${JSON.stringify(read?.errors ?? read?.refused)}`)
    /** @type {import('../src/engine/director.mjs').FilmPlan} */
    const plan = read.plan
    const times = { plan: (Date.now() - t0) / 1000, sheets: 0, frames: 0, checks: 0, clips: 0, join: 0 }
    console.log(`film "${plan.title}" ${plan.genre}, ${plan.shots.length} shots, look: ${plan.look}`)
    let seed = 7000
    /** @param {Record<string, any>} graph @param {RegExp} kind */
    const make = async (graph, kind = /\.png$/i) => {
      const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
      if (!out) throw new Error('The engine returned nothing.')
      made.add(out.filename)
      return out.filename
    }
    const [w, h] = filmSize(/** @type {any} */ (b.format))
    // Elenco: folha de cada personagem e imagem de cada lugar.
    let t = Date.now()
    /** @type {Record<string, string>} */
    const sheets = {}
    for (const c of plan.cast) sheets[c.id] = await make(stillPrompt({ text: castText(c, plan.look), encoder, seed: seed++, width: SHEET_SIZE[0], height: SHEET_SIZE[1], refs: [] }))
    for (const p of plan.places) sheets[p.id] = await make(stillPrompt({ text: placeText(p, plan.look), encoder, seed: seed++, width: w, height: h, refs: [] }))
    times.sheets = (Date.now() - t) / 1000
    console.log(`cast and places: ${Object.keys(sheets).length} in ${times.sheets.toFixed(0)} s`)
    // Storyboard, conferência e vídeo, plano a plano (o "continue" precisa do vídeo do plano anterior).
    const template = JSON.parse(readFileSync(path.join(templatesDir, `${VIDEO_TEMPLATE}.json`), 'utf8'))
    const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
    /** @type {{ frame: string, clip: string, check: any, redone: boolean, from: 'refs' | 'last' }[]} */
    const shots = []
    for (const [i, shot] of plan.shots.entries()) {
      const prev = shots[i - 1]
      t = Date.now()
      /** @type {string} */
      let frame
      let from = /** @type {'refs' | 'last'} */ ('refs')
      const refs = [
        ...leftToRight(plan, shot).map(id => ({ image: `${sheets[id]} [output]`, width: SHEET_SIZE[0], height: SHEET_SIZE[1], kind: /** @type {const} */ ('character') })),
        ...(sheets[shot.place] ? [{ image: `${sheets[shot.place]} [output]`, width: w, height: h, kind: /** @type {const} */ ('style'), ...crop(plan, i, w, h) }] : []),
      ].slice(0, 3)
      const newFrame = () => make(stillPrompt({ text: frameText(plan, shot, shot.cast.length > 0), encoder, seed: seed++, width: w, height: h, refs }))
      if (prev && plan.shots[i - 1].after === 'continue') {
        frame = await make(lastFramePrompt(prev.clip))
        from = 'last'
      } else frame = await newFrame()
      times.frames += (Date.now() - t) / 1000
      // Conferência contra as folhas (só com personagem e com o modelo que vê); reprovado, refaz uma vez.
      let check = null
      let redone = false
      if (eyes?.name && shot.cast.length && from === 'refs') {
        t = Date.now()
        const see = () => ask(eyes, checkShotSystem, checkShotPrompt(plan, shot), 240, [...shot.cast.map(id => ({ file: sheets[id], mp: 0.5 })), { file: frame, mp: 0.5 }])
        check = { ...readShotCheck(await see(), shot.size) }
        if (check.ok === false) {
          frame = await newFrame()
          redone = true
          check = { first: check, ...readShotCheck(await see(), shot.size) }
        }
        times.checks += (Date.now() - t) / 1000
      }
      t = Date.now()
      const built = videoPrompt(template, objectInfo, { prompt: motionText(plan, shot), format: b.format, quality: 'full', seconds: shot.seconds, seed: seed++, image: `${frame} [output]` })
      const clip = await make(built.prompt, /\.(mp4|webm)$/i)
      times.clips += (Date.now() - t) / 1000
      shots.push({ frame, clip, check, redone, from })
      console.log(`shot ${i + 1} ${shot.size}/${shot.camera} ${shot.seconds}s from ${from}${check ? ` check ${check.ok}${redone ? ` (redone: ${check.first?.why})` : ''}` : ''} -> ${clip}`)
    }
    t = Date.now()
    const film = await make(joinPrompt(shots.map(s => s.clip)), /\.(mp4|webm)$/i)
    times.join = (Date.now() - t) / 1000
    const checked = shots.filter(s => s.check)
    console.log(`film: ${film}; first-pass ok ${checked.filter(s => !s.redone).length}/${checked.length}; times ${JSON.stringify(Object.fromEntries(Object.entries(times).map(([k, v]) => [k, Math.round(v)])))} s, total ${Math.round((Date.now() - t0) / 1000)} s`)
    result.film = { idea: b, plan, sheets, shots, film, times }
  }
  if (only === 'clips') {
    const encoder = EDIT_ENCODERS.map(e => have.find(f => path.basename(f) === e)).find(Boolean)
    if (!encoder) throw new Error('No FLUX.2 Klein text encoder.')
    const eyes = pick(eyesArg ? [[eyesArg, 'stable_diffusion']] : FILM_EYES)
    if (!eyes?.name) throw new Error('No vision model (EYES).')
    const seeds = Number(arg('--seeds')) || 2
    const template = JSON.parse(readFileSync(path.join(templatesDir, `${VIDEO_TEMPLATE}.json`), 'utf8'))
    const objectInfo = await (await fetch(`${engine.url}/object_info`)).json()
    /** @param {Record<string, any>} graph @param {RegExp} kind */
    const make = async (graph, kind = /\.png$/i) => {
      const out = (await runGraph(engine.url, graph)).find(o => o.type === 'output' && !o.subfolder && kind.test(o.filename))
      if (!out) throw new Error('The engine returned nothing.')
      made.add(out.filename)
      return out.filename
    }
    // O texto do quadro de antes: o lugar no fim, sem a frase de regra.
    const frameBefore = (/** @type {any} */ plan, /** @type {any} */ shot, /** @type {boolean} */ sheets) => {
      const now = frameText(plan, shot, sheets)
      const place = plan.places.find((/** @type {any} */ p) => p.id === shot.place)
      if (!place) return now
      const rule = `Setting: ${end(place.look)}. The action happens in this place, and every object it names is the one described here; nothing else is added. `
      if (!now.includes(rule)) throw new Error('frameBefore: the setting sentence changed, update the baseline')
      return now.replace(rule, '').replace(` Look: ${end(plan.look)}.`, ` Setting: ${end(place.look)}. Look: ${end(plan.look)}.`)
    }
    const cases = []
    let seed = 9100
    for (const b of CLIP_IDEAS.slice(0, n)) {
      const { read } = await planOf(b)
      if (!read?.plan) throw new Error(`No film plan for "${b.idea}": ${JSON.stringify(read?.errors ?? read?.refused)}`)
      const plan = read.plan
      const [w, h] = filmSize(/** @type {any} */ (b.format))
      /** @type {Record<string, string>} */
      const sheets = {}
      for (const c of plan.cast) sheets[c.id] = await make(stillPrompt({ text: castText(c, plan.look), encoder, seed: seed++, width: SHEET_SIZE[0], height: SHEET_SIZE[1], refs: [] }))
      for (const p of plan.places) sheets[p.id] = await make(stillPrompt({ text: placeText(p, plan.look), encoder, seed: seed++, width: w, height: h, refs: [] }))
      // Os planos que mais levam a outro lugar: câmera que anda ou gente que anda, corre, entra ou sobe.
      const moving = plan.shots
        .map((/** @type {any} */ s, /** @type {number} */ i) => ({ s, i, score: (['tracking', 'orbit', 'handheld', 'pan_left', 'pan_right', 'push_in', 'pull_out'].includes(s.camera) ? 2 : 0) + (/\b(walk|run|enter|step|climb|go|reach|open|cross|follow)/i.test(s.action) ? 1 : 0) }))
        .sort((/** @type {any} */ a, /** @type {any} */ c) => c.score - a.score)
        .slice(0, 2)
      console.log(`"${plan.title}" [${plan.places.map((/** @type {any} */ p) => p.id + ': ' + p.look).join(' | ')}]`)
      for (const { s: shot, i } of moving) {
        const refs = [
          ...leftToRight(plan, shot).map((/** @type {string} */ id) => ({ image: `${sheets[id]} [output]`, width: SHEET_SIZE[0], height: SHEET_SIZE[1], kind: /** @type {const} */ ('character') })),
          ...(sheets[shot.place] ? [{ image: `${sheets[shot.place]} [output]`, width: w, height: h, kind: /** @type {const} */ ('style'), ...crop(plan, i, w, h) }] : []),
        ].slice(0, 3)
        const frameSeed = seed++
        const frameOld = await make(stillPrompt({ text: frameBefore(plan, shot, shot.cast.length > 0), encoder, seed: frameSeed, width: w, height: h, refs }))
        const frame = await make(stillPrompt({ text: frameText(plan, shot, shot.cast.length > 0), encoder, seed: frameSeed, width: w, height: h, refs }))
        const place = plan.places.find((/** @type {any} */ p) => p.id === shot.place)
        const clips = []
        for (let k = 0; k < seeds; k++) {
          const clipSeed = seed++
          for (const variant of /** @type {const} */ (['before', 'now'])) {
            const t = Date.now()
            const built = videoPrompt(template, objectInfo, { prompt: variant === 'now' ? motionText(plan, shot) : motionBefore(plan, shot), ...(variant === 'now' ? { avoid: DRIFT_NEGATIVE } : {}), format: b.format, quality: 'full', seconds: shot.seconds, seed: clipSeed, image: `${frame} [output]` })
            const clip = await make(built.prompt, /\.(mp4|webm)$/i)
            const last = await make(lastFramePrompt(clip))
            const check = place && sheets[place.id] ? readPlaceCheck(await ask(eyes, checkPlaceSystem, checkPlacePrompt(place), 120, [{ file: sheets[place.id], mp: 0.5 }, { file: last, mp: 0.5 }])) : null
            clips.push({ variant, seed: clipSeed, clip, last, check, seconds: (Date.now() - t) / 1000 })
            console.log(`  shot ${i + 1} ${shot.size}/${shot.camera} seed ${clipSeed} ${variant.padEnd(6)} place ${check ? (check.ok ? 'same' : `OFF (${check.why})`) : '?'} ${((Date.now() - t) / 1000).toFixed(0)} s`)
          }
        }
        cases.push({ idea: b.idea, title: plan.title, shot: i, size: shot.size, camera: shot.camera, action: shot.action, place: place?.look, placeSheet: place ? sheets[place.id] : null, frameOld, frame, clips })
      }
    }
    const rate = (/** @type {string} */ v) => {
      const all = cases.flatMap(c => c.clips.filter(x => x.variant === v && x.check))
      return { off: all.filter(x => !x.check?.ok).length, of: all.length }
    }
    const before = rate('before')
    const now = rate('now')
    console.log(`place held (vision check of the last frame): before ${before.of - before.off}/${before.of}, now ${now.of - now.off}/${now.of}`)
    result.clips = { eyes: path.basename(eyes.name), seeds, cases, before, now }
    // A página para olhar: o lugar, o quadro de antes e o de agora, e o último quadro de cada vídeo.
    const img = (/** @type {string} */ f, /** @type {string} */ label) => `<figure><img src="${f}" loading="lazy"><figcaption>${label}</figcaption></figure>`
    const vid = (/** @type {any} */ x) => `<figure><video src="${x.clip}" controls loop muted></video><figcaption>${x.variant} seed ${x.seed}: ${x.check ? (x.check.ok ? 'same place' : 'OFF: ' + x.check.why) : '?'}</figcaption></figure>`
    writeFileSync(
      path.join(runDir, 'clips.html'),
      `<!doctype html><meta charset="utf-8"><title>eval:director clips ${stamp}</title><style>body{font:14px system-ui;background:#111;color:#eee;margin:24px}section{margin:0 0 40px}div{display:flex;gap:10px;flex-wrap:wrap}figure{margin:0;width:220px}img,video{width:100%}figcaption{font-size:12px;color:#aaa}</style><h1>Place held: before ${before.of - before.off}/${before.of}, now ${now.of - now.off}/${now.of}</h1>${cases.map(c => `<section><h2>${c.title}, shot ${c.shot + 1} (${c.size}/${c.camera})</h2><p>${c.action}<br><small>${c.place}</small></p><div>${c.placeSheet ? img(c.placeSheet, 'place') : ''}${img(c.frameOld, 'frame before')}${img(c.frame, 'frame now (clips start here)')}${c.clips.map(x => vid(x) + img(x.last, x.variant + ' last frame')).join('')}</div></section>`).join('')}`,
    )
  }

  if (only === 'gold') {
    const eyes = pick(eyesArg ? [[eyesArg, 'stable_diffusion']] : FILM_EYES)
    if (!eyes?.name) throw new Error('No vision model (EYES).')
    const goldFile = path.join(import.meta.dirname, '..', 'test', 'director-evals', 'place-gold.json')
    const gold = JSON.parse(readFileSync(goldFile, 'utf8'))
    const dir = path.dirname(goldFile)
    const rows = []
    for (const g of gold.cases) {
      // As imagens do gabarito vão para a pasta de entrada do motor só durante a medida.
      const input = path.join(data, 'input')
      for (const f of [g.place, g.frame]) copyFileSync(path.join(dir, f), path.join(input, `eval-place-${f}`))
      const answer = await ask(eyes, checkPlaceSystem, checkPlacePrompt({ id: 'p1', name: '', look: g.look }), 120, [{ file: `eval-place-${g.place}`, folder: /** @type {const} */ ('input'), mp: 0.5 }, { file: `eval-place-${g.frame}`, folder: /** @type {const} */ ('input'), mp: 0.5 }])
      const check = readPlaceCheck(answer)
      rows.push({ ...g, check })
      console.log(`${g.same ? 'same' : 'OFF '} ${check ? (check.ok === g.same ? 'right' : 'WRONG') : 'unread'} ${g.frame} ${check?.why ?? ''}`)
    }
    for (const g of gold.cases) for (const f of [g.place, g.frame]) rmSync(path.join(data, 'input', `eval-place-${f}`), { force: true })
    const off = rows.filter(r => !r.same)
    const same = rows.filter(r => r.same)
    const caught = off.filter(r => r.check?.ok === false).length / (off.length || 1)
    const accepted = same.filter(r => r.check?.ok === true).length / (same.length || 1)
    console.log(`place check: caught ${off.filter(r => r.check?.ok === false).length}/${off.length} off (goal ${PLACE_CATCH_GOAL * 100}%), accepted ${same.filter(r => r.check?.ok === true).length}/${same.length} same (goal ${PLACE_ACCEPT_GOAL * 100}%)`)
    result.gold = { eyes: path.basename(eyes.name), caught, accepted, rows }
    if (caught < PLACE_CATCH_GOAL || accepted < PLACE_ACCEPT_GOAL) failed = true

    // A conferência do personagem: a mesma pessoa em outra pose e outro enquadramento passa; outro cabelo, outra roupa ou a pessoa repetida, não.
    const castGold = JSON.parse(readFileSync(path.join(dir, 'cast-gold.json'), 'utf8'))
    const castRows = []
    for (const g of castGold.cases) {
      const files = [`${g.who}-sheet.jpg`, g.frame]
      for (const f of files) copyFileSync(path.join(dir, 'cast', f), path.join(data, 'input', `eval-cast-${f}`))
      try {
        const plan = /** @type {any} */ ({ cast: [{ id: 'c1', ...castGold.people[g.who] }], places: [], shots: [] })
        const answer = await ask(eyes, checkShotSystem, checkShotPrompt(plan, /** @type {any} */ ({ cast: ['c1'], size: g.size, action: g.action })), 240, files.map(f => ({ file: `eval-cast-${f}`, folder: /** @type {const} */ ('input'), mp: 0.5 })))
        const check = readShotCheck(answer, g.size)
        castRows.push({ ...g, check })
        console.log(`${g.same ? 'same' : 'OFF '} ${check ? (check.ok === g.same ? 'right' : 'WRONG') : 'unread'} ${g.frame} ${check?.why ?? ''}`)
      } finally {
        for (const f of files) rmSync(path.join(data, 'input', `eval-cast-${f}`), { force: true })
      }
    }
    const [wrong, right] = [castRows.filter(r => !r.same), castRows.filter(r => r.same)]
    const [hit, pass] = [wrong.filter(r => r.check?.ok === false).length, right.filter(r => r.check?.ok === true).length]
    console.log(`cast check: caught ${hit}/${wrong.length} off (goal ${PLACE_CATCH_GOAL * 100}%), accepted ${pass}/${right.length} same (goal ${PLACE_ACCEPT_GOAL * 100}%)`)
    result.castGold = { caught: hit / wrong.length, accepted: pass / right.length, rows: castRows }
    if (hit / wrong.length < PLACE_CATCH_GOAL || pass / right.length < PLACE_ACCEPT_GOAL) failed = true

    // Defeitos de desenho: gente, mão ou arma a mais.
    const flawsGold = JSON.parse(readFileSync(path.join(dir, 'flaws-gold.json'), 'utf8'))
    const flawRows = []
    for (const g of flawsGold.cases) {
      const f = `eval-flaws-${g.frame}`
      copyFileSync(path.join(dir, 'flaws', g.frame), path.join(data, 'input', f))
      try {
        const shot = /** @type {any} */ ({ cast: Array(g.people).fill('c1'), action: g.action ?? 'They stand there.' })
        const flaws = readFlawsCheck(await ask(eyes, checkFlawsSystem, checkFlawsPrompt, 120, [{ file: f, folder: /** @type {const} */ ('input'), mp: 1 }]), /** @type {any} */ ({ places: [] }), shot)
        flawRows.push({ ...g, flaws })
        console.log(`${g.clean ? 'clean' : 'FLAW '} ${flaws ? (!flaws.length === g.clean ? 'right' : 'WRONG') : 'unread'} ${g.frame} ${flaws?.join() ?? ''}`)
      } finally {
        rmSync(path.join(data, 'input', f), { force: true })
      }
    }
    const [flawed, clean] = [flawRows.filter(r => !r.clean), flawRows.filter(r => r.clean)]
    const [found, kept] = [flawed.filter(r => r.flaws?.length).length, clean.filter(r => r.flaws && !r.flaws.length).length]
    // Só o modelo do Studio (o primeiro de FILM_EYES) precisa da meta: os de EYES acham menos, e a tela diz.
    console.log(`flaws check: caught ${found}/${flawed.length} flawed (goal ${PLACE_CATCH_GOAL * 100}%), accepted ${kept}/${clean.length} clean (goal ${FLAWS_ACCEPT_GOAL * 100}%)`)
    result.flawsGold = { caught: found / flawed.length, accepted: kept / clean.length, rows: flawRows }
    if (FILM_EYES[0][0] === path.basename(eyes.name) && (found / flawed.length < PLACE_CATCH_GOAL || kept / clean.length < FLAWS_ACCEPT_GOAL)) failed = true

    // O lugar num close de rosto, com o fundo desfocado: contra o lugar dele e contra os outros dois.
    const closeRows = []
    for (const g of castGold.cases.filter((/** @type {any} */ g) => g.same && g.size === 'close'))
      for (const [where, look] of Object.entries(castGold.places)) {
        const files = [`${where}.jpg`, g.frame]
        for (const f of files) copyFileSync(path.join(dir, 'cast', f), path.join(data, 'input', `eval-cast-${f}`))
        try {
          const check = readPlaceCheck(await ask(eyes, checkPlaceSystem, checkPlacePrompt({ id: 'p1', name: '', look: String(look) }), 120, files.map(f => ({ file: `eval-cast-${f}`, folder: /** @type {const} */ ('input'), mp: 0.5 }))))
          const same = castGold.homes[g.who] === where
          closeRows.push({ frame: g.frame, where, same, check })
          console.log(`${same ? 'same' : 'OFF '} ${check ? (check.ok === same ? 'right' : 'WRONG') : 'unread'} ${g.frame} in ${where} ${check?.why ?? ''}`)
        } finally {
          for (const f of files) rmSync(path.join(data, 'input', `eval-cast-${f}`), { force: true })
        }
      }
    const count = (/** @type {boolean} */ same) => `${closeRows.filter(r => r.same === same && r.check?.ok === same).length}/${closeRows.filter(r => r.same === same).length}`
    console.log(`place in a close-up: caught ${count(false)} off, accepted ${count(true)} same`)
    result.closePlace = closeRows
  }
} catch (err) {
  console.error('eval:director:', /** @type {Error} */ (err).message)
  failed = true
} finally {
  writeFileSync(path.join(runDir, 'result.json'), JSON.stringify(result, null, 1))
  for (const file of made) {
    const from = path.join(outputDir, file)
    if (existsSync(from)) {
      copyFileSync(from, path.join(runDir, file))
      rmSync(from)
    }
  }
  await engine.stop()
  console.log(`result: ${path.relative(process.cwd(), runDir)}`)
  if (failed) process.exitCode = 1
}
