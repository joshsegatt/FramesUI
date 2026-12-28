// @ts-check
// Os studios do Modo Diretor. Todos usam a mesma mesa e o mesmo caminho (roteiro, elenco, storyboard, planos, filme; director.mjs), e
// cada um muda só o que é dele: as regras do roteiro, os visuais prontos, como o plano é filmado e o som.
// - Cinema: o de sempre, Wan 2.2 5B, sem som próprio.
// - Anime: o filme inteiro desenhado, do elenco ao vídeo; Wan 2.2 5B.
// - Drama curto: personagens que falam. O plano sai do LTX-2.3 com a voz, a boca e o som do lugar juntos.
// - Anúncio: a foto do produto é referência de todo quadro em que ele aparece; Wan 2.2 5B.
// - Clipe: uma música da pessoa. Cada plano recebe o trecho dele da música (LTX-2.3 com o áudio, speak.mjs), quem canta canta com a
//   boca no lugar, e o filme pronto leva a música inteira, sem emenda.

/** @typedef {'cinema' | 'anime' | 'drama' | 'ad' | 'clip'} StudioKind */
/**
 * film: quem filma o plano; max: segundos de um plano; still e motion: como o quadro e o movimento são chamados no pedido.
 * @typedef {{ film: 'wan' | 'talk' | 'song', max: number, still: string, motion: string, lengths: number[], rules: string[] }} Studio
 */

export const STUDIO_KINDS = /** @type {StudioKind[]} */ (['cinema', 'anime', 'drama', 'ad', 'clip'])
/** O LTX-2.3 segura o rosto até 8 s num plano. */
const LTX_SHOT = 8

export const STUDIO_RULES = /** @type {Record<StudioKind, Studio>} */ ({
  cinema: { film: 'wan', max: 5, still: 'Film still', motion: 'cinematic', lengths: [10, 15, 20, 30], rules: [] },
  anime: {
    film: 'wan',
    max: 5,
    still: 'Frame of a hand-drawn Japanese anime film, 2D cel animation, clean line art',
    motion: '2D anime, hand-drawn cel animation with clean line art and flat shading, never photorealistic, never 3D',
    lengths: [10, 15, 20, 30],
    rules: [
      'This is an anime film: "look" starts with the kind of anime (for example "hand-drawn 2D anime film") and describes line art, shading, palette and light. Never ask for a photo, a real person or 3D.',
      'Describe characters as drawn anime characters: a clear silhouette, a distinctive hair shape and color, big readable eyes, one memorable piece of clothing.',
      'Use the language of anime: a strong pose or a rush of movement to open, an extreme close-up of the eyes before the turn, wind in hair and cloth, low and slanted angles, one clear pose per shot.',
      'Use 2 or 3 different places, each with its own painted background, so no two shots in a row look the same.',
      'Each shot has "end": the last picture of the shot, after the action, in one sentence that starts with the framing ("Close-up of...", "Wide shot of..."), names only ONE character, even when two are in the shot (after a blow, the one who was hit), and says the pose and where the body is. It is clearly different from how the shot starts: someone moved, landed, turned, or the camera got closer.',
    ],
  },
  drama: {
    film: 'talk',
    max: LTX_SHOT,
    still: 'Film still',
    motion: 'cinematic',
    lengths: [15, 20, 30, 60],
    rules: [
      'This is an episode of a short drama for phones, with characters who talk. Open on the conflict in the first shot, raise it, turn it, and end on a hook that makes people want the next episode.',
      'Each shot has "line": what ONE character says in it, or null when nobody speaks. At least half of the shots have a line. {"who": "<the id of a character in this shot>", "text": "<the exact words>"}',
      'A line is short, spoken language: at most 2 words per second of the shot (a 5 second shot has at most 10 words). No stage directions, no quotation marks inside.',
      'A shot with a line is "medium" or "close", with the face of who speaks visible to the camera and a simple, small action.',
      'Film a conversation in shot and reverse shot: when one speaks, the next shot shows the other. One shot has "line": null and only the face of who heard it, with a strong "feel". The "feel" of who speaks matches the words.',
      'Each character has "voice": how they sound, in English, 4 to 10 words (age, pitch, tone).',
    ],
  },
  ad: {
    film: 'wan',
    max: 5,
    still: 'Commercial film still, advertising photography',
    motion: 'premium commercial, smooth and precise movement',
    lengths: [10, 15, 20],
    rules: [
      'This is a commercial for one real product, shown in the photo the person sent. Always call it "the product" in "action", and never describe a different shape, color, label or brand for it.',
      'Each shot has "product": true when the product is seen in it, false when not. The product is in the first or second shot, in at least half of the shots, and alone in the last one, the hero shot.',
      'Follow an ad: a hook with the product already in motion or touched by something (water, light, fabric, smoke, falling petals, a hand), an "extreme_close" of its material or texture, the product in use or in its world, the hero shot. Something moves in every shot: never a still product on a still table. Make no claims about health, results or prices.',
      'Prefer 0 or 1 character. When someone uses the product, one hand holds it and it stays whole and fully visible.',
    ],
  },
  clip: {
    film: 'song',
    max: LTX_SHOT,
    still: 'Music video still',
    motion: 'music video, cinematic',
    lengths: [15, 20, 30],
    rules: [
      'This is a music video for the song described in the request. The first character is the singer.',
      'Each shot has "sings": true when the singer sings to the camera in it, false for story shots where nobody sings. Between a third and two thirds of the shots have "sings": true. The first shot can be either.',
      'A shot with "sings": true has the singer in "cast", is "medium" or "close", with the face and the mouth clearly visible, and a small natural action such as swaying or holding the microphone.',
      'Story shots follow the mood and the words of the song, with strong images, in 2 or 3 different places; the singer also sings in more than one place. "after" is always "cut".',
    ],
  },
})

