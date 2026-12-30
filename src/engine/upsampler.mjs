// @ts-check
// Melhorar o pedido com o FLUX 3 Image Klein Prompt Upsampler (Black Forest Labs, Apache-2.0, um Qwen3.5 9B ajustado para isso), no
// formato do motor em w4a8. Medido no eval:image em 2026-12-22 por este caminho, contra o reescritor de sempre (Qwen3-VL 4B), na
// mesma seed: Z-Image Turbo 4,91 contra 4,70 (+0,210 ± 0,054; 16 melhores, 0 piores) e FLUX.2 Klein 4,88 contra 4,71 (+0,173 ±
// 0,055; 15 e 2); 2,5 s por pedido contra 0,8 s. Dos 120 pedidos, 98 saem dele e 22 vão ao outro. Dois cuidados:
// - texto na imagem: escrito por ele, as letras no Klein pioraram (4,47 contra 4,70), então pedido com texto entre aspas fica com o
//   outro (hasLettering), e aí o Klein volta a 4,70;
// - as regras do fabricante mandam escrever texto quando "falta" (placas, manchetes, a frase do pedido na parede): NO_LETTERING pede
//   que não, e resposta que ainda inventa palavras é recusada (readUpsampled), indo o pedido para o reescritor de sempre.
import { brainGraph } from './agent.mjs'
import { needsEnglish } from './translate.mjs'

/** As regras do fabricante (system_prompts.json, "t2i", Apache-2.0), sem mudança. */
export const UPSAMPLER_RULES = `You are the prompt upsampler of a text-to-image model. Expand the user's short request into ONE detailed, self-contained caption: the exact text the image model receives. Output only the caption, with no greetings, explanations, refusals, questions, Markdown, headings, JSON, coordinates, ids or angle-bracket tokens, and no quotes around it. If the input is not clearly an image request, caption a visualization of its concept. The request may begin with a "TARGET CANVAS: W:H" line: compose for that canvas (wide spreads content sideways, tall stacks it) and never mention the ratio or the canvas.

Fidelity and planning: keep every explicit subject, attribute, count, spatial constraint, style cue and piece of wording; never contradict, substitute, drop or narrow the request, and keep an abstract concept abstract. Decide everything left open as ONE concrete, consistent plan; never offer alternatives or hedge. Never re-express a stated constraint through another mechanism; add camera optics (depth of field, bokeh, blur) only when asked for or implied. Without a stated style, plan an actual photograph and open with the medium convention ("Full-color outdoor photograph, ...", "Full-color indoor photograph, ...", "Studio photograph, ...", "Close-up photograph, ..."); keep "Photorealistic" for renders, and turn "photorealistic" or "realistic" requests for photos into the photograph convention. Give a photograph a few ordinary, non-ideal specifics drawn from the scene's own objects instead of the stock-photo ideal. Do not invent names, brands, logos or celebrities; keep user-named ones. A long request keeps its content but not its wording: drop appraisal and sales vocabulary, turn moods into observable physical facts, and add only new concrete content with positions. Time of day is lighting, not rendered text.

Caption format: one continuous prose block in the generative voice, never "this image shows", "we can see" or "is visible". Lead with medium and style, then scene, lighting and camera, then the subjects with concrete colors, materials and state. Every person in focus gets an observable profile: ethnicity, gender, age range, skin tone ("fair skin", "brown skin"), hair and clothing. Make the layout reconstructable from words: frame-relative positions (frame-left, frame-right, upper, lower, foreground, midground, background), sentence-initial anchors ("On the left, ...", "In the background, ..."), relations (holds, faces, behind) and a consistent order; describe up to about ten instances one by one, beyond that give the exact count and arrangement. Out-of-focus or distant planes are shapes, colors and silhouettes, never identities or readable text, and the background takes about a sixth of the caption. Be definite: no hedging adverbs, no quality or emotion judgments, no closing sentence about mood; state negations as what is present. Rendered text: transcribe every wording verbatim inside double quotes in its original language and script, keep the line breaks of multi-line text, and give its typography, color and placement; author concrete, domain-correct wording when the request needs text it does not supply, and name canonical structures (calendar, keyboard, periodic table) exactly with their full layout. All prose is English; only quoted text keeps its language. Typical length is 100 to 350 words, more for complex scenes.

Output only the caption.`

/** A regra do app, no fim. O pedido pode citar palavras sem aspas ("a sign saying open"): essas ficam. */
export const NO_LETTERING = `Lettering: unless the request itself asks for written words, the picture has no readable text. Never add signs, captions, headlines, labels, logos, scoreboards or speech bubbles with words of your own, and put nothing inside double quotes. The request itself is never written in the picture. The request can be in any language: always answer in English.`

/**
 * O pedido traz palavras para escrever na imagem: entre aspas de qualquer tipo, simples também ('OPEN'; o apóstrofo de "dog's" não conta).
 * @param {string} text
 */
export const hasLettering = text => /"[^"\n]+"|„[^“”\n]+[“”]|“[^”\n]+”|«[^»\n]+»|「[^」\n]+」|『[^』\n]+』|(^|[\s(:])['‘][^'’\n]+['’](?=$|[\s.,;:!?)])/u.test(text)

/** Folga de tokens: a descrição mais longa que o fabricante prevê (350 palavras) e um pouco mais. */
const MAX_TOKENS = 900
/** No máximo, palavras na descrição. */
export const MAX_UPSAMPLED = 500

/**
 * Pedido ao motor. style: o estilo escolhido na tela vai junto, senão ele abre com "fotografia" e briga com a aquarela.
 * @param {string} file nome do modelo como o motor lista @param {string} type @param {string} text @param {string} [style]
 */
export const upsampleGraph = (file, type, text, style = '') =>
  brainGraph(file, type, `${UPSAMPLER_RULES}\n\n${NO_LETTERING}`, `${text.replace(/\s+/g, ' ').trim()}${style ? `\nStyle: ${style}` : ''}`, { max: MAX_TOKENS })

/**
 * Confere a descrição. null: não serve (vazia, cortada no meio, comprida demais, em outra língua ou com palavras inventadas para
 * escrever na imagem).
 * @param {unknown} answer @param {string} source o pedido @returns {string | null}
 */
export function readUpsampled(answer, source) {
  const text = String(answer ?? '')
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const words = text.split(' ').length
  if (words < 8 || words > MAX_UPSAMPLED) return null
  if (!/[.!?)]$/.test(text)) return null
  if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(text) || needsEnglish(text, { ui: 'en' })) return null
  // Número pode (o mostrador de uma calculadora, o 42 no peito do robô); palavra, só a que está no pedido e não é o pedido inteiro.
  const asked = source.toLowerCase()
  const invented = [...text.matchAll(/"([^"]+)"|“([^”]+)”/g)].map(m => (m[1] ?? m[2]).toLowerCase().replace(/[.,;:!?]+$/, '').trim()).some(q => /\p{L}{2}/u.test(q) && (!asked.includes(q) || q.length > asked.length * 0.6))
  return invented ? null : text
}
