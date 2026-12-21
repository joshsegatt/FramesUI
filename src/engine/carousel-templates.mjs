// Modelos prontos do Carrossel (2026-12-21). Cada modelo é uma série inteira decidida de antemão: a tipografia, as cores, o visual
// das imagens (o "look" que vai em todo slide), onde a foto fica (cobrindo o slide ou num cartão com o texto embaixo), os enfeites e o
// contador. O modelo de texto continua escrevendo o conteúdo e as cenas; o "look" dele é trocado pelo do modelo.
// De onde vieram os estilos: as galerias de temas do aiCarousels, Contentdrips, Later, Kittl e PostNitro e os guias de tendência da
// Adobe e da Piktochart (pesquisa de 2026-12-21; o Pinterest e o Canva não abriram para leitura). As cores são nossas, conferidas no
// teste (contraste do texto no fundo). Regras de todos: uma série só, título da capa dentro do corte 3:4 do perfil, margem segura,
// uma ideia por slide e a chamada final diferente dos outros slides (no fundo da cor de destaque).
// O texto de exemplo (demo) desenha as prévias da galeria na hora, no idioma da pessoa, sobre as imagens feitas no próprio app
// (scripts/carousel-templates.mjs, origem em src/renderer/assets/carousel/origem.json).

import { msg } from '../i18n.mjs'

/**
 * Fontes dos slides: as cinco de antes e as três dos modelos (luxe: serifa fina reta; paper: serifa com marca-texto e a
 * manuscrita no contador; tech: sem serifa com a mono nos números).
 * @typedef {'geist' | 'serif' | 'bold' | 'elegant' | 'editorial' | 'luxe' | 'paper' | 'tech'} SlideFont
 */
/**
 * O desenho de um modelo nos slides (render.ts).
 * frame: photo, a imagem cobre o slide; card, a imagem num cartão em cima e o texto embaixo, no fundo liso.
 * card: o jeito do cartão (round, square, brutal com borda grossa e sombra dura, polaroid levemente torta).
 * decor: rule (fio fino acima do título), shade (degradê escuro forte atrás do texto), grid (fios de grade suíça), paper (papel com
 * grão), masthead (fios de jornal no topo), grain (grão de filme), glow (luz da cor de destaque no fundo liso), orb (o círculo
 * grande da cor de destaque saindo pelo canto, nos lisos).
 * counter: fraction 3/10, padded 03 / 10, page p. 3 (manuscrito), mono 03/10, pill 3/10 numa pílula, stamp data de câmera.
 * title: o tamanho do título da capa, em fração da largura (os outros slides vão proporcionais); text: o fundo dos slides de texto e
 * da chamada final, dim (a capa escurecida, filtro em dim), strip (uma faixa da capa em cima) ou flat (o liso); alt: as cores do
 * liso nos slides pares (a série alterna claro e escuro); shade: a força do degradê escuro sob o texto na foto; index: o numeral
 * grande do slide nos lisos; coverPlace: onde o título da capa fica (a imagem deixa esse lugar vazio); em: label põe o destaque
 * numa etiqueta; light: a foto tem fundo claro e liso, e o texto vai escuro sobre ela, sem véu; quoteMark: as aspas grandes na citação. (Crítica de direção de arte contra os pins do dono, 2026-12-21.)
 * @typedef {{ background: string, text: string, accent: string, mark?: string }} Palette
 * @typedef {{ palette: Palette, frame: 'photo' | 'card', card?: 'round' | 'square' | 'brutal' | 'polaroid', decor: ('grid' | 'paper' | 'masthead' | 'grain' | 'glow' | 'orb')[], counter: 'fraction' | 'padded' | 'page' | 'mono' | 'pill' | 'stamp', filter?: 'bw', title?: number, text?: 'dim' | 'strip' | 'flat', dim?: string, alt?: Palette, shade?: number, index?: boolean, coverPlace?: 'top' | 'middle' | 'bottom', light?: boolean, em?: 'label', quoteMark?: boolean }} CarouselStyle
 */