/** O studio de um filme; os de antes desta divisão são todos do Cinema. @param {unknown} kind @returns {StudioKind} */
export const studioKind = kind => (STUDIO_KINDS.includes(/** @type {any} */ (kind)) ? /** @type {StudioKind} */ (kind) : 'cinema')
/** @param {unknown} kind */
export const studioOf = kind => STUDIO_RULES[studioKind(kind)]

/**
 * As regras de uma luta no Anime, só quando a ideia é uma luta: cada plano diz que tempo do golpe ele é (`fx`), e a montagem corta por
 * isso (montage.mjs). É técnica de animação, sem obra nem personagem de ninguém.
 */
export const FIGHT_RULES = [
  'This film is a fight. Each shot has "fx", the beat of the fight it shows: "charge" (someone gathers power in a pose, before a blow), "strike" (ONE blow lands), "clash" (two fighters trade several fast blows, high and low, or lock weapons), "aftermath" (stillness after the blow: dust, wind, someone breathing), or null for any other shot.',
  'The fight has a rhythm: a "charge" comes right before a "strike", the film has 1 or 2 strikes, and the fight goes on until almost the end: at most 2 shots come after the last blow, and one of them is the "aftermath". Never put two strikes in a row with the same "size".',
  'In a "strike" or "clash", "action" names who hits, with what, in which direction, and what it does to the other one or to the place (stone cracks, water splits, sparks fly). No blood and no wounds.',
  'Fight shots are short, 2 or 3 seconds, and use "low", "high" or "dutch" angles. A "strike" is "medium" or "wide", so the whole blow is seen.',
]
/** Palavras de luta nos 8 idiomas. Arma sozinha não conta: um filme sobre um ferreiro não é uma luta. */
const FIGHT = /(?<!\p{L})(fight|battl|duel|combat|showdown|versus|vs(?!\p{L})|lut(a|ar|am|ando|as|ou)(?!\p{L})|batalh|enfrent|pele(a|an|ar|ando)(?!\p{L})|luch|batall|bataille|se bat(tent)?(?!\p{L})|affront|kampf|kämpf|zweikampf|schlacht(?!\p{L})|(бой|боя|бою|боем|бои)(?!\p{L})|битв|дуэл|сраж|драк|дерут|поедин)|战斗|打斗|决斗|对决|交战|搏斗|戦[いうっわ]|戦闘|バトル|決闘|対決|闘[いう]/iu
/** A ideia é uma luta? @param {unknown} idea */
export const isFight = idea => FIGHT.test(String(idea ?? ''))

