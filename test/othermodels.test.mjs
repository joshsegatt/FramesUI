import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { extraModelDirs } from '../src/engine/models.mjs'
import { countModels, foldersIn, rootsIn, withoutRoot, withRoot } from '../src/engine/othermodels.mjs'

test('modelos de outro programa: as pastas de cada um, o arquivo do motor e tirar uma sem mexer nas outras', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), "frames-other-d'água-"))
  try {
    const put = (/** @type {string} */ file) => {
      mkdirSync(path.dirname(path.join(home, file)), { recursive: true })
      writeFileSync(path.join(home, file), 'x')
    }
    const [forge, comfy, empty] = ['forge', 'portable', 'fotos'].map(d => path.join(home, d))
    for (const f of ['forge/models/Stable-diffusion/xl/a.safetensors', 'forge/models/Stable-diffusion/leia.txt', 'forge/models/Lora/b.safetensors', 'forge/models/ESRGAN/c.pth', 'forge/models/RealESRGAN/d.pth', 'forge/embeddings/e.pt', 'portable/ComfyUI/models/unet/f.safetensors', 'portable/ComfyUI/models/diffusion_models/g.safetensors', 'fotos/vae.txt']) put(f)
    assert.deepEqual(foldersIn(forge), { embeddings: ['embeddings'], upscale_models: ['models/ESRGAN', 'models/RealESRGAN'], loras: ['models/Lora'], checkpoints: ['models/Stable-diffusion'] })
    assert.deepEqual(foldersIn(path.join(forge, 'models')).checkpoints, ['Stable-diffusion'], 'a pasta de modelos dele também serve')
    assert.deepEqual(foldersIn(empty), {}, 'arquivo com nome de pasta não conta')
    assert.deepEqual([countModels(forge), countModels(comfy), countModels(path.join(home, 'sumiu'))], [5, 2, null])

    let yaml = withRoot(withRoot('', forge, foldersIn(forge)), comfy, foldersIn(comfy))
    assert.deepEqual(rootsIn(yaml), [forge, comfy])
    assert.deepEqual(extraModelDirs(yaml, 'checkpoints'), [path.join(forge, 'models/Stable-diffusion')], 'apóstrofo no caminho')
    assert.deepEqual(extraModelDirs(yaml, 'upscale_models').length, 2)
    assert.deepEqual(extraModelDirs(yaml, 'diffusion_models').length, 2)
    assert.deepEqual(rootsIn(withRoot(yaml, forge, foldersIn(forge))), [comfy, forge], 'a mesma pasta não entra duas vezes')
    yaml = withRoot(withoutRoot(yaml, forge), forge, foldersIn(forge))
    assert.equal(new Set(yaml.match(/^\S+/gm)).size, 2, 'nome de parte repetido apagaria a outra')
    assert.equal(withoutRoot(withoutRoot(yaml, forge), comfy), '')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
