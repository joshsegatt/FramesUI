// @ts-check
// O som de um filme mudo: o do Anime, já cortado, e o do Cinema, de planos inteiros. Os efeitos de antes eram senos e ruído feitos no motor
// (montage.py) e não convenciam; este foi escolhido de ouvido entre quatro versões da mesma luta (2026-12-28). São três sons por cima do filme:
// 1. o LTX-2.3 vê o filme e faz só o som dele: a imagem entra parada (máscara 0) e o áudio nasce do ruído. Ele acerta sozinho o choque, o
//    rugido e os passos. Só com nós que o motor já tem;
// 2. um impacto em cada contato, onde o som do filme inteiro sai macio: o mesmo LTX, sem vídeo nenhum. Na versão escolhida eles vinham do
//    Stable Audio 3 Small SFX, que pede registro e aviso no app para uso comercial; o LTX fez o mesmo em 10 s por impacto;
// 3. a música da pessoa ou uma do ACE-Step, com a virada no golpe maior.
// Os volumes de um para o outro são os da versão escolhida. Nenhum modelo de texto local ouve efeito (o Gemma 4 E4B chamou um rugido de
// "whir"), então mudança aqui só entra ouvida por alguém. Puro e testado: quem fala com o motor é o `make` de quem chama.
import { tr } from '../i18n.mjs'
import { editSeconds } from './montage.mjs'
import { attackOf, declip, dropAt, lift, loudness, mixdown, peakOf, steadyFrom, stereo } from './soundmix.mjs'
import { isFight } from './studios.mjs'

/** @typedef {import('./director.mjs').FilmPlan} FilmPlan */
/** @typedef {import('./montage.mjs').Edit} Edit */
/** @typedef {import('./flac.mjs').Pcm} Pcm */
/** @typedef {Record<string, { class_type: string, inputs: Record<string, any> }>} Prompt */
/** best: o modelo inteiro, com guia, como na versão aprovada; fast: o destilado de 8 passos. @typedef {'best' | 'fast'} SoundWay */

export const FILM_SOUND_DOWNLOAD = 'film:sound'
const LTX = 'ltx-2.3-22b-dev-fp8.safetensors'
const LTX_TEXT = 'gemma_3_12B_it_fp4_mixed.safetensors'
const LTX_FAST = 'ltx_2.3_22b_distilled_1.1_lora_dynamic_fro09_avg_rank_111_bf16.safetensors'
const HF = 'https://huggingface.co'
const ACE = `${HF}/Comfy-Org/ace_step_1.5_ComfyUI_files/resolve/main/split_files`
/** O que ele baixa: o LTX-2.3 (o do Drama) e o ACE-Step 1.5 (o da página Som), nada só dele. @type {{ name: string, url: string, directory: string, size: number }[]} */
export const FILM_SOUND_FILES = [
  { name: LTX, url: `${HF}/Lightricks/LTX-2.3-fp8/resolve/main/${LTX}`, directory: 'checkpoints', size: 29_145_431_166 },
  { name: LTX_FAST, url: `${HF}/Comfy-Org/ltx-2.3/resolve/main/split_files/loras/${LTX_FAST}`, directory: 'loras', size: 2_741_024_390 },
  { name: LTX_TEXT, url: `${HF}/Comfy-Org/ltx-2/resolve/main/split_files/text_encoders/${LTX_TEXT}`, directory: 'text_encoders', size: 9_447_702_218 },
  { name: 'acestep_v1.5_turbo.safetensors', url: `${ACE}/diffusion_models/acestep_v1.5_turbo.safetensors`, directory: 'diffusion_models', size: 4_787_825_604 },
  { name: 'qwen_0.6b_ace15.safetensors', url: `${ACE}/text_encoders/qwen_0.6b_ace15.safetensors`, directory: 'text_encoders', size: 1_191_588_248 },
  { name: 'qwen_1.7b_ace15.safetensors', url: `${ACE}/text_encoders/qwen_1.7b_ace15.safetensors`, directory: 'text_encoders', size: 3_708_523_360 },
  { name: 'ace_1.5_vae.safetensors', url: `${ACE}/vae/ace_1.5_vae.safetensors`, directory: 'vae', size: 337_431_732 },
]

