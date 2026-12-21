// Andamento de um pedido como o motor o executa: em que etapa está, em palavras, e quantos dos nós que ele vai rodar já terminaram.
// A ideia veio da interface do ComfyUI (o nome do nó rodando vira uma palavra; a barra do total conta nós), com uma diferença: o
// motor carrega o modelo só quando o amostrador começa, então "amostrador sem passo ainda" é carregar, não gerar.

/**
 * A etapa de um nó, pelo tipo dele. null: o nó não muda o que a tela diz (latente vazio, números, escolhas).
 * load: abrindo os arquivos (os carregadores só abrem; o peso vai para a placa no amostrador); read: o modelo de texto lendo a
 * descrição; see: a imagem de entrada virando latente; sample: o amostrador (sem passo ainda, carregando o modelo); decode:
 * latente virando pixels; upscale: ampliando; video: montando o vídeo; save: gravando o arquivo.
 * @param {string} type
 * @returns {'load' | 'read' | 'see' | 'sample' | 'decode' | 'upscale' | 'video' | 'save' | null}
 */
export function phaseOf(type) {
  const t = String(type ?? '')
  if (/Sampler(?!Select)/.test(t)) return 'sample'
  if (/^CreateVideo|^SaveVideo|^SaveWEBM|^SaveAnimated|SaveGIF$/.test(t)) return 'video'
  if (/^Save|^Preview/.test(t)) return 'save'
  if (/Decode/.test(t)) return 'decode'
  if (/VAEEncode|ImageToLatent|InpaintModelConditioning/.test(t)) return 'see'
  if (/TextEncode/.test(t)) return 'read'
  if (/Upscale(?!.*Loader)/.test(t) && !/^Latent/.test(t)) return 'upscale'
  // LoadImage, LoadVideo e LoadAudio abrem a entrada da pessoa, não o modelo.
  if (/Loader|^Checkpoint/.test(t)) return 'load'
  return null
}

/**
 * Os nós que o motor vai rodar: os de saída (output_node no catálogo) e tudo de que eles precisam. Nó solto que não leva a
 * uma saída fica parado no motor e não conta. Sem catálogo (ou sem saída que ele conheça), contam todos.
 * @param {Record<string, any>} graph pedido de API { id: { class_type, inputs } }
 * @param {Record<string, any>} [known] o /object_info do motor
 * @returns {Set<string>}
 */
export function nodesToRun(graph, known = {}) {
  const ids = Object.keys(graph ?? {})
  const outs = ids.filter(id => known?.[graph[id]?.class_type]?.output_node === true)
  if (!outs.length) return new Set(ids)
  const seen = new Set()
  const stack = [...outs]
  while (stack.length) {
    const id = /** @type {string} */ (stack.pop())
    if (seen.has(id) || !graph[id]) continue
    seen.add(id)
    for (const v of Object.values(graph[id]?.inputs ?? {})) {
      // Ligação a outro nó: [id, saída]. Lista de valores (sem id de nó do pedido) não é ligação.
      if (Array.isArray(v) && v.length === 2 && Number.isInteger(v[1]) && graph[String(v[0])]) stack.push(String(v[0]))
    }
  }
  return seen
}

/**
 * Conta os nós terminados de uma ida ao motor: um nó termina quando o motor passa para o seguinte (ou acaba, nó null);
 * os que ele reaproveitou do cache chegam todos de uma vez. Nó fora da lista (expandido pelo motor) não conta.
 * @param {Set<string>} toRun
 */
export function tally(toRun) {
  const finished = new Set()
  /** @type {string | null} */
  let current = null
  const state = () => ({ done: finished.size, total: toRun.size })
  return {
    /** @param {unknown[]} nodes */
    cached(nodes) {
      for (const n of nodes ?? []) if (toRun.has(String(n))) finished.add(String(n))
      return state()
    },
    /** @param {string | null} node */
    executing(node) {
      if (current !== null && toRun.has(current)) finished.add(current)
      current = node === null || node === undefined ? null : String(node)
      return state()
    },
    state,
  }
}
