// Prova da FramesUI CLI no app real: liga a chave em Ajustes, instala o framesui.cmd (numa pasta à parte, FRAMES_TEST_CLI_DIR) e
// roda o comando como uma pessoa no terminal: status, models, image com o andamento e cópia para uma pasta, upscale e cutout de uma
// foto do disco, history em JSON, arquivo que não existe (saída 1), uso errado (saída 2) e, desligado, a mensagem de ligar (saída 3).
// No fim tira o comando e volta o ajuste a como estava. Uso: npm run verify:cli
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { enginePaths, framesHome } from '../src/engine/install.mjs'
import { launch, sleep } from './cdp.mjs'

const data = enginePaths(framesHome()).data
const settingsFile = path.join(data, 'frames-settings.json')
const historyFile = path.join(data, 'frames-history.json')
const settingsBefore = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : null
const scratch = mkdtempSync(path.join(os.tmpdir(), 'frames-cli-prova-'))
process.env.FRAMES_TEST_CLI_DIR = path.join(scratch, 'bin')
const shim = path.join(process.env.FRAMES_TEST_CLI_DIR, 'framesui.cmd')
const out = path.join(scratch, 'resultados')

/** @param {boolean} ok @param {string} text */
const fail = (ok, text) => {
  if (!ok) throw new Error(text)
}
/** Roda o framesui.cmd como no terminal. @param {string[]} args @param {number} [seconds] @param {string} [input] a entrada padrão */
function cli(args, seconds = 300, input = '') {
  const started = Date.now()
  const run = spawnSync('cmd.exe', ['/d', '/c', shim, ...args], { input, encoding: 'utf8', timeout: seconds * 1000, env: { ...process.env, FRAMES_TEST_PROGRESS: '1' } })
  const took = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`framesui ${args.join(' ')} -> saída ${run.status} em ${took}s`)
  return { code: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '' }
}