/**
 * As regras de cada modelo, para o plano (o modelo de texto) e para as imagens (o Klein). Saíram das falhas vistas: o Qwen3-VL 4B
 * copia o exemplo do sistema (o quarto claro da rotina da manhã aparecia em qualquer modelo), escreve título longo (a tela encolhe
 * a letra e o pôster perde a força), inventa porcentagem e põe na cena estilo que briga com o visual fixo ("vibrant colorful" no
 * Jornal em preto e branco); o Klein copia o enquadramento da capa e, com "ângulo novo", sai da vista de cima do Papel.
 * voice: o tom do texto. words: [mín, máx] palavras do título (a citação tem o seu máximo, quote; a comparação fica de fora).
 * body: máx. de palavras do texto menor (0: sem texto menor, ele sai). items: máx. de palavras de cada item.
 * hook: como a capa chama. cta: o que a chamada final pede (vazio: sem chamada obrigatória, o Panorama termina na paisagem).
 * need: o layout que aparece pelo menos uma vez com 5 slides ou mais. calm: sem "!" (sai sem voltar ao modelo).
 * quoted: a citação vai entre aspas (a tela põe). scene: o assunto das cenas, para o plano.
 * avoid: o que a cena não pode ter, em inglês (volta ao modelo); drop: estilo que briga com o visual fixo (sai da cena, sem voltar).
 * frame: a composição de toda imagem, para o Klein; shots: enquadramentos que giram nos slides cuja cena não diz o seu (vazio: o
 * mesmo ângulo em todos, e cada slide muda o assunto e o arranjo, não o ângulo).
 * @typedef {{ voice: string, words: [number, number], quote: number, body: number, items: number, hook: string, cta: string,
 *   need?: 'list' | 'steps' | 'quote', calm: boolean, quoted?: boolean, scene: string, avoid: string[], drop: string[], frame: string, shots: string[] }} TemplateRules
 */
/**
 * @typedef {{ role: 'cover' | 'point' | 'list' | 'steps' | 'number' | 'quote' | 'cta', headline: string, body?: string, items?: string[], stat?: string, scene?: string }} DemoSlide
 * @typedef {{ id: string, name: string, about: string, font: SlideFont, look: string, layouts: string[], rules?: TemplateRules, panorama?: boolean, style: CarouselStyle, demo: DemoSlide[] }} CarouselTemplate
 */

