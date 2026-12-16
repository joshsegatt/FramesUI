// Prova completa numa placa AMD (feita para a RX 9070 da sessão Frames), de uma vez, com um relatório no fim para mandar de volta:
// 1. testes, typecheck e todas as provas no app real (verify, idiomas, Agente, Carrossel, primeira abertura, motor que dorme, MCP)
//    e o eval do Agente;
// 2. a folga da AMD (--vram-headroom) em placas simuladas de 8 e 12 GB (FRAMES_VRAM_GB faz o motor reservar o resto): a folga
//    padrão (amdHeadroom) contra folgas fixas de 2 e 1 GB, medindo uma imagem e uma edição em cada;
// 3. um vídeo com o leitor de texto int8 do Wan (comparado com o fp8 nesta placa em 2026-12-16; a versão por placa troca sozinha).
// O relatório fica em .verify/amd-report.md (e .json), com os vídeos e as imagens da comparação em .verify/amd/.
// Uso: npm run verify:amd  (só o passo 2 ou 3: npm run verify:amd -- headroom | umt5; sem o passo 3 e o download: -- sem-umt5)
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { amdHeadroom } from '../src/engine/run.mjs'
import { launch } from './cdp.mjs'

const skipUmt5 = process.argv.includes('sem-umt5')
const only = process.argv.slice(2).find(a => a !== 'sem-umt5') ?? ''
const out = path.resolve('.verify', 'amd')
mkdirSync(out, { recursive: true })
const paths = enginePaths(framesHome())
const output = path.join(paths.data, 'output')
/** @type {{ part: string, name: string, ok: boolean, seconds: number, note: string }[]} */
const report = []
const started = Date.now()

/** Roda um comando npm e guarda o resultado com as últimas linhas. @param {string} name @param {string[]} args */
function npm(name, args, minutes = 40) {
  return new Promise(resolve => {
    const t0 = Date.now()
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { shell: process.platform === 'win32', env: process.env })
    let text = ''
    child.stdout.on('data', d => (text += d))
    child.stderr.on('data', d => (text += d))
    const timer = setTimeout(() => child.kill(), minutes * 60_000)
    child.on('close', code => {
      clearTimeout(timer)
      const lines = text.trim().split(/\r?\n/)
      const note = lines.filter(l => /ok|FALHOU|fail|pass|%|s per request|x \[/.test(l)).slice(-12).join('\n') || lines.slice(-8).join('\n')
      report.push({ part: 'provas', name, ok: code === 0, seconds: Math.round((Date.now() - t0) / 1000), note })
      console.log(`${code === 0 ? 'ok   ' : 'FALHA'} ${name} (${Math.round((Date.now() - t0) / 1000)}s)`)
      resolve(code === 0)
    })
  })
}

/** Liga o app com variáveis de teste, espera o motor e devolve a sessão. @param {Record<string, string>} env */
async function withApp(env, fn) {
  const saved = { ...process.env }
  Object.assign(process.env, env)
  const app = await launch()
  try {
    await app.waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 900)
    return await fn(app)
  } finally {
    await app.close()
    process.env = saved
    await new Promise(r => setTimeout(r, 4000))
  }
}

/** Uma imagem e uma edição pela API da janela, com o tempo de cada (ou o erro). @param {any} js */
async function imageAndEdit(js) {
  const r = await js(`(async () => {
    const t = Date.now()
    const out = {}
    try {
      const [img] = await window.api.generate(crypto.randomUUID(), { model: '', template: 'image_z_image_turbo_int8', prompt: 'a red fox in fresh snow, telephoto, soft morning light, wildlife photo', negative: '', format: '1:1', steps: 8, cfg: 1, seed: 42, batch: 1, quality: 'full', sampler: 'euler', lora: null })
      out.image = { s: Math.round((Date.now() - t) / 1000), file: img.file }
      const t2 = Date.now()
      const e = await window.api.edit(crypto.randomUUID(), { file: img.file, text: 'make the fox wear a red scarf', paint: null })
      out.edit = { s: Math.round((Date.now() - t2) / 1000), file: e.file }
    } catch (e) { out.error = String(e.message ?? e).slice(0, 300) }
    return out
  })()`, 1800)
  return r
}

if (!only) {
  await npm('npm test', ['test'], 10)
  await npm('typecheck', ['run', 'typecheck'], 10)
  for (const s of ['verify', 'verify:lang', 'verify:agent', 'verify:carousel', 'verify:first', 'verify:sleep', 'verify:mcp', 'eval:agent']) await npm(s, ['run', s], 60)
}

