import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { activateStaged, ENGINE_TAG, engineVersion, installPlan, rollbackEngine } from '../src/engine/install.mjs'

// Estes casos usam as pastas do ComfyUI (engine, extensions). Sem a chave, o motor viria do disco de quem roda (fase 5);
// os do Frames Engine e a escolha automática estão em engines.test.mjs.
process.env.FRAMES_ENGINE = 'comfy'

/** Pasta de motor falsa: código com a versão pedida e, se quiser, o marcador do Frames. */
function engineAt(dir, version, marker = version) {
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'main.py'), '')
  writeFileSync(path.join(dir, 'comfyui_version.py'), `__version__ = "${version.slice(1)}"\n`)
  if (marker) writeFileSync(path.join(dir, '.frames-installed'), marker)
}

test('lê a versão do código do motor', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-ver-'))
  try {
    engineAt(path.join(home, 'engine'), 'v0.47.2')
    assert.equal(engineVersion(path.join(home, 'engine')), 'v0.47.2')
    assert.equal(engineVersion(path.join(home, 'nada')), null)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('plano: pronto, retomar, do zero e trocar de versão', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-plan-'))
  const engine = path.join(home, 'engine')
  try {
    assert.equal(installPlan(home), 'fresh')
    engineAt(engine, ENGINE_TAG, null) // código certo, instalação não terminou
    assert.equal(installPlan(home), 'resume')
    writeFileSync(path.join(engine, '.frames-installed'), ENGINE_TAG)
    assert.equal(installPlan(home), 'ready')
    // O bug antigo: marcador com a versão nova sobre código antigo contava como instalado.
    engineAt(engine, 'v0.40.0', ENGINE_TAG)
    assert.equal(installPlan(home), 'upgrade')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('troca de versão guarda a anterior e volta para ela se a nova falhar', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-swap-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, 'v0.40.0')
    engineAt(`${engine}.next`, ENGINE_TAG)
    activateStaged(home)
    assert.equal(engineVersion(engine), ENGINE_TAG)
    assert.equal(engineVersion(`${engine}.old`), 'v0.40.0')

    assert.equal(rollbackEngine(home), true)
    assert.equal(engineVersion(engine), 'v0.40.0')
    assert.equal(readFileSync(path.join(engine, '.frames-installed'), 'utf8'), 'v0.40.0')
    assert.equal(rollbackEngine(home), false, 'sem anterior guardada, não há para onde voltar')
    // A próxima abertura não tenta a mesma versão de novo; uma versão diferente da que falhou, sim.
    assert.equal(installPlan(home), 'held')
    writeFileSync(`${engine}.failed-version`, 'v0.41.0')
    assert.equal(installPlan(home), 'upgrade')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('não ativa uma versão preparada incompleta', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'frames-bad-'))
  const engine = path.join(home, 'engine')
  try {
    engineAt(engine, 'v0.40.0')
    mkdirSync(`${engine}.next`) // download interrompido
    assert.throws(() => activateStaged(home), /was not ready/)
    assert.equal(engineVersion(engine), 'v0.40.0', 'a atual continua no lugar')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