/** @type {CarouselTemplate[]} */
export const CAROUSEL_TEMPLATES = [
  {
    id: 'luxe',
    name: msg('Quiet luxury'),
    about: msg('Thin serif, cream and soft window light. Beauty, fashion, interiors.'),
    font: 'luxe',
    look: 'quiet luxury editorial photography, soft diffused window light, beige stone, linen and warm cream tones, muted low saturation, generous negative space, calm and refined',
    layouts: ['point', 'quote', 'list'],
    rules: {
      voice: 'understated and calm, like a luxury magazine: short, sensory words, no hype',
      words: [2, 6], quote: 10, body: 0, items: 5,
      hook: 'a calm magazine title, a noun phrase, never a question',
      cta: 'save it',
      calm: true,
      scene: 'interiors and still life: one quiet object, a corner of a room or a detail of natural materials (linen, stone, wood, ceramic); at most one person, seen from behind or in part',
      avoid: ['crowd', 'party', 'neon', 'fluorescent', 'cluttered', 'messy', 'cartoon', 'illustration', '3d', 'render'],
      drop: ['vibrant', 'colorful', 'colourful', 'saturated', 'bright colors', 'bold colors'],
      frame: 'one subject with generous empty space around it, soft light from one side, still and balanced',
      shots: ['a close detail of the material', 'a wide view of the room', 'a still life at table height'],
    },
    style: { palette: { background: '#F3EEE6', text: '#1C1A17', accent: '#7A5F43' }, frame: 'photo', decor: [], counter: 'padded', title: 0.13, text: 'strip', shade: 0.55, quoteMark: true },
    demo: [
      { role: 'cover', headline: msg('The art of *slow* mornings'), scene: 'a linen-covered bed in a sunlit room with beige stone walls, a ceramic cup on a wooden stool, soft morning light' },
      { role: 'list', headline: msg('Three quiet rituals'), items: [msg('Light before screens'), msg('Water, then coffee'), msg('A few minutes of silence')] },
      { role: 'cta', headline: msg('*Save* it for tomorrow') },
    ],
  },
  {
    id: 'poster',
    name: msg('Bold poster'),
    about: msg('Huge condensed capitals and hard light. Fitness, sport, strong opinions.'),
    font: 'bold',
    look: 'dramatic cinematic photography, a single strong subject, hard side light, deep black shadows, high contrast, warm orange highlights, gritty and intense',
    layouts: ['point', 'quote', 'compare'],
    rules: {
      voice: 'a coach talking: direct, imperative and intense, short punchy sentences',
      words: [3, 6], quote: 10, body: 0, items: 6,
      hook: 'an order that starts with a verb',
      cta: 'follow',
      calm: false,
      scene: 'one strong subject in action (a person, an athlete, a hand, a tool), physical and dramatic, never a group',
      avoid: ['crowd', 'group of', 'team photo', 'many people', 'flat lay', 'top-down', 'collage', 'cartoon', 'illustration', 'pastel'],
      drop: ['soft light', 'soft lighting', 'airy', 'cheerful', 'cozy', 'cosy'],
      frame: 'a single subject, hard side light, deep black shadows over the rest of the frame',
      shots: ['a tight close-up', 'a low-angle shot', 'a silhouette against the light'],
    },
    style: { palette: { background: '#0E0E0E', text: '#F5F1E8', accent: '#FF5A1F' }, frame: 'photo', decor: ['grain'], counter: 'fraction', title: 0.17, text: 'dim', dim: 'grayscale(1) brightness(0.3) contrast(1.15)', shade: 0.9, em: 'label' },
    demo: [
      { role: 'cover', headline: msg('Stop training *for later*'), scene: 'a boxer wrapping his hands in a dark gym, hard side light from a window, sweat on the skin, low angle' },
      { role: 'quote', headline: msg('Discipline is a *decision*, not a mood.') },
      { role: 'cta', headline: msg('*Follow* for the plan') },
    ],
  },
  {
    id: 'swiss',
    name: msg('Swiss grid'),
    about: msg('Clean grid, thin lines and one red. Education, design, technology.'),
    font: 'geist',
    look: 'clean studio photography on a seamless light grey backdrop, even soft light, precise geometry, neutral colors with one red detail, minimal and sharp',
    layouts: ['point', 'steps', 'list'],
    rules: {
      voice: 'calm, clear and declarative, like a design manual: no hype',
      words: [2, 7], quote: 12, body: 16, items: 5,
      hook: 'a clear statement of the idea, never a question',
      cta: 'share it',
      need: 'steps',
      calm: true,
      scene: 'one object or product from the topic, alone, on a seamless studio backdrop; never a room, a street or a landscape',
      avoid: ['crowd', 'street', 'city', 'landscape', 'forest', 'beach', 'room', 'cluttered', 'messy'],
      drop: ['dramatic', 'moody', 'dark', 'neon', 'golden hour', 'sunset'],
      frame: 'one object centered on a seamless light grey backdrop, seen straight on, wide empty space all around it',
      shots: [],
    },
    style: { palette: { background: '#FFFFFF', text: '#111111', accent: '#D9050F' }, frame: 'card', card: 'square', decor: ['grid'], counter: 'padded', title: 0.14, text: 'flat', alt: { background: '#111111', text: '#FFFFFF', accent: '#FF2A2A' }, index: true },
    demo: [
      { role: 'cover', headline: msg('Good design is *less* design'), scene: 'a single red chair on a seamless light grey studio backdrop, even soft light, centered, lots of empty space' },
      { role: 'steps', headline: msg('Before you publish'), items: [msg('Remove one element'), msg('Align to the grid'), msg('Keep one color')] },
      { role: 'cta', headline: msg('*Share* it with your team') },
    ],
  },
  {
    id: 'paper',
    name: msg('Warm paper'),
    about: msg('Paper, a highlighter and handwritten notes. Step by step, study, habits.'),
    font: 'paper',
    look: 'top-down flat lay photography on warm kraft paper and a wooden desk, pencils, notebooks and coffee, natural daylight, soft film grain, cozy and handmade',
    layouts: ['steps', 'list', 'point'],
    rules: {
      voice: 'a friendly study buddy: practical and simple, every step starts with a verb',
      words: [2, 7], quote: 12, body: 20, items: 7,
      hook: 'a promise of a simple method',
      cta: 'save it',
      need: 'steps',
      calm: true,
      scene: 'things on a desk or a table seen from directly above: notebooks, papers, tools or food of the topic, arranged by hand',
      avoid: ['low angle', 'eye level', 'side view', 'profile', 'wide shot', 'landscape', 'street', 'crowd', 'portrait', 'standing', 'walking'],
      drop: ['dramatic', 'moody', 'neon', 'cinematic', '3d'],
      frame: 'a top-down flat lay seen from directly above, objects arranged neatly on warm paper or wood',
      shots: [],
    },
    style: { palette: { background: '#F4ECDD', text: '#2B2622', accent: '#B4441E', mark: '#FFE066' }, frame: 'card', card: 'polaroid', decor: ['paper'], counter: 'page', title: 0.13, text: 'flat' },
    demo: [
      { role: 'cover', headline: msg('Study *less*, remember more'), scene: 'top-down view of an open notebook with pencils, sticky notes and a cup of coffee on a wooden desk, natural daylight' },
      { role: 'steps', headline: msg('Read, write, check'), items: [msg('Read once, then close the book'), msg('Write what you remember'), msg('Check the gaps the next day')] },
      { role: 'cta', headline: msg('*Save* for your next exam') },
    ],
  },
  {
    id: 'news',
    name: msg('Vintage newspaper'),
    about: msg('Black and white photos and printed columns. Stories, history, opinion.'),
    font: 'editorial',
    look: 'black and white 1970s documentary press photography, natural light, visible film grain, candid moments, strong contrast, timeless',
    layouts: ['point', 'quote', 'compare'],
    rules: {
      voice: 'a newspaper front page: factual headlines that say what happened, no hype',
      words: [3, 8], quote: 14, body: 25, items: 8,
      hook: 'a news headline that states what happened',
      cta: 'comment',
      need: 'quote',
      calm: true,
      quoted: true,
      scene: 'real moments of people and places as a press photographer saw them: streets, workplaces, faces, hands at work',
      avoid: ['3d', 'render', 'cartoon', 'illustration', 'neon', 'futuristic', 'hologram', 'studio backdrop', 'seamless', 'flat lay'],
      drop: ['colorful', 'colourful', 'vibrant', 'pastel', 'saturated', 'golden', 'bright colors', 'in color'],
      frame: 'a candid documentary photo, natural light, the subject caught in the moment, real depth',
      shots: ['a wide street view', 'a medium shot of people at work', 'a close detail of hands or objects'],
    },
    style: { palette: { background: '#EDE6D6', text: '#1A1A1A', accent: '#9B1C1C' }, frame: 'card', card: 'square', decor: ['masthead', 'paper'], counter: 'padded', filter: 'bw', title: 0.14, text: 'flat', index: true, quoteMark: true },
    demo: [
      { role: 'cover', headline: msg('The day the city *went dark*'), scene: 'a crowded city street at dusk with old cars and people looking up at unlit buildings, documentary photo' },
      { role: 'quote', headline: msg('“Nobody knew what time it was.”') },
      { role: 'cta', headline: msg('*Comment* your story') },
    ],
  },
  {
    id: 'film',
    name: msg('Grainy film'),
    about: msg('35 mm at golden hour, warm and nostalgic. Travel, food, everyday life.'),
    font: 'elegant',
    look: '35mm analog film photography, golden hour, warm faded colors, soft halation, candid and nostalgic, natural film grain',
    layouts: ['point', 'quote', 'list'],
    rules: {
      voice: 'personal and nostalgic, like a diary: "we" and "I", warm and simple',
      words: [2, 7], quote: 12, body: 18, items: 6,
      hook: 'a personal moment or memory',
      cta: 'share it',
      calm: true,
      scene: 'candid everyday moments of travel, food or daily life, people seen naturally, never posed',
      avoid: ['3d', 'render', 'cgi', 'studio backdrop', 'seamless', 'cartoon', 'illustration', 'futuristic', 'neon'],
      drop: ['crisp', 'hyperrealistic', '8k', '4k', 'clinical'],
      frame: 'a candid 35mm snapshot, slightly off-center, natural light',
      shots: ['a candid medium shot', 'a wide view of the place', 'a close detail of hands or food'],
    },
    style: { palette: { background: '#2B211C', text: '#F2E6D6', accent: '#E0894F' }, frame: 'photo', decor: ['grain'], counter: 'stamp', title: 0.13, text: 'dim', dim: 'brightness(0.36) sepia(0.3) saturate(0.9)', shade: 0.7 },
    demo: [
      { role: 'cover', headline: msg('A weekend by the *sea*'), scene: 'a woman in a linen dress walking along a seaside promenade at golden hour, warm sun flare, candid from behind' },
      { role: 'list', headline: msg('What we packed'), items: [msg('A film camera'), msg('A good book'), msg('No plans at all')] },
      { role: 'cta', headline: msg('*Share* with who you would take') },
    ],
  },
  {
    id: 'tech',
    name: msg('Midnight tech'),
    about: msg('Dark, sharp and lime numbers. AI, software, finance, data.'),
    font: 'tech',
    look: 'dark sleek 3D render, glass and brushed metal, cool blue rim light, soft bokeh, deep navy background, futuristic and precise',
    layouts: ['list', 'compare', 'point'],
    rules: {
      voice: 'precise and calm, like good product docs: concrete claims, no hype',
      words: [3, 7], quote: 12, body: 16, items: 5,
      hook: 'a concrete claim about what changes',
      cta: 'follow',
      calm: true,
      scene: 'one object or device as a sleek 3D render: glass, metal and light on a dark background; no people',
      avoid: ['man', 'men', 'woman', 'women', 'person', 'people', 'crowd', 'face', 'rustic', 'vintage', 'watercolor', 'pastel', 'flat lay', 'top-down'],
      drop: ['warm', 'cozy', 'cosy', 'golden hour', 'sunlit'],
      frame: 'one object resting or floating in the dark, lit by a thin rim light, deep shadow around it',
      shots: ['a three-quarter view', 'a macro close-up of the surface', 'a wide view with the object small in the dark'],
    },
    style: { palette: { background: '#0B0F1A', text: '#E6EAF2', accent: '#C6FF3D' }, frame: 'photo', decor: ['glow'], counter: 'mono', title: 0.14, text: 'dim', dim: 'brightness(0.28) saturate(1.1) blur(3px)' },
    demo: [
      { role: 'cover', headline: msg('Your laptop is now an *AI lab*'), scene: 'a sleek glass cube glowing with soft blue light floating above a dark brushed metal desk, deep navy background, bokeh' },
      { role: 'list', headline: msg('Runs on your *own* machine'), items: [msg('No cloud account'), msg('Your files stay local'), msg('Works offline')] },
      { role: 'cta', headline: msg('*Follow* for the next one') },
    ],
  },
  {
    id: 'brutal',
    name: msg('Neo-brutalist'),
    about: msg('Thick borders, hard shadows and cobalt blue. Marketing, lists, personal brand.'),
    font: 'bold',
    look: 'bold flat-color studio photography, a single subject on a saturated cobalt blue backdrop, hard light, crisp shadows, playful pop-art energy',
    layouts: ['list', 'point', 'compare'],
    rules: {
      voice: 'a punchy listicle: short, bold, confident and a little playful',
      words: [2, 5], quote: 10, body: 0, items: 4,
      hook: 'a bold promise or the title of a list',
      cta: 'follow',
      need: 'list',
      calm: false,
      scene: 'one everyday object from the topic, alone, on a flat saturated cobalt blue backdrop',
      avoid: ['crowd', 'group of', 'landscape', 'street', 'forest', 'beach', 'room', 'interior', 'kitchen', 'office', 'cluttered'],
      drop: ['soft light', 'moody', 'pastel', 'muted', 'natural light', 'golden hour'],
      frame: 'one object centered on a flat cobalt blue backdrop, hard light and a crisp shadow, nothing else in the frame',
      shots: [],
    },
    style: { palette: { background: '#1D38EB', text: '#FFFFFF', accent: '#FFE600' }, frame: 'card', card: 'brutal', decor: [], counter: 'pill', title: 0.16, text: 'flat', alt: { background: '#FFE600', text: '#111111', accent: '#1D38EB' }, index: true },
    demo: [
      { role: 'cover', headline: msg('Posts that *always* work'), scene: 'a yellow retro telephone on a saturated cobalt blue backdrop, hard studio light, crisp shadow, centered' },
      { role: 'list', headline: msg('Start with these'), items: [msg('Behind the scenes'), msg('A hot take'), msg('Before and after')] },
      { role: 'cta', headline: msg('*Follow* for more') },
    ],
  },
  {
    id: 'agency',
    name: msg('Agency'),
    about: msg('A 3D object, huge type and cream and black slides. Brands, services, launches.'),
    font: 'geist',
    look: 'premium 3D render of one single glossy object on a seamless warm cream backdrop, soft studio light, gentle contact shadow, orange accents, clean commercial advertising look',
    layouts: ['point', 'list', 'steps'],
    rules: {
      voice: 'a confident creative agency: short declarative lines that end with a period, no hype words',
      words: [2, 5],
      quote: 10,
      body: 10,
      items: 4,
      hook: 'a short confident promise that ends with a period',
      cta: 'get in touch',
      calm: true,
      scene: 'one single glossy 3D object that stands for the idea (a bulb, a key, a paper plane, a gear), alone on a seamless cream backdrop; no people',
      avoid: ['man', 'men', 'woman', 'women', 'person', 'people', 'crowd', 'face', 'room', 'street', 'landscape', 'cluttered', 'collage'],
      drop: ['dark', 'moody', 'neon', 'gritty', 'vintage', 'grainy'],
      frame: 'one glossy object alone in the lower half of the frame on a seamless warm cream backdrop, soft contact shadow, the upper half completely empty',
      shots: ['a three-quarter view', 'a close-up of the object', 'the object small in the lower half'],
    },
    style: { palette: { background: '#F1ECE4', text: '#111111', accent: '#E84A05' }, frame: 'photo', decor: ['orb'], counter: 'padded', title: 0.155, text: 'flat', alt: { background: '#111111', text: '#F5F1EA', accent: '#FF5B14' }, index: true, coverPlace: 'top', light: true },
    demo: [
      { role: 'cover', headline: msg('Ideas that *grow.*'), body: msg('Strategy, creativity and real results.'), scene: 'a glossy 3D light bulb with a warm orange glow inside, standing alone in the lower half of a seamless warm cream studio backdrop, soft contact shadow' },
      { role: 'list', headline: msg('What we *build.*'), items: [msg('Brand identity'), msg('Content that converts'), msg('Campaigns that last')] },
      { role: 'cta', headline: msg("Let's *talk.*"), body: msg('Your next idea starts here.') },
    ],
  },
]