if (!only || only === 'headroom') {
  // A folga de hoje (metade da placa: 4 GB numa de 8) contra folgas fixas menores, em placas simuladas.
  for (const vram of ['8', '12']) {
    for (const headroom of ['', '2', '1']) {
      const name = `placa ${vram} GB, folga ${headroom || `padrão (${amdHeadroom(Number(vram))} GB)`}`
      const t0 = Date.now()
      try {
        const r = await withApp({ FRAMES_VRAM_GB: vram, ...(headroom ? { FRAMES_HEADROOM_GB: headroom } : {}) }, async ({ js }) => {
          const res = await imageAndEdit(js)
          for (const k of ['image', 'edit']) if (res[k]?.file && existsSync(path.join(output, res[k].file))) copyFileSync(path.join(output, res[k].file), path.join(out, `folga-${vram}-${headroom || 'hoje'}-${k}.png`))
          return res
        })
        const ok = !r.error
        report.push({ part: 'folga', name, ok, seconds: Math.round((Date.now() - t0) / 1000), note: r.error ? `erro: ${r.error}` : `imagem ${r.image.s}s, edição ${r.edit.s}s` })
        console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}: ${r.error ?? `imagem ${r.image.s}s, edição ${r.edit.s}s`}`)
      } catch (err) {
        report.push({ part: 'folga', name, ok: false, seconds: Math.round((Date.now() - t0) / 1000), note: String(err.message ?? err).slice(0, 300) })
        console.log(`FALHA ${name}: ${err.message}`)
      }
    }
  }
}

if ((!only || only === 'umt5') && !skipUmt5) {
  // O leitor de texto do Wan em int8 (CARD_FILES, comparado com o fp8 nesta placa em 2026-12-16): o vídeo sai com ele, se está no disco.
  const t0 = Date.now()
  try {
    const r = await withApp({}, async ({ js }) => {
      if (!(await js('window.api.videoStatus().then(s => !!s?.ready)'))) return { skip: true }
      return js(`(async () => {
        const t = Date.now()
        try {
          const v = await window.api.generateVideo(crypto.randomUUID(), { prompt: 'waves crashing on dark rocks at sunset, slow camera push in', negative: '', format: '16:9', quality: 'draft', seconds: 3, steps: 0, seed: 7, image: null })
          const graph = JSON.stringify(v.graph ?? '')
          return { s: Math.round((Date.now() - t) / 1000), file: v.file, int8: /umt5_xxl_int8_convrot/.test(graph) }
        } catch (e) { return { error: String(e.message ?? e).slice(0, 300) } }
      })()`, 1800)
    })
    if (r.skip) report.push({ part: 'vídeo', name: 'vídeo com o leitor int8', ok: true, seconds: 0, note: 'modelo de vídeo fora do PC' })
    else {
      if (r.file) copyFileSync(path.join(output, r.file), path.join(out, `wan-int8${path.extname(r.file)}`))
      report.push({ part: 'vídeo', name: 'vídeo com o leitor int8', ok: !r.error, seconds: Math.round((Date.now() - t0) / 1000), note: r.error ? `erro: ${r.error}` : `${r.s}s; leitor int8 no pedido: ${r.int8 ? 'sim' : 'não (o arquivo não está no disco)'}` })
    }
  } catch (err) {
    report.push({ part: 'vídeo', name: 'vídeo com o leitor int8', ok: false, seconds: Math.round((Date.now() - t0) / 1000), note: String(err.message ?? err).slice(0, 300) })
  }
}

const log = existsSync(path.join(paths.data, 'logs', 'frames.log')) ? readFileSync(path.join(paths.data, 'logs', 'frames.log'), 'utf8').split(/\r?\n/).slice(-40).join('\n') : ''
const md = [
  `# Prova na AMD (${new Date().toISOString().slice(0, 16).replace('T', ' ')}, ${Math.round((Date.now() - started) / 60000)} min)`,
  '',
  '| Parte | O que | Resultado | Tempo | Nota |',
  '|---|---|---|---|---|',
  ...report.map(r => `| ${r.part} | ${r.name} | ${r.ok ? 'ok' : 'FALHA'} | ${r.seconds}s | ${r.note.replace(/\n/g, '<br>').replace(/\|/g, '/')} |`),
  '',
  '## Fim do log do FramesUI',
  '```',
  log,
  '```',
].join('\n')
writeFileSync(path.resolve('.verify', 'amd-report.md'), md)
writeFileSync(path.resolve('.verify', 'amd-report.json'), JSON.stringify(report, null, 2))
console.log(`\nrelatório: .verify/amd-report.md (${report.filter(r => !r.ok).length} falhas de ${report.length})`)
process.exitCode = report.some(r => !r.ok) ? 1 : 0
