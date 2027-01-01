// Prova da pasta de dados no app instalado (datahome.mjs), com o motor de mentira: sem FRAMES_HOME, ele acha a C:\Frames, anota, fecha para
// as outras contas do PC, continua funcionando e, na segunda abertura, não mexe de novo. A pasta anotada que sumiu é perguntada. Com um arquivo de outra conta em
// qualquer pasta dos dados, não fecha. Só no GitHub: cria e apaga uma pasta na raiz do C:.
// Uso (ci.yml): FRAMES_APP=<executável> node scripts/verify-folder.mjs
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { launch, PROFILE, sleep } from './cdp.mjs'
import { fakeHome } from './fake-home.mjs'

const HOME = 'C:\\Frames'
if (!process.env.GITHUB_ACTIONS || !process.env.FRAMES_APP) throw new Error('Esta prova só roda no GitHub, com o app instalado.')
if (existsSync(HOME)) throw new Error(`${HOME} já existe.`)
const check = (/** @type {unknown} */ ok, /** @type {string} */ text, more = '') => {
  if (!ok) throw new Error(`${text} ${more}`)
  console.log(`ok: ${text}`)
}
const rules = (/** @type {string} */ file) => execFileSync('icacls', [file], { encoding: 'latin1' })
const main = path.join(HOME, 'engine-frames', 'main.py')
const log = () => readFileSync(path.join(HOME, 'data', 'logs', 'frames.log'), 'utf8')

const fake = fakeHome()
cpSync(fake.home, HOME, { recursive: true })
fake.clean()
delete process.env.FRAMES_HOME
/** @type {any} */
let app
try {
  check(/\(M\)/.test(rules(main)), 'antes, outra conta podia trocar o código do motor', rules(main))
  // Um carrossel de outra conta (aqui, dos Convidados), duas pastas abaixo dos dados.
  const theirs = path.join(HOME, 'data', 'carousels', 'antigos', 'c.json')
  mkdirSync(path.dirname(theirs), { recursive: true })
  writeFileSync(theirs, '{}')
  execFileSync('icacls', [theirs, '/setowner', '*S-1-5-32-546'])
  for (const [time, how] of [['com arquivo de outra conta', 'shared'], ['primeira abertura', 'closed'], ['segunda abertura', 'already']]) {
    if (how === 'closed') rmSync(theirs)
    const before = existsSync(path.join(HOME, 'data', 'logs', 'frames.log')) ? log().length : 0
    app = await launch()
    await app.waitFor(`${time}: o motor`, `!!document.querySelector('.foot .ready')`, 90)
    await app.waitFor(`${time}: o Histórico daquela pasta`, `[...document.images].some(i => i.src.includes('smoke_'))`, 20)
    for (let i = 0; i < 60 && !log().slice(before).match(/data folder/i); i++) await sleep(500)
    check(log().slice(before).includes(how === 'shared' ? 'more than one Windows account' : `Data folder: ${how} to other Windows accounts.`), `${time}: ${how}`, log().slice(-800))
    app.close()
    app = null
    await sleep(4000)
  }
  check(!/\(M\)|\(RX\)/.test(rules(main)) && rules(main).match(/\(F\)/g)?.length === 3, 'depois, só a pessoa, o sistema e os administradores', rules(main))
  const note = path.join(PROFILE.replace(/^--user-data-dir=/, ''), 'data-folder.txt')
  check(readFileSync(note, 'utf8') === HOME, 'a pasta ficou anotada')
  // A anotada sumiu com a letra no lugar (outro disco a pegou): pergunta em vez de abrir outra calado, e não a esquece.
  const gone = 'C:\\Sumiu\\Frames'
  writeFileSync(note, gone)
  app = await launch()
  await app.waitFor('a pergunta da pasta que sumiu', `document.querySelector('.notice')?.innerText.includes(${JSON.stringify(gone)})`, 60)
  check(readFileSync(note, 'utf8') === gone && !existsSync(gone), 'a pasta que sumiu continua anotada')
  console.log('verify:folder: ok')
} catch (err) {
  console.error('verify:folder: FALHOU -', /** @type {Error} */ (err).message)
  process.exitCode = 1
} finally {
  app?.close()
  await sleep(2000)
  rmSync(HOME, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
