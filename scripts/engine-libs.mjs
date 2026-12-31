// As bibliotecas do motor, com a versão exata e o sha256 de cada uma e das que vêm junto, em src/engine/engine-libs.txt: o app só instala o
// que está ali. Rodar quando a tag do motor muda em ENGINES, e ler o que mudou antes de aceitar. O PyTorch fica de fora, porque muda com a
// placa: a versão dele mora em torchArgs. Só entram versões publicadas há pelo menos DAYS dias, como nas extensões (extension-libs.mjs).
// Uso: node scripts/engine-libs.mjs (precisa do uv)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ENGINES } from '../src/engine/install.mjs'

const DAYS = 14
const { repo, commit, tag, name } = ENGINES.frames
const res = await fetch(`${repo.replace('https://github.com', 'https://raw.githubusercontent.com').replace(/\.git$/, '')}/${commit}/requirements.txt`)
if (!res.ok) throw new Error(`O GitHub respondeu ${res.status}`)
const tmp = mkdtempSync(path.join(os.tmpdir(), 'frames-engine-libs-'))
try {
  const [from, to] = ['in', 'txt'].map(e => path.join(tmp, `motor.${e}`))
  // O que o PyTorch pede também entra aqui, para não vir sem conferência com ele; o da AMD no Windows não aceita setuptools mais novo.
  writeFileSync(from, `${await res.text()}\ntorchaudio\nsetuptools<82\n`)
  execFileSync('uv', ['pip', 'compile', from, '-o', to, '-q', '--universal', '--python-version', '3.13', '--only-binary', ':all:', '--exclude-newer', new Date(Date.now() - DAYS * 86_400_000).toISOString(), '--generate-hashes', '--no-annotate', '--no-header'], { stdio: 'inherit' })
  const libs = readFileSync(to, 'utf8').trim().split(/\r?\n(?=\S)/)
    .filter(l => !/^(torch|torchvision|torchaudio|triton|nvidia-[\w-]+|cuda-[\w-]+)==/.test(l) && !/sys_platform == 'emscripten'/.test(l))
    .map(l => l.replace(/\r/g, '').replace(" ; sys_platform != 'emscripten'", ''))
  writeFileSync('src/engine/engine-libs.txt', `# ${name} ${tag}\n${libs.join('\n')}\n`)
  console.log(libs.map(l => l.split(' ')[0]).join(' '))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
