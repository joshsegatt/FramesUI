// Pasta de dados de mentira, na pasta temporária do sistema: o motor é o fake-engine.cjs rodando no Node desta máquina, com os fluxos
// de test/fixtures/comfy no lugar dos que vêm com o motor, modelos vazios e um Histórico de 40 imagens. Nada é baixado.
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EDIT_ENCODER_TEMPLATE, EDIT_ENCODERS, EDIT_TEMPLATE, KLEIN_MODEL, KLEIN_VAE } from '../src/engine/edit.mjs'
import { CARD_FILES } from '../src/engine/image.mjs'
import { enginePaths, ENGINES } from '../src/engine/install.mjs'
import { templateModels } from '../src/engine/templates.mjs'

const templatesDir = (/** @type {string} */ engine) => path.join(engine, '.venv', process.platform === 'win32' ? 'Lib' : 'lib/python3.13', 'site-packages', 'comfyui_workflow_templates_json', 'templates')

export function fakeHome() {
  const home = mkdtempSync(path.join(os.tmpdir(), 'framesui-smoke-'))
  const { engine, python, data, marker } = enginePaths(home, 'frames')
  const { tag, versionFile } = ENGINES.frames
  const lib = templatesDir(engine)
  for (const d of [path.dirname(python), lib, path.join(data, 'output'), path.join(data, 'input')]) mkdirSync(d, { recursive: true })
  copyFileSync(process.execPath, python)
  writeFileSync(path.join(engine, 'package.json'), '{"type":"commonjs"}') // o Node só aceita um main.py assim
  copyFileSync('scripts/fake-engine.cjs', path.join(engine, 'main.py'))
  copyFileSync('test/fixtures/catalog.json', path.join(engine, 'catalog.json'))
  copyFileSync('src/renderer/assets/frames-mark.png', path.join(engine, 'figure.png'))
  copyFileSync('src/renderer/assets/studio/camera-static.mp4', path.join(engine, 'figure.mp4'))
  writeFileSync(path.join(engine, versionFile), `__version__ = "${tag.slice(1)}"\n`)
  writeFileSync(marker, tag)

  const names = readdirSync('test/fixtures/comfy').map(f => path.basename(f, '.json'))
  cpSync('test/fixtures/comfy', lib, { recursive: true })
  const area = (/** @type {string} */ n) => (n.startsWith('video') ? 'Video' : n.startsWith('image') ? 'Image' : n.startsWith('audio') ? 'Audio' : 'Image Tools')
  const groups = [...new Set(names.map(area))].map(title => ({
    title,
    templates: names.filter(n => area(n) === title).map(name => ({ name, title: `${name.replace(/^[a-z]+_|_/g, ' ').trim()}: Text to ${title}`, description: 'A ready-made workflow of the tests. Nothing is generated here.', tags: [title], size: 12e9 })),
  }))
  writeFileSync(path.join(lib, 'index.json'), JSON.stringify(groups))

  // Um .safetensors sem nenhuma camada: 8 bytes com o tamanho do cabeçalho, e o cabeçalho vazio.
  const empty = Buffer.concat([Buffer.from([2, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('{}')])
  const files = names.flatMap(n => templateModels(JSON.parse(readFileSync(path.join(lib, `${n}.json`), 'utf8'))))
  for (const m of [...files, { directory: 'checkpoints', name: 'juggernautXL_v8Rundiffusion.safetensors' }]) {
    mkdirSync(path.join(data, 'models', m.directory), { recursive: true })
    writeFileSync(path.join(data, 'models', m.directory, m.name), empty)
  }

  const pictures = readdirSync('src/renderer/assets/styles').filter(f => f.endsWith('.jpg'))
  const history = Array.from({ length: 40 }, (_, i) => {
    const file = `smoke_${i}.jpg`
    copyFileSync(path.join('src/renderer/assets/styles', pictures[i % pictures.length]), path.join(data, 'output', file))
    return { file, prompt: 'raposa na neve', seed: i, steps: 8, cfg: 1, width: 896, height: 1152, model: 'Z-Image Turbo', seconds: 5, at: Date.now() - i * 3_600_000, fav: true }
  })
  writeFileSync(path.join(data, 'frames-history.json'), JSON.stringify(history))
  return { home, data, clean: () => rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) }
}

/**
 * Os modelos de um PC que instalou hoje: do que o app baixa em outra versão para toda placa, só a versão baixada. Quem veio de uma versão
 * antiga tem as duas, e aí um lugar que só procura a do fluxo passa sem ninguém ver. @param {string} data
 */
export function freshModels(data) {
  for (const [name, v] of Object.entries(CARD_FILES)) if (v.card === 'any') renameSync(path.join(data, 'models', v.folder, name), path.join(data, 'models', v.folder, v.file))
}

/** O FLUX.2 Klein de mentira, que desenha os filmes: os dois fluxos de que o app tira os arquivos, e os arquivos vazios. @param {string} home */
export function fakeKlein(home) {
  const { engine, data } = enginePaths(home, 'frames')
  const lib = templatesDir(engine)
  const model = (/** @type {string} */ directory, /** @type {string} */ name) => ({ type: 'x', properties: { models: [{ name, directory, url: `https://huggingface.co/x/y/resolve/main/${name}` }] } })
  const parts = { [EDIT_TEMPLATE]: [model('diffusion_models', KLEIN_MODEL), model('vae', KLEIN_VAE)], [EDIT_ENCODER_TEMPLATE]: [model('text_encoders', EDIT_ENCODERS[0])] }
  const index = JSON.parse(readFileSync(path.join(lib, 'index.json'), 'utf8'))
  for (const [name, nodes] of Object.entries(parts)) {
    writeFileSync(path.join(lib, `${name}.json`), JSON.stringify({ nodes }))
    index[0].templates.push({ name, title: name, description: 'x', tags: [], size: 1e9 })
    for (const n of nodes) {
      const { directory, name: file } = n.properties.models[0]
      mkdirSync(path.join(data, 'models', directory), { recursive: true })
      writeFileSync(path.join(data, 'models', directory, file), Buffer.concat([Buffer.from([2, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('{}')]))
    }
  }
  writeFileSync(path.join(lib, 'index.json'), JSON.stringify(index))
}