/** Os campos que só um studio tem, no formato do roteiro. @param {StudioKind} kind @param {boolean} [fight] */
export const extraFields = (kind, fight = false) =>
  kind === 'anime'
    ? { member: '', shot: `, "end": "<in English, 10 to 30 words: the last picture of the shot>"${fight ? ', "fx": "charge|strike|clash|aftermath" or null' : ''}` }
    : kind === 'drama'
    ? { member: ', "voice": "<how they sound, in English>"', shot: ', "line": {"who": "<character id>", "text": "<the words, in the language of the story>"} or null' }
    : kind === 'ad'
      ? { member: '', shot: ', "product": true or false' }
      : kind === 'clip'
        ? { member: '', shot: ', "sings": true or false' }
        : { member: '', shot: ', "peak": "<in English, 8 to 25 words: the strongest instant of this action, when it lands, breaks or bursts, and what it sends flying>"' }

const HER = { face: 'heart-shaped face, small mole under the left eye', skin: 'light brown skin', eyes: 'dark brown round eyes', hair: 'long wavy black hair, center part', body: 'medium height, slim', hands: 'bare hands, short red nails', outfit: 'plain cream wool coat over a dark green dress', feet: 'black ankle boots', movement: 'quick, nervous steps' }
const HIM = { face: 'square face, short stubble', skin: 'fair skin', eyes: 'gray narrow eyes', hair: 'short brown hair combed back', body: 'tall and broad', hands: 'large hands, a silver ring', outfit: 'dark navy suit, open white shirt', feet: 'brown leather shoes', movement: 'slow, sure steps' }
const shot = (/** @type {any[]} */ [seconds, size, camera, cast, action, beat], extra = {}) => ({ seconds, size, camera, place: 'p1', cast, action, beat, after: 'cut', ...extra })

/** As falas do exemplo do Drama em cada idioma (os nomes de REPLY_LANGS): com o exemplo em inglês, o modelo punha as falas em inglês, ou o roteiro inteiro no idioma da pessoa. */
const DRAMA_LINES = /** @type {Record<string, string[]>} */ ({
  English: ['The Ring', 'Clara finds a stranger wearing the ring her husband was buried with.', 'Where did you get that ring?', 'Sit down, Clara. We need to talk.', 'My husband was buried with it.'],
  'Brazilian Portuguese': ['O Anel', 'Clara encontra um estranho usando o anel com que o marido foi enterrado.', 'Onde você conseguiu esse anel?', 'Senta, Clara. A gente precisa conversar.', 'Meu marido foi enterrado com ele.'],
  Spanish: ['El Anillo', 'Clara encuentra a un desconocido con el anillo con el que enterraron a su marido.', '¿De dónde sacaste ese anillo?', 'Siéntate, Clara. Tenemos que hablar.', 'Enterraron a mi marido con él.'],
  French: ['La Bague', 'Clara croise un inconnu qui porte la bague avec laquelle son mari a été enterré.', "D'où vient cette bague ?", 'Asseyez-vous, Clara. Il faut parler.', 'Mon mari a été enterré avec.'],
  German: ['Der Ring', 'Clara trifft einen Fremden, der den Ring ihres begrabenen Mannes trägt.', 'Woher haben Sie diesen Ring?', 'Setzen Sie sich, Clara. Wir müssen reden.', 'Mein Mann wurde damit begraben.'],
  Russian: ['Кольцо', 'Клара встречает незнакомца с кольцом, с которым похоронили её мужа.', 'Откуда у вас это кольцо?', 'Сядьте, Клара. Нам надо поговорить.', 'С ним похоронили моего мужа.'],
  'Simplified Chinese': ['戒指', '克拉拉发现一个陌生人戴着丈夫下葬时的戒指。', '这枚戒指你从哪来的？', '坐下，克拉拉。我们得谈谈。', '我丈夫是戴着它下葬的。'],
  Japanese: ['指輪', 'クララは、夫と一緒に埋葬したはずの指輪をした男に出会う。', 'その指輪、どこで手に入れたの？', '座って、クララ。話がある。', '夫と一緒に埋めたはずよ。'],
})

