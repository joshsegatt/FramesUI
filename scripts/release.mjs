// npm run release: gera o instalador e cria a versão no GitHub como RASCUNHO.
// Rascunho não aparece para ninguém nem para a atualização automática: fica público só quando for publicado
// (no GitHub ou com `gh release edit vX.Y.Z --draft=false`), depois de testar o instalador.
// Antes, suba a versão: `npm version 0.2.0 --no-git-tag-version`, commit e push.
// `npm run release -- --dry` confere tudo sem gerar nem enviar nada.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const dry = process.argv.includes('--dry')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const tag = `v${version}`

// Shell só para o npm (npm.cmd no Windows): com shell, os argumentos vão sem aspas e "Frames 0.2.0" viraria dois.
const shell = (/** @type {string} */ cmd) => cmd === 'npm' && process.platform === 'win32'
/** @param {string} cmd @param {string[]} args */
const out = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', shell: shell(cmd) }).trim()
/** @param {string} cmd @param {string[]} args */
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit', shell: shell(cmd) })
/** @param {string} text */
const fail = text => {
  console.error(`release: ${text}`)
  process.exit(1)
}

// O instalador sai do código que está no GitHub, na main: nada local sem commit, nada sem push.
if (out('git', ['status', '--porcelain'])) fail('há mudanças sem commit. Faça o commit antes.')
const branch = out('git', ['rev-parse', '--abbrev-ref', 'HEAD'])
if (branch !== 'main') fail(`a versão sai da main (você está em ${branch}).`)
out('git', ['fetch', '-q', 'origin', 'main'])
const commit = out('git', ['rev-parse', 'HEAD'])
if (commit !== out('git', ['rev-parse', 'origin/main'])) fail('a main local e a do GitHub estão diferentes. Faça pull ou push antes.')
try {
  out('gh', ['auth', 'status'])
} catch {
  fail('o gh não está logado. Rode `gh auth login`.')
}
let exists = true
try {
  out('gh', ['release', 'view', tag, '--json', 'tagName'])
} catch {
  exists = false
}
if (exists) fail(`a versão ${tag} já existe no GitHub. Suba a versão com \`npm version <nova> --no-git-tag-version\`.`)

// FramesUI-Setup.exe: o mesmo instalador com nome fixo, para os botões de download do site irem direto ao arquivo da versão
// publicada mais nova (releases/latest/download/FramesUI-Setup.exe). O atualizador do app usa o latest.yml, não ele.
const fixed = path.join('release', 'FramesUI-Setup.exe')
const files = [`FramesUI-Setup-${version}.exe`, `FramesUI-Setup-${version}.exe.blockmap`, 'latest.yml'].map(f => path.join('release', f))
if (dry) {
  console.log(`release (--dry): tudo certo para ${tag} a partir de ${commit.slice(0, 7)}.`)
  console.log(`Geraria o instalador (npm run dist) e criaria o rascunho ${tag} com:\n  ${[...files, fixed].join('\n  ')}`)
  console.log('Depois dispararia linux-release.yml no GitHub, que sobe o AppImage, o .deb e o latest-linux.yml no mesmo rascunho.')
  process.exit(0)
}

run('npm', ['run', 'dist'])
const missing = files.filter(f => !existsSync(f))
if (missing.length) fail(`o instalador não gerou: ${missing.join(', ')}`)
// O app instalado só aceita o instalador que o latest.yml descreve: um de outra geração deixaria todo mundo sem conseguir atualizar.
const feed = readFileSync(files[2], 'utf8')
const sha512 = createHash('sha512').update(readFileSync(files[0])).digest('base64')
if (!feed.split(/\r?\n/).includes(`version: ${version}`) || !feed.split(/\r?\n/).includes(`sha512: ${sha512}`)) fail('o latest.yml não descreve este instalador (versão ou sha512). Gere de novo.')
copyFileSync(files[0], fixed)
run('gh', ['release', 'create', tag, ...files, fixed, '--draft', '--target', commit, '--title', `FramesUI ${version}`, '--generate-notes'])
// O AppImage só sai de uma máquina Linux: o GitHub gera os instaladores do Linux e sobe no mesmo rascunho.
try {
  run('gh', ['workflow', 'run', 'linux-release.yml', '--ref', 'main', '-f', `tag=${tag}`, '-f', `commit=${commit}`])
} catch {
  console.log(`\nO rascunho do Windows foi criado, mas os instaladores do Linux não começaram. Rode à mão:\n  gh workflow run linux-release.yml --ref main -f tag=${tag} -f commit=${commit}`)
}
console.log(`\nRascunho ${tag} criado (ninguém vê ainda). Os instaladores do Linux entram nele em uns 10 minutos (linux-release.yml).`)
console.log('Teste os instaladores e publique no GitHub quando aprovar.')
