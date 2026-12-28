// Modo virtual, passo 1: grava o que a interface lê do app de verdade (Histórico, modelos, fluxos, ajustes) para ela abrir no navegador
// sem Electron nem motor (scripts/virtual.config.mjs). Roda numa pasta de dados à parte (<FRAMES_HOME>-virtual, apagada no fim) com
// uma parte do Histórico; nada é gerado e nada da pasta de verdade muda. Os arquivos ficam em .verify/virtual, só neste PC.
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { engineKind, enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const real = framesHome()
const home = `${real}-virtual`
// O motor de reserva não se atualiza sozinho: a gravação nunca espera um download.
const kind = existsSync(enginePaths(real, 'comfy').engine) ? 'comfy' : engineKind(process.env, real)
const R = enginePaths(real, kind)
const H = enginePaths(home, kind)
const models = path.join(H.data, 'models')
const out = path.resolve('.verify', 'virtual')
const clean = () => {
  // Os atalhos primeiro: o motor e os modelos de verdade ficam.
  for (const l of [H.engine, models]) if (existsSync(l)) unlinkSync(l)
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
clean()
for (const d of ['output', 'input']) mkdirSync(path.join(H.data, d), { recursive: true })
symlinkSync(R.engine, H.engine, 'junction')
symlinkSync(path.join(R.data, 'models'), models, 'junction')
rmSync(out, { recursive: true, force: true })
for (const d of ['output', 'input', 'template']) mkdirSync(path.join(out, d), { recursive: true })

// Uma amostra com tudo o que aparece: as mais novas e algumas de cada tipo.
const all = JSON.parse(readFileSync(path.join(R.data, 'frames-history.json'), 'utf8')).filter((/** @type {any} */ e) => existsSync(path.join(R.data, 'output', e.file)))
const keep = new Set(all.slice(0, 60))
for (const test of [(/** @type {any} */ e) => e.kind !== 'video' && !e.tool && !e.director && !e.carousel, (/** @type {any} */ e) => e.kind === 'video', (/** @type {any} */ e) => e.tool, (/** @type {any} */ e) => e.carousel, (/** @type {any} */ e) => e.fav])
  for (const e of all.filter(test).slice(0, 40)) keep.add(e)
const entries = all.filter((/** @type {any} */ e) => keep.has(e))
for (const e of entries)
  for (const [dir, name] of [['output', e.file], ['input', e.startImage]])
    if (name && existsSync(path.join(R.data, dir, name))) for (const to of [path.join(H.data, dir), path.join(out, dir)]) copyFileSync(path.join(R.data, dir, name), path.join(to, name))
writeFileSync(path.join(H.data, 'frames-history.json'), JSON.stringify(entries))
for (const d of ['films', 'carousels']) if (existsSync(path.join(R.data, d))) cpSync(path.join(R.data, d), path.join(H.data, d), { recursive: true })
for (const f of ['frames-settings.json', 'elements.json']) if (existsSync(path.join(R.data, f))) copyFileSync(path.join(R.data, f), path.join(H.data, f))

Object.assign(process.env, { FRAMES_HOME: home, FRAMES_ENGINE: kind, FRAMES_TEST_LIBRARY: path.join(home, 'resultados') })
/** O que só lê. O resto recusa no modo virtual. */
const READS = ['boot', 'modelLists', 'loras', 'history', 'status', 'catalog', 'templates', 'videoStatus', 'imageModels', 'translator', 'textModels', 'extensions', 'tools', 'carousels', 'carouselBrand', 'films', 'elements', 'directorOrders', 'agents', 'accountState', 'cloudState', 'soundStatus', 'agentInfo', 'agentWeb', 'library', 'batchState', 'modelFiles', 'preflight', 'updateState']
const app = await launch()
try {
  const { js, waitFor } = app
  await waitFor('motor', '!!document.querySelector(".foot .ready")', 300)
  await sleep(2000)
  const read = (/** @type {string} */ code) => js(`Promise.resolve(${code}).then(value => ({ value }), err => ({ error: String(err?.message ?? err) }))`)
  /** @type {Record<string, any>} */
  const state = { lang: await js('window.api.lang'), calls: {} }
  for (const name of READS) {
    state.calls[name] = await read(`window.api.${name}()`)
    if (state.calls[name].error) console.log(`${name}: ${state.calls[name].error}`)
  }
  for (const studio of ['cinema', 'anime', 'drama', 'ad', 'clip']) state.calls[`directorNeeds:${JSON.stringify({ studio })}`] = await read(`window.api.directorNeeds({ studio: '${studio}' })`)
  state.calls.directorSound = await read('window.api.directorSound()')
  for (const t of (state.calls.templates.value ?? []).slice(0, 400)) state.calls[`appSpec:${JSON.stringify(t.name)}`] = await read(`window.api.appSpec(${JSON.stringify(t.name)})`)
  writeFileSync(path.join(out, 'state.json'), JSON.stringify(state))
  // As miniaturas dos fluxos prontos moram no pacote do motor.
  const wanted = new Set([...JSON.stringify(state).matchAll(/frames:\/\/template\/([^"\\]+)/g)].map(m => decodeURIComponent(m[1])))
  const site = path.join(R.engine, '.venv', 'Lib', 'site-packages')
  let found = 0
  for (const pkg of readdirSync(site)) {
    const dir = path.join(site, pkg, 'templates')
    if (/templates_media_/.test(pkg) && existsSync(dir)) for (const f of readdirSync(dir)) if (wanted.has(f)) copyFileSync(path.join(dir, f), path.join(out, 'template', f)), found++
  }
  console.log(`gravado: ${entries.length} resultados, ${state.calls.templates.value?.length} fluxos, ${found} de ${wanted.size} miniaturas`)
} finally {
  app.close()
  await sleep(4000)
  clean()
}