/** O modelo pelo id; id desconhecido (documento de uma versão que tinha outro), nenhum. @param {unknown} id */
export const templateOf = id => CAROUSEL_TEMPLATES.find(t => t.id === id) ?? null

/** Os layouts que o modelo aceita: os dele, mais a capa, o ponto (a maioria dos slides, nas regras do sistema) e a chamada final. @param {CarouselTemplate} t */
export const layoutsOf = t => ['cover', ...new Set(['point', ...t.layouts]), 'cta']

/**
 * O pedido ao modelo de texto, com o modelo escolhido: o visual é fixo (as cenas combinam com ele) e os layouts que o modelo
 * prefere. Sem modelo, o pedido de antes (eval:carousel mede os dois).
 * Com as regras (rules), elas vão no pedido, curtas e no imperativo, uma por linha, sem exemplo de texto pronto: o 4B copia exemplo
 * (os 4 slides do sistema, a frase da capa), então a regra diz a forma ("3 a 6 palavras, começa com um verbo") e nunca as palavras.
 * O sistema (carouselSystem) não muda: o caminho sem modelo continua igual, byte a byte, e o que vale para um modelo só fica aqui.
 * Sem rules (o eval:carousel --before), o pedido de antes das regras, para comparar.
 * @param {string} prompt o carouselPrompt @param {CarouselTemplate | null} t
 */
