// @ts-check
// O set do Studio: com que câmera, lente e luz o filme inteiro é filmado, e a emoção de cada personagem em cada plano. São as
// escolhas que um diretor faz antes de filmar, como nos estúdios de cinema, e valem por cima do visual (look): o look diz a paleta e a
// época, o set diz o equipamento. Cada opção tem um quadro de exemplo da mesma cena, na mesma seed (scripts/studio-media.mjs set), e só
// ficou na lista a que muda a imagem de verdade no nosso modelo.

/** @typedef {'camera' | 'lens' | 'light'} SetPart */
/** @typedef {Partial<Record<SetPart, string>>} FilmSet */

// Medido em 2026-12-23, com a ficha inteira do personagem, em duas cenas: 35 mm, filmadora, câmera digital, 200 mm, 14 mm, f/16, luz de
// janela, luar, neon, luz de cima e a vista a pino (igual à de cima) quase não mudavam a imagem; a silhueta e a luz suave duplicavam a pessoa e a luz de fogo punha chamas no
// quadro. Ficaram fora.
export const SET = /** @type {const} */ ({
  camera: {
    super8: 'shot on Super 8 home movie film, heavy coarse grain, soft focus, faded colors, light leaks at the edges',
    mono: 'shot on black and white film, silver grain, no color at all',
  },
  lens: {
    open: 'aperture f/1.4, extremely shallow depth of field, the background melted into large soft bokeh',
    anamorphic: 'anamorphic lens, oval bokeh, long horizontal blue lens flares',
    vintage: 'vintage lens, swirling bokeh, soft glowing edges, strong vignette, warm flare',
    halation: 'halation, a red-orange glow bleeding around every bright light, dreamy diffusion filter',
    fisheye: 'fisheye lens, the straight lines of the room bend into curves, circular distortion',
  },
  light: {
    contre: 'strong backlight from behind the subject, bright glowing rim around the hair and shoulders, the front in soft shadow',
    hard: 'one hard spotlight, half of the face completely black, chiaroscuro, black background',
    blinds: 'hard sunlight through window blinds, sharp stripes of light and shadow across the face and the wall',
    beams: 'thick haze in the air, bright visible beams of light cutting through it',
  },
})
export const SET_PARTS = /** @type {SetPart[]} */ (Object.keys(SET))

/** O set que chega da tela ou do disco: só o que está na lista. @param {any} raw @returns {FilmSet} */
export const readSet = raw => Object.fromEntries(SET_PARTS.flatMap(p => (typeof raw?.[p] === 'string' && Object.hasOwn(SET[p], raw[p]) ? [[p, raw[p]]] : [])))
/** O set em palavras, ou vazio. @param {FilmSet | undefined} set */
export const setText = set =>
  SET_PARTS.flatMap(p => /** @type {Record<string, string>} */ (SET[p])[set?.[p] ?? ''] ?? []).join('. ')

/** A emoção de um personagem num plano: o que o rosto e o corpo fazem, porque o nome da emoção sozinho quase não muda o rosto. */
export const FEELS = /** @type {const} */ ({
  joy: 'beaming with joy, a wide open smile, cheeks raised, eyes crinkled',
  hope: 'hopeful, chin lifted, bright eyes looking up, the start of a smile',
  surprise: 'shocked, eyebrows raised high, eyes wide open, mouth open',
  fear: 'terrified, eyes wide with fear, eyebrows pulled up and together, lips parted, shoulders tense',
  sadness: 'crying, wet tears rolling down both cheeks, red swollen eyes, mouth trembling downward',
  anger: 'furious, eyebrows pulled down hard, glaring eyes, clenched jaw, flared nostrils',
})
/** A mesma emoção com a boca coberta ou ocupada (o respirador, a máscara): só os olhos. "A wide open smile" tirava o respirador da boca. */
export const EYE_FEELS = /** @type {Record<keyof typeof FEELS, string>} */ ({
  joy: 'in awe, seen only in the eyes: bright and shining; the mouth stays shut and does not smile',
  hope: 'hopeful, seen only in the eyes: bright and looking up',
  surprise: 'shocked, seen only in the eyes: wide open, the eyebrows raised high',
  fear: 'terrified, seen only in the eyes: wide with fear, the eyebrows pulled up and together',
  sadness: 'heartbroken, seen only in the eyes: red, swollen and wet',
  anger: 'furious, seen only in the eyes: glaring, the eyebrows pulled down hard',
})
/** @typedef {keyof typeof FEELS} Feel */
export const FEEL_KEYS = /** @type {Feel[]} */ (Object.keys(FEELS))
/** @param {unknown} v @returns {v is Feel} */
export const isFeel = v => typeof v === 'string' && Object.hasOwn(FEELS, v)

/** De onde a câmera olha: o que mais muda a força de um plano com o mesmo enquadramento. */
export const ANGLES = /** @type {const} */ ({
  eye: '',
  low: 'low angle: the camera is on the ground tilted up, seen from below, and what is overhead fills the picture behind',
  high: 'high angle: the camera is high above tilted down, seen from above, with mostly ground behind',
  dutch: 'dutch angle: the camera is tilted sideways, the horizon runs diagonally across the picture',
})
/** @typedef {keyof typeof ANGLES} Angle */
export const ANGLE_KEYS = /** @type {Angle[]} */ (Object.keys(ANGLES))

/** O ritmo do corte: quantos segundos, em média, tem um plano (o número de planos vai no pedido do roteiro). */
export const TEMPOS = /** @type {const} */ ({ calm: 5, auto: 3.75, fast: 2.3 })
/** @typedef {keyof typeof TEMPOS} Tempo */
export const TEMPO_KEYS = /** @type {Tempo[]} */ (Object.keys(TEMPOS))
