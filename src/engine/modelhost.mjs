// @ts-check
// Página Modelos, o lado do app (models.mjs, src/renderer/Models.tsx): tudo o que o motor enxerga no disco, por pasta, com tamanho e
// onde está, e apagar um modelo. O processo principal (main.mjs) entrega aqui o motor, os fluxos prontos e as pastas de modelos.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { dialog, shell } from 'electron'
import { tr } from '../i18n.mjs'
import { obj, oneOf, str } from './actions.mjs'
import { CAMERA_FILES } from './camera.mjs'
import { CINEMA_FILES } from './cinema.mjs'
import { CONTROL_KINDS, controlFiles, READER_FILES } from './control.mjs'
import { IMAGE_TEMPLATES, LIGHTER } from './image.mjs'
import { writeWhole } from './history.mjs'
import { fileObjective } from './models.mjs'
import { PICK_MODEL } from './select.mjs'
import { countModels, foldersIn, otherModelFiles, rootsIn, withoutRoot, withRoot } from './othermodels.mjs'

/** @typedef {import('../main.mjs').Template} Template */

/**
 * Registra as ações da página Modelos.
 * @param {{
 *   home: string, data: string, getWin: () => unknown, restartEngine: () => Promise<any>, getEngine: () => { url: string } | null | undefined, boot: () => Promise<any>,
 *   loadTemplates: () => Promise<Template[]>, installed: (dirs: string[]) => Promise<Map<string, Set<string>>>, knownNodes: () => Promise<Record<string, any>>,
 *   imageFiles: (t: Template, known: Record<string, any>) => { name: string, directory: string }[], imageCheckpoints: (url: string) => Promise<string[]>,
 *   thumbFiles: () => Map<string, string>, modelDirs: (folder: string) => { dir: string, own: boolean }[], jobs: Map<string, unknown>, dropCatalog: () => void,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps dropCatalog: o catálogo do motor precisa ser lido de novo
 */