export function withTemplate(prompt, t) {
  if (!t) return prompt
  const r = t.rules
  const tail = `\nVisual style (fixed, write scenes that suit it): ${t.look}.\nPrefer these layouts where they fit: ${t.layouts.join(', ')}.\nAnswer with the JSON object only.`
  if (!r) return prompt.replace(/\nAnswer with the JSON object only\.$/, tail)
  // Quantos slides: o carouselPrompt diz ("Slides: exactly 6"); o layout obrigatório só vale a partir de 5.
  const count = Number(prompt.match(/\nSlides: exactly (\d+),/)?.[1]) || 0
  const allowed = layoutsOf(t)
  const quoted = (/** @type {string[]} */ list) => list.map(x => `"${x}"`).join(', ')
  const lines = [
    `Template "${t.name}": follow every rule below exactly.`,
    `- Voice: ${r.voice}.`,
    `- Cover headline: ${r.hook}, ${r.words[0]} to ${r.words[1]} words.`,
    `- Every headline: at most ${r.words[1]} words${allowed.includes('quote') ? `; a "quote" at most ${r.quote} words${r.quoted ? ', between quotation marks' : ''}` : ''}. Exactly one key word, or two words together, between *asterisks*. No emojis${r.calm ? ', no exclamation marks' : ''}.`,
    r.body ? `- "body": at most ${r.body} words, or leave it out.` : '- No "body" on any slide: the headline says it all.',
    allowed.some(x => x === 'list' || x === 'steps' || x === 'compare') ? `- Each item: at most ${r.items} words.` : '',
    `- Layouts: only ${quoted(allowed)}.${r.need && count >= 5 ? ` At least one "${r.need}" slide.` : ''}${r.cta ? ` The last slide is a "cta" that asks people to ${r.cta}.` : ''}`,
    `- Scenes, in English: ${r.scene}. Never in a scene: ${r.avoid.join(', ')}.`,
    allowed.includes('compare') ? '- In a "compare", the two labels are two different, opposite things.' : '',
    '- Never write a percentage or a multiplier (like 3x) that is not in the topic.',
  ].filter(Boolean)
  return prompt.replace(/\nAnswer with the JSON object only\.$/, `\n${lines.join('\n')}${tail}`)
}

