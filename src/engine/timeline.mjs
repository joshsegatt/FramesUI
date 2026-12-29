// @ts-check
// O filme do Studio para continuar num editor de vídeo: os planos na ordem e nos cortes da montagem, no XML do Final Cut Pro 7 (xmeml),
// que o Premiere Pro e o DaVinci Resolve importam. O que é desenhado na montagem (zoom, quadro parado, clarão, legenda na imagem) não cabe
// num corte: fica no filme pronto, que vai junto e dá o som mixado.

/** @typedef {import('./montage.mjs').Edit} Edit */
/** Um pedaço do filme: de que vídeo, a partir de que segundo dele e por quantos quadros. file null: tela preta. @typedef {{ file: string | null, from: number, n: number }} Piece */
/** @typedef {{ fps: number, pieces: Piece[] }} Timeline */
/** @typedef {{ name: string, url: string, seconds: number, width: number, height: number, channels: number, fps?: number }} Media o ritmo do próprio vídeo; sem ele, o do filme */

/** Os planos juntados como estão, ou cada um no pedaço que ficou. @param {{ file: string, from: number, seconds: number }[]} shots @param {number} fps @returns {Timeline} */
export function joinedTimeline(shots, fps) {
  let [seconds, frames] = [0, 0]
  const pieces = shots.map(s => {
    // Contado do começo do filme: arredondar plano a plano somaria o erro até o fim.
    const n = Math.round((seconds += s.seconds) * fps) - frames
    frames += n
    return { file: s.file, from: s.from, n }
  })
  return { fps, pieces }
}

/** Os cortes do Anime e do Drama. O que segue direto do pedaço de antes é um corte só. @param {Edit} edit @param {string[]} files @returns {Timeline} */
export function editTimeline(edit, files) {
  /** @type {Piece[]} */
  const pieces = []
  for (const s of edit.steps) {
    const file = s.flash === 'black' ? null : files[s.src]
    const last = pieces.at(-1)
    if (last && last.file === file && (!file || Math.abs(last.from + last.n / edit.fps - s.from) < 1.5 / edit.fps)) last.n += s.n
    else pieces.push({ file, from: file ? s.from : 0, n: s.n })
  }
  return { fps: edit.fps, pieces }
}

const xml = (/** @type {string} */ s) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/**
 * O arquivo que o editor importa. Os sons dos planos vão desligados, embaixo do som do filme: ligados juntos, a voz sairia em dobro.
 * @param {{ title: string, width: number, height: number, timeline: Timeline, media: Record<string, Media>, film: Media }} film media: cada vídeo da linha do tempo
 */
export function timelineXml({ title, width, height, timeline: { fps, pieces }, media, film }) {
  const rateOf = (/** @type {number} */ f) => `<rate><timebase>${Math.round(f)}</timebase><ntsc>${Math.abs(f - Math.round(f)) > 0.015 ? 'TRUE' : 'FALSE'}</ntsc></rate>`
  const rate = rateOf(fps)
  // O Anime é filmado a 16 quadros por segundo num filme de 24: o lugar no filme é contado em quadros dele, e o pedaço, nos do vídeo.
  const own = (/** @type {Media} */ m) => m.fps || fps
  const frames = (/** @type {Media} */ m) => Math.max(1, Math.round(m.seconds * own(m)))
  const total = pieces.reduce((n, p) => n + p.n, 0)
  /** @type {Map<Media, string>} */
  const ids = new Map()
  const fileTag = (/** @type {Media} */ m) => {
    const known = ids.get(m)
    // Descrito uma vez; depois, só o número dele.
    if (known) return `<file id="${known}"/>`
    const id = `file-${ids.size + 1}`
    ids.set(m, id)
    const sound = m.channels ? `<audio><channelcount>${m.channels}</channelcount></audio>` : ''
    return `<file id="${id}"><name>${xml(m.name)}</name><pathurl>${xml(m.url)}</pathurl>${rateOf(own(m))}<duration>${frames(m)}</duration><media><video><samplecharacteristics>${rateOf(own(m))}<width>${m.width}</width><height>${m.height}</height></samplecharacteristics></video>${sound}</media></file>`
  }
  let count = 0
  const clip = (/** @type {Media} */ m, /** @type {number} */ at, /** @type {number} */ from, /** @type {number} */ n, /** @type {number} */ channel, on = true) => {
    // Um quadro parado no fim do plano pede mais do que o vídeo tem: o pedaço recua até caber.
    const long = Math.max(1, Math.round((n / fps) * own(m)))
    const start = Math.max(0, Math.min(Math.round(from * own(m)), frames(m) - long))
    const source = channel ? `<sourcetrack><mediatype>audio</mediatype><trackindex>${channel}</trackindex></sourcetrack>` : ''
    return `<clipitem id="clip-${++count}"><name>${xml(m.name)}</name><enabled>${on ? 'TRUE' : 'FALSE'}</enabled><duration>${frames(m)}</duration>${rateOf(own(m))}<start>${at}</start><end>${at + n}</end><in>${start}</in><out>${start + long}</out>${fileTag(m)}${source}</clipitem>`
  }
  const track = (/** @type {number} */ channel) => {
    let at = 0
    const clips = pieces.map(p => {
      const m = p.file && media[p.file]
      const made = m && channel <= m.channels ? clip(m, at, p.from, p.n, channel, !channel) : ''
      at += p.n
      return made
    })
    return clips.some(Boolean) ? `<track>${clips.join('\n')}</track>` : ''
  }
  const video = track(0)
  const mix = Array.from({ length: Math.min(2, film.channels) }, (_, c) => `<track>${clip(film, 0, 0, Math.min(total, Math.max(1, Math.round(film.seconds * fps))), c + 1)}</track>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="5"><sequence id="film"><name>${xml(title)}</name><duration>${total}</duration>${rate}
<media><video><format><samplecharacteristics>${rate}<width>${width}</width><height>${height}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>
${video}</video>
<audio>${[...mix, track(1), track(2)].filter(Boolean).join('\n')}</audio></media></sequence></xmeml>
`
}