export function modelHost({ home, data, getWin, getEngine, boot, restartEngine, loadTemplates, installed, knownNodes, imageFiles, imageCheckpoints, thumbFiles, modelDirs, jobs, dropCatalog, action }) {
  const MODEL_FOLDERS = ['checkpoints', 'diffusion_models', 'unet', 'loras', 'text_encoders', 'clip', 'vae', 'upscale_models', 'controlnet', 'model_patches', 'clip_vision', 'background_removal', 'geometry_estimation', 'detection', 'frame_interpolation', 'optical_flow', 'latent_upscale_models', 'embeddings']

  action('frames:model-files', { name: 'models.files', description: 'Every model file the engine sees, by folder, with size, owner folder and which workflows use it.', risk: 'read', input: obj() }, async () => {
    await boot()
    const engine = getEngine()
    if (!engine) throw new Error(tr('The engine is not running.'))
    // Quais arquivos são de qual modelo atual da aba Imagem (para "Usar" e para o nome amigável) e quais fluxos usam cada um.
    const all = await loadTemplates()
    const images = all.filter(t => IMAGE_TEMPLATES.includes(t.name))
    const have = await installed(all.flatMap(t => t.models.map(m => m.directory)))
    const known = await knownNodes()
    // Modelo da aba Imagem está pronto com os arquivos que ela usa, mesmo sem os extras do fluxo inteiro.
    const filesOf = (/** @type {Template} */ t) => {
      try {
        return images.includes(t) ? imageFiles(t, known) : t.models
      } catch {
        return t.models // este motor não monta mais o fluxo no modo simples
      }
    }
    const ready = (/** @type {Template} */ t) => filesOf(t).every(m => have.get(m.directory)?.has(m.name))
    // O motor trata unet como diffusion_models e clip como text_encoders: mesma pasta para comparar.
    const same = (/** @type {string} */ a, /** @type {string} */ b) => {
      const norm = (/** @type {string} */ d) => (/** @type {Record<string, string>} */ ({ unet: 'diffusion_models', clip: 'text_encoders' }))[d] ?? d
      return norm(a) === norm(b)
    }
    const usable = await imageCheckpoints(engine.url)
    const out = []
    for (const folder of MODEL_FOLDERS) {
      const res = await fetch(`${engine.url}/models/${encodeURIComponent(folder)}`)
      if (!res.ok) continue
      for (const name of /** @type {string[]} */ (await res.json())) {
        const found = modelDirs(folder).map(d => ({ ...d, file: path.join(d.dir, name) })).find(d => existsSync(d.file))
        const base = path.basename(name)
        // Versão leve (LIGHTER) ganha o nome do modelo inteiro: o Klein fp8 do Editar é o FLUX.2 Klein 4B, não "Flux 2 Klein 4b Fp8".
        const full = Object.keys(LIGHTER).find(k => LIGHTER[k].file === base)
        const tpl = images.find(t => t.models.some(m => m.name === base || m.name === full))
        const users = all.filter(t => t.models.some(m => m.name === base && same(m.directory, folder)))
        const main = tpl && folder !== 'text_encoders' && folder !== 'vae'
        const use = folder === 'checkpoints' && usable.includes(name) ? 'ckpt' : folder !== 'checkpoints' && main ? `tpl:${tpl.name}` : null
        // O que se abre com um clique primeiro: no modo simples e com tudo baixado.
        const way = use ? undefined : [...users].sort((a, b) => Number(!!b.app) - Number(!!a.app) || Number(ready(b)) - Number(ready(a)))[0]
        out.push({
          folder,
          name,
          bytes: found ? statSync(found.file).size : 0,
          own: !!found?.own,
          use,
          open: way ? { name: way.name, title: way.title, app: !!way.app, why: way.appReason } : null,
          // O mesmo nome da aba Imagem e da legenda; sem fluxo da lista, a interface usa o nome do arquivo.
          title: main ? tpl.model : null,
          // Para que serve, pelos fluxos que o usam (a página Modelos agrupa por isso).
          objective: READER_FILES.includes(base) ? 'tools' : fileObjective(folder, users.map(t => t.objective)),
          // A capa do fluxo que o usa: a arte dele na página Modelos (peça compartilhada por vários fluxos não tem uma cara só).
          art: folder === 'text_encoders' || folder === 'vae' ? null : (tpl && main ? [tpl, ...users] : users).map(t => `${t.name}-1.webp`).filter(f => thumbFiles().has(f)).map(f => `frames://template/${encodeURIComponent(f)}`)[0] ?? null,
          usedBy: [
            ...users.map(t => t.title),
            ...(CONTROL_KINDS.some(k => controlFiles(k).some(f => f.name === base)) ? [tr('Guide from a photo')] : []),
            ...([...CAMERA_FILES, ...CINEMA_FILES].some(f => f.name === base) ? [tr('Studio')] : []),
            ...(base === PICK_MODEL.name ? [tr('Edit')] : []),
          ],
          // Fluxos com tudo baixado que param de funcionar sem este arquivo.
          breaks: users.filter(ready).map(t => t.title),
        })
      }
    }
    return out
  })

  // Remove um modelo da pasta do Frames (arquivo apagado de vez; a interface confirma antes). Outras instalações não.
  action(
    'frames:model-remove',
    { name: 'models.remove', description: 'Delete a model file from the FramesUI folder for good (other installs are never touched).', risk: 'destructive', args: ['folder', 'name'], input: obj({ folder: oneOf(MODEL_FOLDERS), name: str(500) }, ['folder', 'name']) },
    async ({ folder, name }) => {
    if (!MODEL_FOLDERS.includes(String(folder))) throw new Error(tr('Unknown model folder.'))
    const dir = path.join(data, 'models', String(folder))
    const file = path.resolve(dir, String(name))
    if (!file.startsWith(dir + path.sep) || !existsSync(file)) throw new Error(tr('That model is not in the FramesUI folder.'))
    if (jobs.size) throw new Error(tr('Wait for the generation to finish before removing models.'))
    // No Windows, modelo carregado pelo motor fica travado: pede para ele soltar os modelos da memória antes.
    const running = getEngine()
    if (running) await fetch(`${running.url}/free`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ unload_models: true, free_memory: true }) }).catch(() => {})
    try {
      rmSync(file)
    } catch {
      throw new Error(tr('The engine is still using that model. Try again in a few seconds.'))
    }
    // O motor guarda a lista de modelos: lê de novo.
    dropCatalog()
    // Com o motor dormindo, liga: a página lê os arquivos por ele logo em seguida.
    const info = await boot().catch(() => null)
    const engine = getEngine()
    if (info && engine) info.models = await imageCheckpoints(engine.url)
    return info
    },
  )

  // Modelos de outro programa (othermodels.mjs): só a pasta é guardada; o motor lê a lista ao ligar.
  const listFile = otherModelFiles(home)[1]
  const chosen = () => (existsSync(listFile) ? readFileSync(listFile, 'utf8') : '')
  const save = (/** @type {string} */ yaml) => (yaml ? writeWhole(listFile, yaml) : rmSync(listFile, { force: true }))
  const idle = () => {
    if (jobs.size) throw new Error(tr('Wait for the generation to finish before changing these folders.'))
  }
  /** @param {string} next */
  const change = async next => {
    idle()
    const before = chosen()
    save(next)
    try {
      return await restartEngine()
    } catch (err) {
      save(before)
      await restartEngine()
      throw new Error(tr('The engine did not start with this change, so I went back to the previous one. {0}', String(/** @type {Error} */ (err).message).split('\n')[0]))
    }
  }
  action('frames:other-models', { name: 'models.others', description: 'The folders of other programs whose models are used here, with how many models each has (null: the folder is gone).', risk: 'read', ui: true, input: obj() }, () => rootsIn(chosen()).map(root => ({ root, models: countModels(root) })))
  action('frames:other-models-add', { name: 'models.others-add', description: 'Choose the folder of another program and use its models here. Nothing is copied.', risk: 'system', ui: true, input: obj() }, async () => {
    idle()
    // Nas provas, o arquivo de FRAMES_TEST_MODELS faz o papel do seletor.
    const forced = process.env.FRAMES_TEST_MODELS
    const pick = forced ? { canceled: false, filePaths: [readFileSync(forced, 'utf8')] } : await dialog.showOpenDialog(/** @type {import('electron').BrowserWindow} */ (getWin()), { title: tr('Choose the folder of the other program'), properties: ['openDirectory'] })
    const root = pick.canceled ? '' : pick.filePaths[0]
    if (!root) return null
    if (path.relative(home, root) === '' || !path.relative(data, root).startsWith('..') && !path.isAbsolute(path.relative(data, root))) throw new Error(tr('This is the FramesUI folder: its models are already here.'))
    const found = foldersIn(root)
    if (!Object.keys(found).length) throw new Error(tr('There are no model folders here. Choose the folder where the other program is installed, or its models folder.'))
    return change(withRoot(chosen(), root, found))
  })
  action('frames:other-models-remove', { name: 'models.others-remove', description: 'Stop using the models of another program. Its files stay as they are.', risk: 'system', ui: true, args: ['root'], input: obj({ root: str(1000) }, ['root']) }, ({ root }) => change(withoutRoot(chosen(), String(root))))

  action('frames:models-folder', { name: 'models.folder', description: 'Open the checkpoints or LoRAs folder in Windows Explorer.', risk: 'read', ui: true, args: ['kind'], input: obj({ kind: oneOf(['checkpoints', 'loras']) }) }, async ({ kind }) => {
    const folder = path.join(data, 'models', kind === 'loras' ? 'loras' : 'checkpoints')
    mkdirSync(folder, { recursive: true })
    await shell.openPath(folder)
  })
}