/** Palavras de um texto do slide. Japonês e chinês não separam palavras: cada 3 caracteres contam uma (aproximado, a favor do modelo). @param {unknown} text */
export function wordsIn(text) {
  const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu
  const plain = String(text ?? '').replace(/\*/g, ' ')
  const cjk = (plain.match(CJK) ?? []).length
  return plain.replace(CJK, ' ').split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length + Math.ceil(cjk / 3)
}

/** A lista de palavras (em inglês) como expressão: hífen e espaço valem o mesmo, e o plural também conta. @param {string[]} list */
const anyOf = list => (list.length ? new RegExp(`\\b(?:${list.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[- ]/g, '[- ]?')).join('|')})(?:e?s)?\\b`, 'gi') : null)
/** Figura de estatística: porcentagem e multiplicador ("80%", "3x", "2×", "10倍"). Número de passo ("1.") e quantidade ("5 dicas") não contam. */
const STAT = /(\d+(?:[.,]\d+)?)\s*(?:%|×|倍|x(?![\p{L}\d])|percent\b|por cento|por ciento|pour cent|prozent)/giu
/** Uma folga de uma palavra no título e nos itens: o alemão e o português pedem artigo onde o inglês não pede. */
const SLACK = 1

/**
 * Confere e acerta o plano pelas regras do modelo (readCarousel chama depois das regras de todo plano). O que dá para acertar sem
 * mudar o sentido é acertado aqui, sem gastar uma resposta do modelo: "!" nos modelos calmos, emoji, destaque a mais, texto menor
 * nos modelos sem ele, citação sem aspas no Jornal, estilo na cena que briga com o visual fixo, lista e passo a passo trocados, citação
 * com cena virando ponto. O resto volta ao modelo, em inglês, dizendo a regra: título longo, item longo, layout que o modelo não tem,
 * cena com o que o modelo proíbe, cena repetida, porcentagem que não está no tema, a chamada final e o layout obrigatório.
 * Muda os slides; devolve os erros.
 * @param {{ role: string, headline: string, body?: string, scene?: string, items?: string[], stat?: string, columns?: { label: string, items: string[] }[] }[]} slides
 * @param {CarouselTemplate} t @param {{ brief?: string, count?: number }} [o] count: os slides pedidos
 */