let app
try {
  app = await launch()
  const { js, shot, waitFor } = app
  await waitFor('motor ligado', '!!document.querySelector(".foot .ready")', 600)
  await js(`(() => { const b = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.trim() === 'Ajustes'); if (!b) throw new Error('Item da lateral sumiu: Ajustes'); b.click() })()`)
  await sleep(700)
  await js(`document.querySelector('.settings [data-tab=mcp]')?.click()`)
  await waitFor('seção dos agentes', `!!document.querySelector('.settings .agents input[type=checkbox]')`, 10)
  const toggle = `document.querySelector('.settings .agents input[type=checkbox]')`
  fail(/Permitir agentes de fora e a linha de comando/.test(await js(`document.querySelector('.settings .agents .switch').innerText`)), 'A chave deveria valer para agentes e linha de comando.')
  if (!(await js(`${toggle}.checked`))) {
    await js(`${toggle}.click()`)
    await waitFor('chave ligada', `${toggle}.checked && !${toggle}.disabled`, 10)
  }

  // Instalar o comando.
  await waitFor('seção Linha de comando', `/Linha de comando/.test(document.querySelector('.settings .agents')?.innerText ?? '')`, 10)
  const button = `document.querySelector('.settings .agent-cli button')`
  fail(/Instalar o comando framesui/.test(await js(`${button}?.innerText ?? ''`)), 'Faltou o botão de instalar o comando.')
  await js(`${button}.click()`)
  await waitFor('comando instalado', `/Remover o comando/.test(${button}?.innerText ?? '') && !!document.querySelector('.agent-cli [role=status]')`, 10)
  fail(existsSync(shim), 'O framesui.cmd deveria estar na pasta.')
  await js(`document.querySelector('.agent-cli').scrollIntoView({ block: 'center' })`)
  await sleep(300)
  await shot('85-cli-instalado')

  // Ajuda, estado e modelos.
  const help = cli(['--help'], 30)
  fail(help.code === 0 && /Usage: framesui <command>/.test(help.stdout), 'A ajuda deveria sair com 0.')
  const status = cli(['status', '--json'], 60)
  fail(status.code === 0 && ['on', 'waking', 'asleep'].includes(JSON.parse(status.stdout).engine), `status --json falhou: ${status.stderr}`)
  const models = cli(['models', '--json'], 120)
  const ready = JSON.parse(models.stdout).filter((/** @type {any} */ m) => !m.missing)
  fail(models.code === 0 && ready.length > 0, 'Nenhum modelo de imagem instalado para a prova.')

  // Gerar: o andamento chega, o resultado entra no histórico e é copiado para --out.
  const before = JSON.parse(readFileSync(historyFile, 'utf8')).length
  const made = cli(['image', 'a red paper boat on a calm lake at dawn', '--draft', '--seed', '7', '--format', '1:1', '--out', out, '--json'])
  fail(made.code === 0, `image falhou: ${made.stderr}`)
  const entries = JSON.parse(made.stdout)
  console.log('gerado:', entries.map((/** @type {any} */ e) => `${e.model} ${e.width}×${e.height} ${e.seconds}s | ${e.file}`).join(', '))
  const progress = made.stderr.split('\n').filter(l => l.startsWith('progress: '))
  console.log('andamento:', progress.slice(0, 3).join(' | '), `… (${progress.length} linhas)`)
  fail(progress.some(l => /Step \d+ of \d+/.test(l)), 'O andamento dos passos deveria chegar à CLI.')
  fail(entries.length === 1 && existsSync(entries[0].copy) && statSync(entries[0].copy).size > 10_000, 'O resultado deveria estar copiado em --out.')
  fail(JSON.parse(readFileSync(historyFile, 'utf8')).length === before + 1, 'A geração da CLI deveria entrar no histórico.')

  // Foto do disco: ampliar (rápido) e tirar o fundo.
  const photo = path.resolve('scripts/fixtures/retrato.jpg')
  const big = cli(['upscale', photo, '--fast', '--json'])
  fail(big.code === 0, `upscale falhou: ${big.stderr}`)
  const upscaled = JSON.parse(big.stdout)[0]
  console.log('ampliado:', `${upscaled.width}×${upscaled.height}`, upscaled.model)
  fail(upscaled.tool === 'upscale' && existsSync(upscaled.path), 'O upscale deveria devolver o arquivo ampliado.')
  const cut = cli(['cutout', entries[0].file, '--json'])
  fail(cut.code === 0 && JSON.parse(cut.stdout)[0].tool === 'cutout', `cutout de um resultado falhou: ${cut.stderr}`)

  // Histórico: acha o que a CLI fez (o recorte, que leva o mesmo pedido, vem antes, por ser mais novo).
  const found = cli(['history', 'red paper boat on a calm lake', '--limit', '3', '--json'], 60)
  fail(found.code === 0 && JSON.parse(found.stdout).entries.some((/** @type {any} */ e) => e.file === entries[0].file), 'history deveria achar o resultado da CLI.')

  // Erros: arquivo que não existe (1) e uso errado (2).
  const missing = cli(['cutout', 'Frames_nao_existe_.png'], 60)
  console.log('sem arquivo:', missing.stderr.trim())
  fail(missing.code === 1 && /not in the history|could not find|no longer/i.test(missing.stderr), 'Resultado que não existe deveria sair com 1 e o motivo.')
  const wrong = cli(['image', 'x', '--count', '9'], 30)
  fail(wrong.code === 2 && /--count must be/.test(wrong.stderr), 'Uso errado deveria sair com 2 e o motivo.')
  const text = cli(['image', 'a fox in the snow', '--draft', '--seed', '3'])
  fail(text.code === 0 && /Frames_\d+_\.png/.test(text.stdout), `Sem --json deveria mostrar o caminho do resultado: ${text.stdout}`)
  // Texto de fora pela entrada padrão: aspas e & chegam inteiros ao pedido, sem o cmd ler outro comando.
  const piped = cli(['image', '-', '--draft', '--seed', '5', '--json'], 300, 'a "paper" lantern & a candle on a wooden table\n')
  fail(piped.code === 0 && JSON.parse(piped.stdout)[0]?.prompt === 'a "paper" lantern & a candle on a wooden table', `O pedido pela entrada padrão deveria chegar inteiro: ${piped.stdout || piped.stderr}`)

  // LoRAs: a lista do modelo, a escolha por parte do nome e o nome que não existe.
  const loras = cli(['loras', '--model', 'krea', '--json'], 60)
  fail(loras.code === 0 && JSON.parse(loras.stdout).loras.some((/** @type {any} */ l) => l.name === 'krea2_darkbrush.safetensors' && l.fits === 'fits'), `A lista de LoRAs do Krea-2: ${loras.stdout || loras.stderr}`)
  const styled = cli(['image', 'a castle', '--model', 'krea', '--lora', 'darkbrush:0.7', '--draft', '--seed', '3', '--json'])
  fail(styled.code === 0, `Gerar com LoRA pela CLI: ${styled.stderr}`)
  const newest = JSON.parse(readFileSync(path.join(path.dirname(settingsFile), 'frames-history.json'), 'utf8'))[0]
  fail(newest.graph?.frames_lora1?.inputs.strength_model === 0.7, 'A LoRA pedida pela CLI deveria entrar no pedido ao motor.')
  const noLora = cli(['image', 'a castle', '--model', 'krea', '--lora', 'nao_existe'], 60)
  fail(noLora.code === 2 && /No LoRA matches/.test(noLora.stderr), `LoRA que não existe deveria sair com 2: ${noLora.code} ${noLora.stderr}`)

  // Desligado: a CLI diz como ligar e sai com 3.
  await js(`${toggle}.click()`)
  await waitFor('chave desligada', `!${toggle}.checked && !${toggle}.disabled`, 10)
  const off = cli(['status'], 30)
  console.log('desligado:', off.stderr.trim())
  fail(off.code === 3 && /MCP and CLI are off/.test(off.stderr), 'Desligada, a CLI deveria dizer como ligar e sair com 3.')

  // Tirar o comando.
  await js(`${toggle}.click()`)
  await waitFor('chave ligada de novo', `${toggle}.checked && !${toggle}.disabled`, 10)
  await waitFor('botão de remover', `/Remover o comando/.test(${button}?.innerText ?? '')`, 10)
  await js(`${button}.click()`)
  await waitFor('comando removido', `/Instalar o comando framesui/.test(${button}?.innerText ?? '')`, 10)
  fail(!existsSync(shim), 'Remover deveria apagar o framesui.cmd.')
  console.log('copiados:', readdirSync(out).join(', '))
  console.log('verify:cli: ok')
} catch (err) {
  console.error('verify:cli: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(1500)
  if (existsSync(settingsFile)) {
    const now = JSON.parse(readFileSync(settingsFile, 'utf8'))
    writeFileSync(settingsFile, JSON.stringify({ ...now, mcp: settingsBefore?.mcp === true }))
  }
  rmSync(scratch, { recursive: true, force: true })
}
