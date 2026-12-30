// @ts-check
// A foto de uma pessoa como personagem (person.mjs), o lado do app: guardar a foto na pasta de entrada do motor, só com a autorização de quem
// aparece nela, e ler como a pessoa é. A foto fica neste PC.
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tr } from '../i18n.mjs'
import { anyObject, bool, bytes, obj } from './actions.mjs'
import { EYES } from './agent.mjs'
import { imageSize } from './batch.mjs'
import { PERSON_PREFIX, personPhoto } from './director.mjs'
import { HEAD_PROMPT, headIn, headSystem, LOOK_AGAIN, personPrompt, personSystem, readHead, readPerson, readWorn, withHead, withWorn, WORN_PROMPT, wornSystem } from './person.mjs'

/** Começo do nome enquanto a foto é lida; aprovada, ela ganha o nome dela. */
const READING = `${PERSON_PREFIX}_lendo`

/**
 * Registra a ação e devolve a leitura da foto para a folha do personagem.
 * @param {{
 *   inputDir: string,
 *   boot: () => Promise<unknown>,
 *   agentBrain: (list: typeof EYES) => Promise<{ name: string, type: string, label: string, sees?: boolean } | null>,
 *   askBrain: (brain: { name: string, type: string }, system: string, prompt: string, opts: any) => Promise<string>,
 *   track: (key: string) => { signal: AbortSignal, queued: (id: string) => void, done: () => void },
 *   uploadImage: (bytes: Uint8Array, prefix?: string) => Promise<string>,
 *   writeLog: (line: string) => void,
 *   action: import('./actions.mjs').DefineAction,
 * }} deps
 */
export function personHost({ inputDir, boot, agentBrain, askBrain, track, uploadImage, writeLog, action }) {
  // O app fechou no meio de uma leitura: a foto que não virou personagem sai agora.
  if (existsSync(inputDir))
    for (const f of readdirSync(inputDir))
      if (f.startsWith(`${READING}_`))
        try {
          rmSync(path.join(inputDir, f), { force: true })
        } catch {} // presa por outro programa: fica para a próxima abertura

  action(
    'frames:director-person',
    {
      name: 'director.person',
      description: 'Use the photo of a person who agreed to it as a character of a film: keeps the photo on this computer and reads how the person looks.',
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj({ bytes, member: anyObject, consent: bool }, ['bytes', 'member']),
    },
    async ({ bytes: photo, member, consent }) => {
      if (consent !== true) throw new Error(tr('Confirm that the person in the photo agreed to appear in the film.'))
      await boot()
      const eyes = await agentBrain(EYES)
      if (!eyes?.sees) throw new Error(tr('Reading a photo needs a text model that sees images. Download one in Settings, Performance.'))
      const file = await uploadImage(photo, READING)
      const job = track('director:person')
      let kept = false
      try {
        for (let tries = 1; tries <= 3; tries++) {
          const again = tries > 1 ? LOOK_AGAIN : ''
          const read = readPerson(await askBrain(eyes, personSystem, personPrompt({ look: String(member?.look ?? '').slice(0, 400) }) + again, { images: [{ file, folder: 'input', mp: 1 }], max: 400, job }))
          if (read?.people !== undefined) throw new Error(read.people ? tr('Use a photo with only one person.') : tr('No person was found in this photo.'))
          if (!read) continue
          const size = imageSize(readFileSync(path.join(inputDir, path.basename(file))))
          const head = size && readHead(await askBrain(eyes, headSystem, HEAD_PROMPT + again, { images: [{ file, folder: 'input', mp: 1 }], max: 80, job }), size)
          if (!head) continue
          // Sem resposta que sirva, a ficha fica como veio.
          const traits = withWorn(read.traits, readWorn(await askBrain(eyes, wornSystem, WORN_PROMPT, { images: [{ file, folder: 'input', mp: 1 }], max: 80, job })))
          const photo = withHead(path.basename(file).replace(READING, PERSON_PREFIX), head)
          renameSync(path.join(inputDir, path.basename(file)), path.join(inputDir, photo))
          writeLog(`Director: a photo became a character in ${tries} tries (${eyes.label}).`)
          kept = true
          return { photo, look: read.look, traits }
        }
        throw new Error(tr('The photo could not be read. Try another one, with the face clearly visible.'))
      } catch (err) {
        if (job.signal.aborted) throw new Error(tr('Canceled.'))
        throw err
      } finally {
        job.done()
        // A foto que não virou personagem não fica guardada.
        if (!kept) rmSync(path.join(inputDir, path.basename(file)), { force: true })
      }
    },
  )

  /** A foto de um personagem como referência: inteira na folha, só a cabeça (head) num quadro do filme. @param {string} name @param {boolean} [head] */
  return function photoRef(name, head = false) {
    const at = path.join(inputDir, path.basename(name))
    const size = personPhoto(name) && existsSync(at) ? imageSize(readFileSync(at)) : null
    if (!size) throw new Error(tr('The photo of this character is no longer on this computer. Choose it again.'))
    const crop = head ? headIn(name, size) : null
    return { image: name, ...size, kind: /** @type {const} */ ('character'), ...(crop ? { crop } : {}) }
  }
}