export function fitTemplate(slides, t, { brief = '', count = slides.length } = {}) {
  const r = t.rules
  if (!r) return []
  /** @type {string[]} */
  const errors = []
  const allowed = layoutsOf(t)
  const said = (brief.match(/\d+(?:[.,]\d+)?/g) ?? []).map(d => d.replace(',', '.'))
  const avoid = anyOf(r.avoid)
  const drop = anyOf(r.drop)
  const tidy = (/** @type {string} */ s) => s.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()
  // Emoji (a fonte do slide não tem) e, nos modelos calmos, a exclamação: saem.
  const clean = (/** @type {string} */ s) => {
    const plain = s.replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    return tidy(r.calm ? plain.replace(/[!¡]+/g, '') : plain)
  }
  /** @type {Map<string, number>} */
  const seen = new Map()
  slides.forEach((s, i) => {
    const at = `Slide ${i + 1}`
    // O layout: lista e passo a passo têm os mesmos campos; citação com cena vira ponto. O resto volta ao modelo.
    if (!allowed.includes(s.role)) {
      const swap = s.role === 'list' && allowed.includes('steps') ? 'steps' : s.role === 'steps' && allowed.includes('list') ? 'list' : s.role === 'quote' && s.scene ? 'point' : null
      if (swap) s.role = swap
      else errors.push(`${at}: the "${t.name}" template has no "${s.role}" layout: use one of ${allowed.map(x => `"${x}"`).join(', ')}.`)
    }
    // O texto: emoji e exclamação fora, um destaque só (o primeiro fica), citação do Jornal entre aspas, sem texto menor onde não tem.
    let head = clean(s.headline)
    let first = true
    head = head.replace(/\*([^*]+)\*/g, (m, inner) => (first ? ((first = false), m) : inner))
    if (r.quoted && s.role === 'quote' && head && !/^["“«„'‘「]/.test(head)) head = `“${head}”`
    s.headline = head
    if (s.body !== undefined) {
      const body = clean(s.body)
      if (!r.body || !body) delete s.body
      else s.body = body
    }
    if (s.items) s.items = s.items.map(clean).filter(Boolean)
    for (const c of s.columns ?? []) c.items = c.items.map(clean).filter(Boolean)
    // O tamanho: a tela encolhe a letra do título longo e o modelo perde a cara (o pôster vira parágrafo).
    const max = s.role === 'quote' ? r.quote : r.words[1]
    const words = wordsIn(head)
    if (s.role !== 'compare' && words > max + SLACK) errors.push(`${at}: the headline has ${words} words; this template allows at most ${max}.`)
    // A mesma folga de uma palavra do limite de cima, para baixo (capa curta em português e alemão: "Treine pesado").
    if (i === 0 && words < Math.max(2, r.words[0] - 1)) errors.push(`${at}: the cover headline needs ${r.words[0]} to ${r.words[1]} words.`)
    if (i === 0 && !/\*[^*]+\*/.test(head)) errors.push(`${at}: put the one key word of the cover headline between *asterisks*.`)
    if (s.body && wordsIn(s.body) > r.body) errors.push(`${at}: "body" has ${wordsIn(s.body)} words; at most ${r.body}, or leave it out.`)
    const items = [...(s.items ?? []), ...(s.columns ?? []).flatMap(c => c.items)]
    if (items.some(x => wordsIn(x) > r.items + SLACK)) errors.push(`${at}: each item has at most ${r.items} words.`)
    // Estatística inventada: o 4B põe "80% das pessoas" em qualquer título, não só no slide "number" (que readCarousel já confere).
    for (const text of [head, s.body ?? '', ...items]) {
      const bad = [...text.matchAll(STAT)].find(m => !said.includes(m[1].replace(',', '.')))
      if (bad) {
        errors.push(`${at}: "${bad[0].trim()}" is not in the topic. Never invent a statistic.`)
        break
      }
    }
    // A cena: estilo que briga com o visual fixo sai; assunto ou enquadramento que o modelo não tem volta ao modelo.
    if (s.scene) {
      const kept = drop ? tidy(s.scene.replace(drop, '').replace(/\b(an?|the)\s*,\s*/gi, '$1 ').replace(/,\s*,/g, ',').replace(/^[,\s]+|[,\s]+$/g, '')) : s.scene
      if (kept) s.scene = kept
      const hit = avoid && s.scene.match(avoid)
      if (hit) errors.push(`${at}: "scene" does not fit the "${t.name}" template (${hit[0].toLowerCase()}): ${r.scene}.`)
      // A mesma cena duas vezes: o Klein faz a mesma imagem (no panorama a paisagem calma se repete de propósito).
      const key = s.scene.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      if (!t.panorama && seen.has(key)) errors.push(`${at}: "scene" repeats slide ${seen.get(key)}: show another subject or moment.`)
      else seen.set(key, i + 1)
    }
  })
  // O layout que dá a cara do modelo (o passo a passo do Papel e do Suíço, a lista do Neobrutalista, a citação do Jornal).
  if (r.need && count >= 5 && !slides.some(s => s.role === r.need)) {
    const other = r.need === 'steps' ? 'list' : r.need === 'list' ? 'steps' : null
    const twin = other ? slides.find(s => s.role === other) : undefined
    if (twin) twin.role = r.need
    else errors.push(r.need === 'quote' ? `Turn one "point" slide into a "quote": one key sentence${r.quoted ? ' between quotation marks' : ''}.` : `Add one "${r.need}" slide: this template needs it.`)
  }
  if (r.cta && slides.length && slides.at(-1)?.role !== 'cta') errors.push(`The last slide must be a "cta" that asks people to ${r.cta}.`)
  return errors
}

/**
 * Luminância relativa (WCAG) de #rrggbb, e o contraste entre duas cores: o teste confere o texto de cada modelo no fundo dele.
 * @param {string} hex
 */
export function relLum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
/** @param {string} a @param {string} b */
export const contrastOf = (a, b) => {
  const [x, y] = [relLum(a), relLum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** A cor do texto sobre a cor de destaque (a chamada final usa o destaque de fundo): a do modelo, se ler, senão preto ou branco. @param {Palette} p */
export const onAccent = p => (contrastOf(p.text, p.accent) >= 4.5 ? p.text : contrastOf('#111111', p.accent) >= contrastOf('#FFFFFF', p.accent) ? '#111111' : '#FFFFFF')
