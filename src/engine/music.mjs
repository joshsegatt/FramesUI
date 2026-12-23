// @ts-check
// Música (página Som): o ACE-Step 1.5 (MIT) faz a música inteira a partir do estilo e da letra. Sai do fluxo pronto do motor,
// trocando só estilo, letra, duração, andamento, tom, língua e seed.
import { parseCatalog, toPrompt } from '../renderer/flow/graph.mjs'
import { importFlow } from '../renderer/flow/import.mjs'
import { tr } from '../i18n.mjs'

/** @typedef {import('../renderer/flow/graph.mjs').Prompt} Prompt */

export const MUSIC_TEMPLATE = 'audio_ace_step_1_5_split'
export const MUSIC_MODEL = 'ACE-Step 1.5 Turbo'
export const MUSIC_SECONDS = { min: 10, max: 240 }
/** Línguas em que a letra pode ser cantada, das que o app tem. @type {Record<string, string>} idioma do app -> código do modelo */
export const SONG_LANGS = { en: 'en', 'pt-BR': 'pt', es: 'es', fr: 'fr', de: 'de', ja: 'ja', 'zh-CN': 'zh', ru: 'ru' }
const MINOR = /\bsad\b|\bdark\b|melanchol|\bepic\b|hip-?hop|\btrap\b|techno|metal|noir|tense|mysterious/i
const KEYS = /^[A-G][#b]? (major|minor)$/

/** Palavras do estilo que dizem o andamento, da mais específica para a mais geral. @type {[RegExp, number][]} */
const TEMPOS = [
  [/drum and bass|drum & bass|\bdnb\b|speed metal|hardcore/i, 172],
  [/punk|polka/i, 160],
  [/techno|house|trance|\bedm\b|electronic dance|disco/i, 126],
  [/lullaby|ambient|meditation/i, 64],
  [/lo-?fi|hip-?hop|\brap\b|trip-?hop|r&b|soul\b|reggae/i, 88],
  [/ballad|\bslow\b|\bcalm\b|\bsad\b|melanchol|relax/i, 74],
  [/bossa/i, 78],
  [/samba|upbeat|energetic|\bfast\b|driving/i, 122],
]
/** Batidas por minuto: as escritas no estilo ("92 bpm"), as do gênero ou 104. @param {string} style o estilo em inglês */
export function tempoOf(style) {
  const said = Number(/(\d{2,3})\s*bpm/i.exec(style)?.[1])
  return said || (TEMPOS.find(([re]) => re.test(style))?.[1] ?? 104)
}

/**
 * A letra no formato do modelo: seções entre colchetes. Sem letra, é instrumental. Letra sem nenhuma seção ganha a primeira.
 * @param {string} [text]
 */
export function lyricsText(text = '') {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000)
  if (!clean) return '[Instrumental]'
  return /^\s*\[[^\]\n]+\]\s*$/m.test(clean) ? clean : `[Verse]\n${clean}`
}

/**
 * @param {any} template @param {Record<string, any>} objectInfo
 * @param {{ style: string, lyrics?: string, seconds?: number, bpm?: number, key?: string, language?: string, seed: number }} p
 * @returns {{ prompt: Prompt, seconds: number, steps: number }}
 */
export function musicPrompt(template, objectInfo, p) {
  const catalog = parseCatalog(objectInfo)
  const { nodes, edges } = importFlow(template, catalog)
  const { prompt, errors } = toPrompt(nodes, edges, catalog)
  if (Object.keys(errors).length) throw new Error(tr("The engine's music workflow changed and no longer opens: {0}", Object.values(errors)[0]))
  const one = (/** @type {string} */ t) => {
    const found = Object.values(prompt).filter(n => n.class_type === t)
    if (found.length !== 1) throw new Error(tr("The engine's music workflow does not have the node {0}.", t))
    return found[0].inputs
  }
  const seconds = Math.min(MUSIC_SECONDS.max, Math.max(MUSIC_SECONDS.min, Math.round(p.seconds || 60)))
  const lyrics = lyricsText(p.lyrics)
  const text = one('TextEncodeAceStepAudio1.5')
  Object.assign(text, { tags: p.style, lyrics, duration: seconds, seed: p.seed, language: Object.values(SONG_LANGS).includes(String(p.language)) ? p.language : lyrics === '[Instrumental]' ? 'unknown' : 'en' })
  text.bpm = Math.min(220, Math.max(40, Math.round(Number(p.bpm)) || tempoOf(p.style)))
  // O do fluxo pronto (mi menor, 190 batidas) é o do exemplo dele.
  text.keyscale = p.key && KEYS.test(p.key) ? p.key : MINOR.test(p.style) ? 'A minor' : 'G major'
  one('EmptyAceStep1.5LatentAudio').seconds = seconds
  const sampler = one('KSampler')
  sampler.seed = p.seed
  one('SaveAudioAdvanced').filename_prefix = 'Frames_musica'
  return { prompt, seconds, steps: Number(sampler.steps) || 0 }
}

/**
 * Extensão de um áudio pelo começo do arquivo, ou null. @param {Uint8Array} b
 * @returns {'mp3' | 'wav' | 'flac' | 'ogg' | 'm4a' | null}
 */
export function audioType(b) {
  const at = (/** @type {number} */ i, /** @type {string} */ s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0))
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav'
  if (at(0, 'fLaC')) return 'flac'
  if (at(0, 'OggS')) return 'ogg'
  if (at(4, 'ftyp')) return 'm4a'
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'mp3'
  return null
}
