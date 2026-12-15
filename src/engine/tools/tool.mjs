// @ts-check
// Molde de ferramenta: uma ferramenta nova (Trocar a luz, Expandir, Referências...) é dado + uma função pura que monta o pedido.
// Daqui saem o schema da ação no registro (src/engine/actions.mjs), então toda ferramenta já nasce disponível para o FramesUI
// MCP e o FramesUI Agent, e os controles que a tela desenha. Quem monta o pedido nunca fala com o motor: recebe o fluxo pronto e
// os valores já conferidos, e é testada com o fluxo real em test/fixtures/comfy.

import { bool, bytes, int, num, obj, oneOf, str } from '../actions.mjs'

/**
 * Controles que uma ferramenta pode pedir. label e os nomes das opções são texto da tela, em inglês (traduzidos com tr()).
 * image: uma imagem do histórico (file) ou uma foto nova (bytes, com o nome).
 * @typedef {{ id: string, label: string, required?: boolean } & (
 *   | { kind: 'text', max?: number }
 *   | { kind: 'image' }
 *   | { kind: 'choice', options: { value: string, label: string }[], value: string }
 *   | { kind: 'number', min: number, max: number, step?: number, value: number }
 *   | { kind: 'toggle', value: boolean }
 *   | { kind: 'seed' }
 * )} Control
 * @typedef {'image' | 'video' | 'audio' | 'model3d'} ResultKind
 * @typedef {{ file?: string, bytes?: Uint8Array, name?: string }} ImageValue
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   description: string,
 *   templates: string[],
 *   controls: Control[],
 *   result: ResultKind,
 *   build: (template: Record<string, any>, values: Record<string, any>, catalog: Record<string, any>) => Record<string, any>,
 * }} ToolSpec
 *   title: nome na tela (inglês, traduzido com tr()); description: para agentes, em inglês; templates: fluxos prontos do motor
 *   de onde vêm os arquivos (o primeiro é o que build recebe); build: monta o pedido ao motor com os valores já conferidos (para
 *   imagem, o nome dela na pasta de entrada do motor).
 */

const ID = /^[a-z][a-z0-9-]*$/
const KINDS = ['text', 'image', 'choice', 'number', 'toggle', 'seed']
const RESULTS = ['image', 'video', 'audio', 'model3d']

/** Schema de um controle, como a ação recebe. @param {Control} c @returns {import('../actions.mjs').Schema} */
function controlSchema(c) {
  switch (c.kind) {
    case 'text':
      return str(c.max ?? 5000)
    case 'image':
      return obj({ file: str(300), bytes, name: str(300) })
    case 'choice':
      return oneOf(c.options.map(o => o.value))
    case 'number':
      return num(c.min, c.max)
    case 'toggle':
      return bool
    case 'seed':
      return int(0, 2 ** 53 - 1)
  }
}

/**
 * Confere a ferramenta e devolve ela com o schema da entrada. Erro aqui é erro de quem escreveu a ferramenta: aparece nos testes.
 * @param {ToolSpec} spec
 */
export function defineTool(spec) {
  if (!ID.test(spec.id)) throw new Error(`Tool id must be lowercase with dashes: ${spec.id}`)
  if (!spec.title?.trim() || !spec.description?.trim()) throw new Error(`Tool ${spec.id} needs a title and a description.`)
  if (!spec.templates?.length) throw new Error(`Tool ${spec.id} needs at least one engine template.`)
  if (!RESULTS.includes(spec.result)) throw new Error(`Tool ${spec.id} has an unknown result: ${spec.result}`)
  if (typeof spec.build !== 'function') throw new Error(`Tool ${spec.id} needs a build function.`)
  const ids = new Set()
  for (const c of spec.controls) {
    if (!ID.test(c.id) || ids.has(c.id)) throw new Error(`Tool ${spec.id}: control id missing, repeated or invalid: ${c.id}`)
    ids.add(c.id)
    if (!KINDS.includes(c.kind)) throw new Error(`Tool ${spec.id}: unknown control kind ${c.kind}`)
    if (!c.label?.trim()) throw new Error(`Tool ${spec.id}: control ${c.id} needs a label.`)
    if (c.kind === 'choice' && (!c.options.length || !c.options.some(o => o.value === c.value))) throw new Error(`Tool ${spec.id}: choice ${c.id} needs options and a default among them.`)
    if (c.kind === 'number' && !(c.min <= c.value && c.value <= c.max)) throw new Error(`Tool ${spec.id}: number ${c.id} default must be between min and max.`)
  }
  const properties = Object.fromEntries(spec.controls.map(c => [c.id, controlSchema(c)]))
  const required = spec.controls.filter(c => c.required).map(c => c.id)
  return Object.freeze({ ...spec, input: obj(properties, required) })
}
/** @typedef {ReturnType<typeof defineTool>} Tool */

/**
 * Valores completos: o que veio, e o padrão de cada controle que não veio. Seed sem valor sorteia.
 * @param {Tool} tool @param {Record<string, unknown>} values @param {() => number} [random]
 */
export function withDefaults(tool, values, random = Math.random) {
  /** @type {Record<string, unknown>} */
  const out = {}
  for (const c of tool.controls) {
    const v = values[c.id]
    if (v !== undefined && v !== null) out[c.id] = v
    else if (c.kind === 'seed') out[c.id] = Math.floor(random() * 2 ** 32)
    else if ('value' in c) out[c.id] = c.value
  }
  return out
}