/** Os nós de que ele precisa: um motor antigo fica com os efeitos de antes. */
export const SOUND_NODES = ['FramesEditFilm', 'LTXVEmptyLatentAudio', 'LTXVConcatAVLatent', 'LTXVDualCFGGuider', 'LTXVModalityGuidance', 'LTXVSpatioTemporalGuidance', 'LTXVAudioVAEDecode', 'EmptyLTXVLatentVideo', 'PreviewAudio']

/** O motor tem tudo. @param {Record<string, unknown>} known */
export const canSound = known => SOUND_NODES.every(n => n in known)

/** O LTX pede 8k+1 quadros; este é o maior trecho provado, 12 s a 24 por segundo. */
export const WINDOW = 289
/** O som dele cai um instante depois da imagem (0,14 s no golpe, medido no espectro). */
const LEAD = 0.1
/** Quadros de um trecho por cima do outro, para a emenda não estalar. */
const LAP = 8
const FPS = 24

const node = (/** @type {string} */ class_type, /** @type {Record<string, any>} */ inputs) => ({ class_type, inputs })
const end = (/** @type {string} */ t) => t.trim().replace(/[.!?\s]*$/, '.')

/** Como chamar alguém pelo que se vê: "a determined swordswoman in her twenties" vira "the determined swordswoman". @param {string} look */
const called = look => {
  const words = look.split(/,|\b(?:in (?:his|her|their|its)|with|wearing|made of|who|from|aged|of (?:about |around )?(?:\d+|(?:twen|thir|for|fif|six|seven|eigh|nine)ty|(?:six|seven|eigh|nine)teen))\b/i)[0].trim().replace(/^(?:an?|the)\s+/i, '')
  return words && words.split(/\s+/).length <= 5 ? `the ${words}` : 'the figure'
}
/** O nome próprio sai: o modelo de som o fala em voz alta. @param {FilmPlan} plan @param {string} text */
const unnamed = (plan, text) =>
  plan.cast.reduce((t, c) => t.replace(new RegExp(`(?<![\\p{L}])${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu'), called(c.look)), text).replace(/^./, l => l.toUpperCase())

/**
 * O texto sem os tiros: "misfires" e "fires her rifle" punham uma fogueira na cena toda. Seguido de "at", só é tiro com alguém do elenco
 * antes: "lights fires at the camp" é fogo. @param {FilmPlan} plan @param {string} text
 */
function unarmed(plan, text) {
  const who = new Set(['he', 'she', 'it', ...plan.cast.flatMap(c => c.name.toLowerCase().split(/\s+/))])
  return text
    .replace(/\b(?:mis|back|gun|cease|cross)fires?\b/gi, '')
    .replace(/\b(?:fires|fires? (?:an?|the|his|her|its|their|one|two|three|several)(?: [\w-]+)?) (?:guns?|rifles?|pistols?|revolvers?|shotguns?|cannons?|shots?|arrows?|bullets?|missiles?|lasers?|weapons?)\b/gi, '')
    .replace(/([\p{L}'-]+) fires (?=(?:at|back|into|towards?|wildly|again)\b)/giu, (all, name) => (who.has(name.toLowerCase()) ? '' : all))
}

/** O que cada momento da luta faz ouvir. */
const HEARD = {
  clash: 'fast swooshes and a sharp hard clash that rings out',
  charge: 'a rising hum of gathering power, then a held breath',
  strike: 'one huge deep explosive impact with heavy bass, then falling debris',
  aftermath: 'everything goes quiet and only the place is heard',
}
/**
 * O que o lugar faz ouvir o tempo todo. A palavra começa onde a busca começa: solta, "window" punha vento, "remembers" punha fogo e
 * "driver" punha rio. @type {[RegExp, string][]}
 */
const AMBIENT = [
  [/\b(?:rain(?!bow)|downpour|(?:thunder)?storm(?!ing))/i, 'pouring rain'],
  [/thunder|lightning|\bstorm/i, 'distant rolling thunder'],
  [/\b(?:fire(?!d\b)|\w*fires?\b|flam(?:e|ing)|torch|burning|lava\b|embers?\b)/i, 'crackling fire'],
  [/\b(?:(?:whirl)?wind(?:s|y|swept|blown|storms?)?\b|desert|dune|mountain|rooftop|cliff|snow|(?:sand|dust)storm)/i, 'gusts of wind'],
  [/\b(?:seas?|oceans?|beach(?:es|front|side)?|waves|(?:sea)?shores?(?:lines?)?|oceanfront)\b/i, 'waves breaking'],
  [/\b(?:river|waterfall|streams?\b(?! down))/i, 'running water'],
  [/\b(?:(?:rain)?forest|jungle|woods|garden|meadow)/i, 'leaves and distant birds'],
  [/\b(?:(?:mega)?city|street|alley|traffic|downtown)/i, 'the low hum of a city'],
  [/\b(?:crowd|stadium|arena|(?:super)?market(?:s|places?)?\b)/i, 'a distant crowd'],
  [/\b(?:factory|machine|reactor|spaceship|engines?\b|laboratory)/i, 'the deep hum of machines'],
]
export const NO_SOUND = 'music, melody, singing, speech, talking, narrator, silence, muffled, low quality, distorted, hiss, static, 8-bit, video game beep'

/**
 * O pedido de som de um trecho do filme: o que acontece, na ordem, e o que se ouve em cada momento.
 * @param {FilmPlan} plan @param {number[]} shots os planos do trecho, na ordem
 */
export function heardText(plan, shots) {
  const list = shots.map(i => plan.shots[i])
  const lookOf = (/** @type {import('./director.mjs').Shot} */ s) => plan.places.find(p => p.id === s.place)?.look ?? ''
  const places = [...new Set(list.map(lookOf))].filter(Boolean)
  const heard = (/** @type {string} */ about) => AMBIENT.filter(([re]) => re.test(unarmed(plan, about))).map(([, t]) => t)
  // Num filme de lugares diferentes o fundo é de cada plano: junto, as ondas do penhasco soavam dentro do metrô. O texto do Anime é o aprovado de ouvido.
  const apart = plan.studio !== 'anime' && places.length > 1
  const around = apart ? [] : heard([...places, plan.look, ...list.map(s => s.action)].join(' ')).slice(0, 4)
  const behind = (/** @type {import('./director.mjs').Shot} */ s) => {
    const near = apart ? heard(`${lookOf(s)} ${s.action}`).slice(0, 2) : []
    return near.length ? ` In the background: ${near.join(', ')}.` : ''
  }
  return [
    `${plan.studio === 'anime' ? 'Anime' : 'Movie'} ${list.some(s => s.fx === 'strike' || s.fx === 'clash') ? 'fight' : 'scene'}.${places[0] && !apart ? ` The place: ${places[0].split(/[.;]/)[0].slice(0, 160)}.` : ''}`,
    ...list.map((s, i) => `${i ? 'Then' : 'First'}: ${end(unnamed(plan, s.action))}${s.fx ? ` ${HEARD[s.fx][0].toUpperCase()}${HEARD[s.fx].slice(1)}.` : ''}${behind(s)}`),
    around.length ? `All along: ${around.join(', ')}.` : '',
    'Realistic cinematic movie sound effects, rich deep bass, detailed foley, wide stereo. No speech is present. No music is present.',
  ].filter(Boolean).join(' ')
}

/** Do que o golpe é feito, pelo que o roteiro diz: o que casa, o que se vê e o que se ouve. @type {[RegExp, string, string][]} */
const MATTER = [
  [/fire|flam|burn|lava|explo/i, 'a huge fiery explosion that bursts out', 'roaring flames, falling stone debris'],
  [/lightning|electric|thunder|energy|beam|laser/i, 'a blinding electric blast that bursts out', 'crackling electricity, falling debris'],
  [/\bice\b|frozen|frost|crystal|glass/i, 'a wall of ice that shatters', 'ice cracking, shards scattering on the ground'],
  [/water|wave/i, 'a huge burst of water', 'a heavy splash falling back'],
]
const BLADE = /sword|blade|katana|dagger|knife|spear|\baxe|steel|metal|armor|claw|shield/i
/**
 * O pedido de um impacto só. A cena é descrita também: o LTX faz som de vídeo, e sem uma cena o som saía vago.
 * @param {import('./director.mjs').Shot} shot @param {boolean} big o golpe maior do filme @returns {{ text: string, frames: number }}
 */
export function hitText(shot, big) {
  const said = `${shot.action} ${shot.end ?? ''}`
  const [, sight, rest] = MATTER.find(([re]) => re.test(said)) ?? []
  const [scene, sound] = big
    ? [sight ?? 'a massive blow that cracks the stone ground', `one massive impact with a deep sub bass boom, ${rest ?? 'stone cracking, falling debris'} and a long low rumble that fades to silence`]
    : BLADE.test(said)
      ? ['two steel swords that hit each other, bright sparks fly', 'one heavy sharp metallic clash that rings out and fades to silence']
      : ['a fist that lands a hard punch', 'one hard dry punch with a heavy thud and a burst of air that fades to silence']
  return { text: `Extreme close-up of ${scene} at once, against a black background. The sound: ${sound}. A single hit, then silence. No speech is present. No music is present.`, frames: big ? 97 : 73 }
}

/** O estilo da música, quando a pessoa não escolheu uma. @param {FilmPlan} plan @param {boolean} fight @returns {{ style: string, bpm: number, key: string }} */
export function scoreStyle(plan, fight) {
  if (fight) return { style: 'epic dark orchestral hybrid trailer score, huge taiko drums, low brass, urgent string ostinato, choir pads, battle, cinematic, instrumental', bpm: 140, key: 'D minor' }
  /** @type {Record<string, [string, number, string]>} */
  const moods = {
    comedy: ['playful light orchestral anime score, pizzicato strings, woodwinds, marimba, cheerful, instrumental', 112, 'C major'],
    romance: ['tender anime film score, soft piano, warm strings, gentle, hopeful, instrumental', 76, 'G major'],
    horror: ['dark ambient horror score, low drones, dissonant strings, slow pulse, unsettling, instrumental', 60, 'C minor'],
    scifi: ['cinematic science fiction anime score, wide synthesizer pads, pulsing arpeggio, deep drums, wonder, instrumental', 100, 'D minor'],
    thriller: ['tense cinematic score, ticking percussion, low strings, pulsing bass, suspense, instrumental', 108, 'E minor'],
    action: ['driving cinematic anime score, fast strings, big drums, brass, heroic, instrumental', 138, 'D minor'],
    fantasy: ['sweeping fantasy anime score, strings, harp, choir, french horns, adventurous, instrumental', 96, 'D major'],
  }
  const [style, bpm, key] = moods[plan.genre] ?? ['emotional anime film score, piano, warm strings, slowly rising, cinematic, instrumental', 84, 'C major']
  return { style: plan.studio === 'anime' ? style : style.replace('anime ', ''), bpm, key }
}

/**
 * Um filme de planos inteiros (Cinema), no formato da montagem, só para o som saber o que está na tela em cada instante.
 * @param {import('./montage.mjs').ShotFacts[]} facts @param {number} [seed] @returns {Edit}
 */
export function wholeEdit(facts, seed = 0) {
  const { width, height } = facts[0]
  // Um filme com câmeras diferentes tem planos a 16 e a 24 quadros: conta o tempo de cada um, e não os quadros.
  return { fps: FPS, width: width - (width % 2), height: height - (height % 2), seed: seed >>> 0, captions: [], sounds: [], effects: [], steps: facts.map((f, src) => ({ src, from: 0, to: f.frames / f.fps, n: Math.max(1, Math.round((f.frames / f.fps) * FPS)) })) }
}

/**
 * O filme cortado, pequeno e mudo, só para o LTX ver: os mesmos passos, com um último desenho segurado para fechar a conta de 8k+1.
 * @param {Edit} edit @returns {Edit}
 */
export function watchEdit(edit) {
  const { music: _, ...rest } = edit
  const [width, height] = edit.width > edit.height ? [640, 384] : edit.width < edit.height ? [384, 640] : [512, 512]
  const last = edit.steps[edit.steps.length - 1]
  return { ...rest, width, height, captions: [], sounds: [], effects: [], steps: [...edit.steps, { src: last.src, from: last.to, to: last.to, n: 16 }] }
}

/**
 * Os trechos que o LTX vê, em quadros do filme cortado: inteiro quando cabe; senão, cortado na troca de um plano para outro.
 * @param {Edit} edit @returns {{ from: number, to: number, shots: number[] }[]}
 */
export function soundWindows(edit) {
  /** @type {{ from: number, to: number, shot: number }[]} */
  const runs = []
  let at = 0
  for (const s of edit.steps) {
    const last = runs.at(-1)
    if (last && last.shot === s.src) last.to = at + s.n
    else runs.push({ from: at, to: at + s.n, shot: s.src })
    at += s.n
  }
  const lead = Math.ceil(LEAD * FPS)
  // Inteiro, não precisa da sobra das emendas.
  if (at + lead <= WINDOW) return [{ from: 0, to: at, shots: [...new Set(runs.map(r => r.shot))] }]
  const most = WINDOW - 1 - 2 * LAP - lead
  /** @type {{ from: number, to: number, shots: number[] }[]} */
  const list = []
  for (const r of runs)
    for (let from = r.from; from < r.to; from += most) {
      const to = Math.min(r.to, from + most)
      const last = list.at(-1)
      if (last && to - last.from <= most) (last.to = to), last.shots.includes(r.shot) || last.shots.push(r.shot)
      else list.push({ from, to, shots: [r.shot] })
    }
  return list
}

/** Os nós que o som do filme e o de um impacto têm em comum. @param {string} text @param {number} frames @param {number} seed @returns {Prompt} */
const base = (text, frames, seed) => ({
  ckpt: node('CheckpointLoaderSimple', { ckpt_name: LTX }),
  clip: node('LTXAVTextEncoderLoader', { text_encoder: LTX_TEXT, ckpt_name: LTX, device: 'default' }),
  ear: node('LTXVAudioVAELoader', { ckpt_name: LTX }),
  blank: node('LTXVEmptyLatentAudio', { frames_number: frames, frame_rate: FPS, batch_size: 1, audio_vae: ['ear', 0] }),
  both: node('LTXVConcatAVLatent', { video_latent: ['held', 0], audio_latent: ['blank', 0] }),
  yes: node('CLIPTextEncode', { clip: ['clip', 0], text }),
  no: node('CLIPTextEncode', { clip: ['clip', 0], text: NO_SOUND }),
  cond: node('LTXVConditioning', { positive: ['yes', 0], negative: ['no', 0], frame_rate: FPS }),
  noise: node('RandomNoise', { noise_seed: seed }),
  sampler: node('KSamplerSelect', { sampler_name: 'euler' }),
  draw: node('SamplerCustomAdvanced', { noise: ['noise', 0], guider: ['guide', 0], sampler: ['sampler', 0], sigmas: ['sigmas', 0], latent_image: ['both', 0] }),
  split: node('LTXVSeparateAVLatent', { av_latent: ['draw', 0] }),
  sound: node('LTXVAudioVAEDecode', { samples: ['split', 1], audio_vae: ['ear', 0] }),
  out: node('PreviewAudio', { audio: ['sound', 0] }),
})
/** O destilado de 8 passos. @returns {Prompt} */
const quick = () => ({
  quick: node('LoraLoaderModelOnly', { model: ['ckpt', 0], lora_name: LTX_FAST, strength_model: 0.5 }),
  guide: node('CFGGuider', { model: ['quick', 0], positive: ['cond', 0], negative: ['cond', 1], cfg: 1 }),
  sigmas: node('ManualSigmas', { sigmas: '1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0' }),
})

/**
 * O pedido ao motor: o filme pequeno, a imagem parada e o som do ruído.
 * @param {string[]} files @param {Edit} edit o de watchEdit @param {{ from: number, frames: number }} part @param {string} text @param {number} seed @param {SoundWay} way @returns {Prompt}
 */
export function watchPrompt(files, edit, part, text, seed, way) {
  /** @type {Prompt} */
  const p = {
    ...base(text, part.frames, seed),
    film: node('FramesEditFilm', { files: JSON.stringify(files.map(f => `${f} [output]`)), edit: JSON.stringify(edit), layers: '[]', music: '' }),
    frames: node('GetVideoComponents', { video: ['film', 0] }),
    part: node('ImageFromBatch', { image: ['frames', 0], batch_index: part.from, length: part.frames }),
    seen: node('VAEEncode', { pixels: ['part', 0], vae: ['ckpt', 2] }),
    still: node('SolidMask', { value: 0, width: 64, height: 64 }),
    held: node('SetLatentNoiseMask', { samples: ['seen', 0], mask: ['still', 0] }),
  }
  if (way === 'fast') return { ...p, ...quick() }
  // Guia de áudio 4: com 7, a da receita do modelo, o som batia no teto.
  p.clean = node('LTXVSpatioTemporalGuidance', { model: ['ckpt', 0], scale: 1, blocks: '29', start_percent: 0, end_percent: 1 })
  p.tie = node('LTXVModalityGuidance', { model: ['clean', 0], modality_scale: 2, start_percent: 0, end_percent: 1 })
  p.guide = node('LTXVDualCFGGuider', { model: ['tie', 0], positive: ['cond', 0], negative: ['cond', 1], video_cfg: 1, audio_cfg: 4 })
  p.sigmas = node('LTXVScheduler', { steps: 30, max_shift: 2.05, base_shift: 0.95, stretch: true, terminal: 0.1, latent: ['seen', 0] })
  return p
}

/** Um impacto: um vídeo pequeno que ninguém vê, só pelo som. @param {{ text: string, frames: number }} hit @param {number} seed @returns {Prompt} */
export const hitPrompt = (hit, seed) => ({ ...base(hit.text, hit.frames, seed), ...quick(), held: node('EmptyLTXVLatentVideo', { width: 256, height: 256, length: hit.frames, batch_size: 1 }) })

/** Os contatos do filme, na ordem, e qual é o maior (no empate, o último). @param {Edit} edit @param {FilmPlan} plan */
export function hitsOf(edit, plan) {
  const hits = edit.effects.filter(e => e.kind === 'hit')
  const top = Math.max(...hits.map(e => e.gain))
  const big = hits.findLastIndex(e => e.gain === top)
  /** Que plano está na tela. @param {number} t */
  const on = t => {
    let at = 0
    for (const s of edit.steps) if ((at += s.n) / edit.fps > t + 0.001) return s.src
    return edit.steps[edit.steps.length - 1].src
  }
  // Uma troca de golpes não tem o golpe maior de um filme: ela inteira soa como choque.
  return hits.map((h, i) => ({ at: h.at, shot: plan.shots[on(h.at)], big: i === big && h.gain >= 0.9 }))
}

/** Volumes de cada som contra o do LTX, em dB, tirados da versão escolhida de ouvido: a música em LUFS, os impactos pelo pico. */
const MUSIC = -4.3
const BIG = 7.4
const CLASH = 1.5
/** O respiro antes do golpe maior e antes de cada choque (soundmix.mjs), pelo contraste da versão aprovada. */
const BREATH = { big: { under: 20, ramp: 0.35 }, clash: { under: 8, ramp: 0.12 } }
/** Um impacto que serve: bate logo, e não sai mudo. @param {Pcm} p */
const strikes = p => peakOf(p) > 0.05 && attackOf(p) < 0.8

/**
 * O som inteiro do filme cortado.
 * @param {{ plan: FilmPlan, edit: Edit, files: string[], seed: number, way: SoundWay, idea?: string,
 *   song?: Pcm | null, songFrom?: number, music: boolean,
 *   make: (graph: Prompt) => Promise<Pcm>, compose: (o: { style: string, bpm: number, key: string, seconds: number, seed: number }) => Promise<Pcm> }} o
 *   song: a música que a pessoa escolheu, a partir de songFrom; music: sem ela, o app faz uma
 * @returns {Promise<Pcm>}
 */
export async function filmSound({ plan, edit, files, seed, way, song = null, songFrom = 0, music, make, compose, idea = '' }) {
  const seconds = editSeconds(edit)
  const hits = hitsOf(edit, plan)
  /** @type {import('./soundmix.mjs').Part[]} */
  const parts = []
  /** @type {import('./soundmix.mjs').Breath[]} */
  const breaths = []

  // 1. O que o LTX ouve no filme. Todos os trechos sobem o mesmo tanto.
  const small = watchEdit(edit)
  const last = small.steps.reduce((n, s) => n + s.n, 0)
  const windows = soundWindows(edit)
  /** @type {{ pcm: Pcm, from: number, first: boolean, last: boolean, to: number }[]} */
  const seen = []
  for (const [i, w] of windows.entries()) {
    const from = Math.max(0, w.from - (i ? LAP : 0))
    const want = w.to + (i < windows.length - 1 ? LAP : 0) + Math.ceil(LEAD * FPS) - from
    const frames = Math.min(WINDOW, last - from, Math.ceil((want - 1) / 8) * 8 + 1)
    const whole = Math.floor((frames - 1) / 8) * 8 + 1
    seen.push({ pcm: lift(declip(stereo(await make(watchPrompt(files, small, { from, frames: whole }, heardText(plan, w.shots), seed + i, way))))), from, to: w.to, first: !i, last: i === windows.length - 1 })
  }
  const bed = Math.max(...seen.map(s => loudness(s.pcm)))
  if (!Number.isFinite(bed)) throw new Error(tr('The sound model returned silence. Try another sound.'))
  const lap = LAP / FPS
  for (const s of seen) {
    const at = s.from / FPS
    parts.push({ pcm: s.pcm, at, from: LEAD, seconds: s.last ? undefined : s.to / FPS + lap - at, gain: 0, in: s.first ? 0.004 : 2 * lap, out: s.last ? 0.2 : 2 * lap })
  }

  // 2. Os impactos, com a batida deles em cima do contato. O que sai mudo ou sem batida ganha outra tentativa.
  for (const [i, h] of hits.entries()) {
    const ask = hitText(h.shot, h.big)
    /** @type {Pcm | null} */
    let hit = null
    for (let t = 0; t < 3 && !hit; t++) {
      const got = declip(stereo(await make(hitPrompt(ask, seed + 100 * i + t))))
      if (strikes(got)) hit = got
    }
    if (!hit) continue
    const start = Math.max(0, attackOf(hit) - 0.02)
    parts.push({ pcm: hit, at: h.at - (attackOf(hit) - start), from: start, seconds: ask.frames / FPS - 0.05 - start, gain: bed + (h.big ? BIG : CLASH) - 20 * Math.log10(peakOf(hit)), out: 0.8, hit: true })
    breaths.push({ at: h.at, ...BREATH[h.big ? 'big' : 'clash'] })
  }

  // 3. A música: a escolhida entra de onde a pessoa disse; a feita aqui, com a virada no golpe maior.
  let track = song && stereo(song)
  /** @type {number | null} */
  let from = track ? songFrom : null
  if (!track && music) {
    const main = hits.find(h => h.big)
    const ask = scoreStyle(plan, isFight(`${idea} ${plan.logline}`) || hits.length > 1)
    for (let t = 0; t < 3 && from === null; t++) {
      track = stereo(await compose({ ...ask, seconds: Math.ceil(seconds * 2 + 20), seed: seed + t }))
      from = main ? (dropAt(track, main.at, seconds)?.from ?? null) : steadyFrom(track, seconds)
    }
    from ??= track && steadyFrom(track, seconds)
  }
  if (track && from !== null) {
    const loud = loudness({ rate: track.rate, channels: track.channels.map(x => x.subarray(Math.round(from * track.rate), Math.round((from + seconds) * track.rate))) })
    if (Number.isFinite(loud)) parts.push({ pcm: track, at: 0, from, seconds, gain: bed + MUSIC - loud, in: 0.05, out: song ? 0.6 : Math.min(3.2, seconds / 4) })
  }
  return mixdown(parts, seconds, { breaths })
}