/**
 * O exemplo de cada studio: o modelo pequeno copia o exemplo mais do que lê a regra, então cada um mostra os campos e o jeito dele. O do
 * Cinema é o de sempre (base). @param {StudioKind} kind @param {string} base o exemplo do Cinema, em JSON @param {string} [lang] idioma da resposta (as falas do Drama) @param {boolean} [fight] a ideia é uma luta (Anime)
 * @returns {{ about: string, json: string }}
 */
export function exampleFor(kind, base, lang = 'English', fight = false) {
  const said = DRAMA_LINES[lang] ?? DRAMA_LINES.English
  if (kind === 'anime' && fight)
    return {
      about: 'English, 15 seconds',
      json: JSON.stringify({
        title: 'The Salt Bridge', logline: 'A bridge keeper faces the stone giant that wants to cross.', genre: 'action',
        look: 'hand-drawn 2D anime film, bold ink lines, hard two-tone cel shading, deep indigo dusk against burning gold light, drifting embers, tense mood',
        cast: [
          { id: 'c1', name: 'Isao', look: 'a stubborn young bridge keeper of twenty', traits: { face: 'sharp long face, scar across the nose', skin: 'tanned skin', eyes: 'narrow amber eyes', hair: 'long tied-back white hair', body: 'lean and quick', hands: 'gray cloth wraps on both hands', outfit: 'short indigo coat with a red sash', feet: 'straw sandals', movement: 'low, sudden bursts' } },
          { id: 'c2', name: 'Goro', look: 'a huge giant made of dark stone', traits: { face: 'square stone face without a mouth', skin: 'cracked dark gray stone', eyes: 'two glowing gold eyes', hair: 'moss instead of hair', body: 'three times taller than a person', hands: 'giant stone fists', outfit: 'a thick rope around the waist', feet: 'wide stone feet', movement: 'heavy, slow steps' } },
        ],
        places: [
          { id: 'p1', name: 'Bridge', look: 'a long old stone bridge over a white salt lake at dusk, broken lanterns along the edge, gold light low on the horizon' },
          { id: 'p2', name: 'Lake', look: 'a flat white salt lake that mirrors a dark indigo sky, thin water on the ground, gold embers in the air' },
        ],
        shots: [
          shot([2, 'wide', 'tracking', ['c1', 'c2'], 'Goro swings a giant stone fist down at Isao, who slides under it as the stone bridge cracks', 'The giant attacks'], { angle: 'low', feel: null, end: 'Wide shot of Goro with one stone fist buried in the broken bridge, leaning far forward, dust rising around him', fx: 'clash' }),
          shot([2, 'medium', 'tracking', ['c1'], 'Isao is thrown backward and slides across the bridge, his sandals carving lines in the stone', 'He is losing'], { angle: 'dutch', feel: 'fear', end: 'Medium shot of Isao stopped on one knee at the edge of the bridge, one hand on the ground, dust behind him', fx: null }),
          shot([2, 'extreme_close', 'static', ['c1'], 'The narrow amber eyes of Isao lock on the giant as gold light crosses them', 'He decides'], { angle: 'eye', feel: 'anger', end: 'Macro close-up of one narrow amber eye of Isao burning with gold light', fx: null }),
          shot([2, 'medium', 'push_in', ['c1'], 'Isao crouches with one wrapped fist drawn back as gold light gathers around it', 'He gathers power'], { angle: 'low', feel: 'anger', end: 'Close shot of Isao leaning forward, his wrapped fist blazing with gold light in front of his chest, his hair blown up', fx: 'charge' }),
          shot([2, 'wide', 'tracking', ['c1', 'c2'], 'Isao drives his glowing fist up into the chest of Goro and gold cracks burst across the stone', 'The blow'], { place: 'p2', angle: 'dutch', feel: null, end: 'Wide shot of Goro thrown backward in the air, gold cracks all over his chest, salt water flying around him', fx: 'strike' }),
          shot([2, 'medium', 'handheld', ['c2'], 'Goro falls backward and breaks apart as the thin salt water rises in a tall wall behind him', 'The giant falls'], { place: 'p2', angle: 'low', feel: null, end: 'Wide shot of Goro lying broken in pieces in the shallow water, a tall cloud of spray around him', fx: null }),
          shot([3, 'wide', 'pull_out', ['c1'], 'Isao stands alone on the white salt lake as stone dust falls around him like snow', 'The bridge is safe'], { place: 'p2', angle: 'high', feel: null, end: 'Extreme wide shot of Isao very small and still in the middle of the white lake, his back turned, dust falling', fx: 'aftermath' }),
        ],
      }),
    }
  if (kind === 'anime') {
    return {
      about: 'English, 15 seconds',
      json: JSON.stringify({
        title: 'The Last Kite', logline: 'A girl races a storm to save the kite her brother left her.', genre: 'fantasy',
        look: 'hand-drawn 2D anime film, crisp line art, cel shading, deep teal storm clouds against warm orange light, windy and hopeful mood',
        cast: [{ id: 'c1', name: 'Yuna', look: 'a brave anime girl of nineteen', traits: { face: 'small round face, freckles', skin: 'fair skin', eyes: 'large bright green eyes', hair: 'spiky short red hair', body: 'short and slim', hands: 'bandaged fingers', outfit: 'long yellow raincoat over a white shirt', feet: 'green rubber boots', movement: 'fast, reckless leaps' } }],
        places: [
          { id: 'p1', name: 'Hill', look: 'a steep grassy hill above the sea, tall grass bent by the wind, dark teal storm clouds with one gap of orange light' },
          { id: 'p2', name: 'Lighthouse', look: 'the round iron balcony of an old white lighthouse, a rusty railing, huge waves and storm clouds behind it' },
        ],
        shots: [
          shot([3, 'medium', 'tracking', ['c1'], 'Yuna sprints up the grassy hill against the wind, her yellow raincoat flapping behind her', 'She is late'], { angle: 'low', feel: 'fear', end: 'Medium shot of Yuna stopped at the top of the hill, leaning into the wind, one hand holding her hair' }),
          shot([3, 'extreme_close', 'static', ['c1'], 'Yuna looks up and her green eyes widen as orange light crosses them', 'She sees it'], { angle: 'eye', feel: 'surprise', end: 'Macro close-up of one wide open green eye of Yuna full of orange light' }),
          shot([4, 'wide', 'pull_out', ['c1'], 'Yuna leans over the rusty railing of the lighthouse and reaches for a torn red kite in the wind', 'The risk'], { place: 'p2', angle: 'dutch', feel: null, end: 'Wide shot of Yuna hanging half over the railing with the torn red kite caught in one hand, huge waves below' }),
          shot([5, 'close', 'push_in', ['c1'], 'Yuna hugs the red kite to her chest while the wind blows through her red hair', 'She has it back'], { place: 'p2', angle: 'eye', feel: 'joy', end: 'Close-up of Yuna smiling with her eyes closed, her cheek against the red kite, calm light on her face' }),
        ],
      }),
    }
  }
  if (kind === 'drama')
    return {
      about: `${DRAMA_LINES[lang] ? lang : 'English'}, 16 seconds`,
      json: JSON.stringify({
        title: said[0], logline: said[1], genre: 'drama',
        look: 'modern digital cinema, warm restaurant lamps against cold blue rain light, shallow depth of field, tense intimate mood',
        cast: [
          { id: 'c1', name: 'Clara', look: 'an anxious woman in her thirties', voice: 'warm voice of a woman in her thirties, tense', traits: HER },
          { id: 'c2', name: 'Victor', look: 'a calm businessman in his forties', voice: 'deep calm voice of a man in his forties', traits: HIM },
        ],
        places: [{ id: 'p1', name: 'Restaurant', look: 'a small elegant restaurant at night, dark wood tables, warm table lamps, rain running down a large window' }],
        shots: [
          shot([4, 'medium', 'push_in', ['c1'], 'Clara stands beside a dark wood table, staring down in shock', 'She sees the ring'], { angle: 'low', feel: 'surprise', line: { who: 'c1', text: said[2] } }),
          shot([4, 'close', 'static', ['c2'], 'Victor looks up slowly from the table and gives a small smile', 'He is not surprised'], { angle: 'low', feel: null, line: { who: 'c2', text: said[3] } }),
          shot([3, 'extreme_close', 'push_in', ['c1'], 'Clara covers her mouth with her hand, her eyes fixed on the silver ring', 'She understands'], { angle: 'eye', feel: 'fear', line: null }),
          shot([5, 'close', 'push_in', ['c1'], 'Clara shakes her head, her eyes filling with tears', 'The hook'], { angle: 'high', feel: 'sadness', line: { who: 'c1', text: said[4] } }),
        ],
      }),
    }
  if (kind === 'ad')
    return {
      about: 'English, 12 seconds',
      json: JSON.stringify({
        title: 'First Light', logline: 'The product wakes up with the morning sun.', genre: 'commercial',
        look: 'high-end product commercial, warm morning sun, soft long shadows, stone and linen textures, calm and premium mood',
        cast: [],
        places: [
          { id: 'p1', name: 'Terrace', look: 'a wet pale stone table on a quiet terrace at sunrise, white linen, blurred olive trees behind' },
          { id: 'p2', name: 'Pool', look: 'a shallow dark stone pool of still water, low morning sun, thin mist over the surface' },
        ],
        shots: [
          shot([3, 'medium', 'push_in', [], 'A sheet of white linen flies off the product, throwing drops of water into the morning sun', 'The hook'], { angle: 'low', feel: null, product: true }),
          shot([3, 'extreme_close', 'pan_right', [], 'A single drop of water runs down the surface of the product and catches the light', 'The detail'], { angle: 'eye', feel: null, product: true }),
          shot([3, 'wide', 'orbit', [], 'The product rises from the dark water of the pool as rings of ripples spread around it', 'Its world'], { place: 'p2', angle: 'high', feel: null, product: true }),
          shot([3, 'close', 'push_in', [], 'The product stands alone in the pool, mist drifting past it as the sun flares behind', 'The hero shot'], { place: 'p2', angle: 'low', feel: null, product: true }),
        ],
      }),
    }
  if (kind === 'clip')
    return {
      about: 'English, 16 seconds',
      json: JSON.stringify({
        title: 'Last Train', logline: 'A singer says goodbye to a city at night.', genre: 'romance',
        look: 'anamorphic music video, deep blue night, warm platform lights, light haze, soft film grain, longing mood',
        cast: [{ id: 'c1', name: 'Lia', look: 'a singer in her twenties', traits: HER }],
        places: [
          { id: 'p1', name: 'Platform', look: 'an empty old train platform at night, iron columns, warm hanging lamps, thin fog over the tracks' },
          { id: 'p2', name: 'Train', look: 'the inside of an old night train, worn red velvet seats, rain on the dark windows, small brass lamps' },
        ],
        shots: [
          shot([4, 'wide', 'tracking', ['c1'], 'Lia runs along the platform through the fog as the warm hanging lamps swing above her', 'She is leaving'], { angle: 'low', feel: null, sings: false }),
          shot([4, 'close', 'push_in', ['c1'], 'Lia looks into the camera and sways gently under a warm hanging lamp', 'She sings'], { angle: 'eye', feel: 'hope', sings: true }),
          shot([4, 'extreme_close', 'static', ['c1'], 'Lia draws a slow line with her finger on the wet dark window of the train', 'A memory'], { place: 'p2', angle: 'eye', feel: null, sings: false }),
          shot([4, 'medium', 'orbit', ['c1'], 'Lia stands up between the red velvet seats and opens her arms, facing the camera', 'The chorus'], { place: 'p2', angle: 'low', feel: 'sadness', sings: true }),
        ],
      }),
    }
  return { about: 'English, 15 seconds', json: base }
}

/** Quantas palavras cabem na fala de um plano: gente fala de 2 a 3 por segundo; em japonês e chinês, a conta é por letra. */
const WORDS_PER_SECOND = 3
const LETTERS_PER_SECOND = 7
/** Segundos que uma fala pede. @param {string} text */
export const lineSeconds = text => {
  const letters = text.match(/[\u3040-\u30ff\u4e00-\u9fff]/g)?.length ?? 0
  return letters > text.length / 3 ? letters / LETTERS_PER_SECOND : (text.match(/[\p{L}\p{N}'’-]+/gu)?.length ?? 0) / WORDS_PER_SECOND
}

/**
 * Leva os planos a somar exatamente `total`: um segundo por vez, no plano mais longo (tirar) ou no mais curto (pôr). A música do clipe
 * é cortada nos planos, então a soma tem de bater. @template {{ seconds: number }} S @param {S[]} shots @param {number} total @param {number} min @param {number} max
 */
export function fitShots(shots, total, min, max) {
  const out = shots.map(s => ({ ...s }))
  const sum = () => out.reduce((n, s) => n + s.seconds, 0)
  const goal = Math.min(out.length * max, Math.max(out.length * min, Math.round(total)))
  while (out.length && sum() !== goal) {
    const grow = sum() < goal
    const pick = out.reduce((a, s) => ((grow ? s.seconds < a.seconds : s.seconds > a.seconds) ? s : a))
    pick.seconds += grow ? 1 : -1
  }
  return out
}

/** Onde começa, na música, o trecho de um plano. @param {{ seconds: number }[]} shots @param {number} i @param {number} [start] */
export const songAt = (shots, i, start = 0) => start + shots.slice(0, i).reduce((n, s) => n + s.seconds, 0)

/** O idioma da fala como o LTX lê ("says in Brazilian Portuguese"). */
export const SPOKEN = /** @type {Record<string, string>} */ ({ en: 'English', 'pt-BR': 'Brazilian Portuguese', es: 'Spanish', fr: 'French', de: 'German', ja: 'Japanese', 'zh-CN': 'Mandarin Chinese', ru: 'Russian' })

/**
 * O idioma de uma fala: o das letras dela, quando dizem (a pessoa pode pedir o filme em outra língua), ou o do app.
 * @param {string} text @param {string} lang idioma do app
 */
export function spokenLang(text, lang) {
  if (/[\u3040-\u30ff]/.test(text)) return SPOKEN.ja
  if (/[\u4e00-\u9fff]/.test(text)) return SPOKEN['zh-CN']
  if (/[\u0400-\u04ff]/.test(text)) return SPOKEN.ru
  // Por palavra inteira, sem \b: no JavaScript ele não conhece letra com acento.
  const words = new Set(text.toLowerCase().normalize('NFC').split(/[^\p{L}'’]+/u))
  const has = (/** @type {string} */ list) => list.split(' ').some(w => words.has(w))
  if (/[ãõ]/i.test(text) || has('você isso uma eu vou meu minha')) return SPOKEN['pt-BR']
  if (/[ñ¿¡]/.test(text) || has('usted pero eres qué el los')) return SPOKEN.es
  if (/ß/.test(text) || has('ich nicht und ist wir')) return SPOKEN.de
  if (/œ/.test(text) || has("je vous c'est pas nous")) return SPOKEN.fr
  if (has("the you is are what not this my we it don't i'm")) return SPOKEN.en
  return SPOKEN[lang] ?? 'English'
}

/** A fala está noutra língua que não a pedida? Só diz sim quando as palavras mostram; fala curta sem pista passa. @param {string} text @param {string} want nome como em SPOKEN */
export const wrongTongue = (text, want) => {
  // Com dois idiomas de reserva diferentes, a resposta igual é a que veio das palavras.
  const [a, b] = [spokenLang(text, 'en'), spokenLang(text, 'ja')]
  return a === b && a !== want
}

/** Visuais prontos de cada studio, como os do Cinema (LOOKS em director.mjs). */
export const STUDIO_LOOKS = /** @type {const} */ ({
  anime: {
    skies: 'hand-drawn 2D anime film, luminous painted skies, huge clouds, crisp line art, saturated blue and warm light, tender and nostalgic mood',
    storybook: 'hand-drawn 2D anime film, soft watercolor backgrounds, rounded gentle designs, lush greens, warm daylight, cozy and magical mood',
    cyber: 'hand-drawn 2D anime film, 1990s cel animation, neon city at night, deep blues and magenta, hard shadows, film grain, tense mood',
    battle: 'hand-drawn 2D anime film, bold thick line art, high contrast shading, speed and impact, fiery orange and deep black palette, intense mood',
  },
  ad: {
    studio: 'high-end product commercial, seamless light gray studio, large soft light, crisp reflections, clean and minimal palette',
    luxe: 'luxury commercial, black background, single warm rim light, golden highlights, deep shadows, slow and elegant mood',
    fresh: 'bright fresh commercial, sunlit natural set, water drops and leaves, airy whites and greens, energetic clean mood',
    street: 'urban lifestyle commercial, late afternoon city light, handheld energy, warm skin tones, teal shadows, confident mood',
  },
})
