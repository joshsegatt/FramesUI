// @ts-check
// Carrossel, o que fica no disco (carousel.mjs, src/renderer/Carousel.tsx): o kit da marca, o documento de cada carrossel e exportar os
// slides prontos. Planejar e gerar é do slidehost.mjs. O processo principal (main.mjs) entrega aqui a janela, o Histórico e a pasta de resultados.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { dialog, shell } from 'electron'
import { tr } from '../i18n.mjs'
import { anyObject, bool, bytes, int, list, obj, oneOf, str } from './actions.mjs'
import { MAX_LOGO, MAX_SLIDES, readBrand } from './carousel.mjs'
import { withOrigin } from './origin.mjs'
import { writeWhole } from './history.mjs'
import { zipStore } from './zip.mjs'

/**
 * Registra as ações do kit, dos documentos e de exportar.
 * @param {{
 *   data: string, getWin: () => import('electron').BrowserWindow | undefined, libraryRoot: () => string,
 *   readHistory: () => import('./history.mjs').Entry[], outputFile: (name: unknown) => string, unload: (file: string) => Uint8Array | null,
 *   action: (channel: string, def: any, fn: (input: any) => any) => void,
 * }} deps
 */
export function carouselHost({ data, getWin, libraryRoot, readHistory, outputFile, unload, action }) {
  const carouselsDir = path.join(data, 'carousels')
  const carouselFile = (/** @type {unknown} */ id) => {
    const name = String(id).replace(/[^\w-]/g, '').slice(0, 40)
    if (!name) throw new Error(tr('Invalid request.'))
    return path.join(carouselsDir, `${name}.json`)
  }

  // O kit da marca (cores, tipografia e logo), o mesmo para todo carrossel, em data/carousel-brand.json. O logo vai junto como
  // data URL (PNG, JPEG ou WebP, até 1 MB): a tela desenha sem pedir arquivo nenhum.
  const brandFile = path.join(data, 'carousel-brand.json')
  action('frames:carousel-brand', { name: 'carousel.brand', description: 'The saved brand kit for carousels.', risk: 'read', ui: true, input: obj() }, () => {
    if (!existsSync(brandFile)) return null
    try {
      return readBrand(JSON.parse(readFileSync(brandFile, 'utf8')))
    } catch {
      return null
    }
  })
  action(
    'frames:carousel-brand-save',
    { name: 'carousel.save-brand', description: 'Save the brand kit for carousels.', risk: 'create', ui: true, args: ['...'], input: obj({ kit: anyObject }, ['kit']) },
    ({ kit }) => {
      if (typeof kit?.logo === 'string' && kit.logo.length > MAX_LOGO) throw new Error(tr('The logo is too large: use an image under 1 MB.'))
      const clean = readBrand(kit)
      writeWhole(brandFile, JSON.stringify(clean))
      return clean
    },
  )

  // O documento de cada carrossel: o que a tela precisa para abrir de novo (slides, texto, ordem, formato, legenda).
  action('frames:carousels', { name: 'carousel.list', description: 'The saved carousels, newest first.', risk: 'read', ui: true, input: obj() }, () => {
    if (!existsSync(carouselsDir)) return []
    return readdirSync(carouselsDir)
      .filter(f => f.endsWith('.json'))
      .flatMap(f => {
        try {
          return [JSON.parse(readFileSync(path.join(carouselsDir, f), 'utf8'))]
        } catch {
          return []
        }
      })
      .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  })
  action('frames:carousel-save', { name: 'carousel.save', description: 'Save a carousel document.', risk: 'create', ui: true, args: ['...'], input: obj({ doc: anyObject }, ['doc']) }, ({ doc }) => {
    const json = JSON.stringify({ ...doc, at: Date.now() })
    if (!doc?.id || json.length > 2_000_000) throw new Error(tr('Invalid request.'))
    mkdirSync(carouselsDir, { recursive: true })
    writeWhole(carouselFile(doc.id), json)
  })
  action('frames:carousel-delete', { name: 'carousel.delete', description: 'Delete a carousel document (its images stay in the history).', risk: 'destructive', ui: true, args: ['...'], input: obj({ id: str(40) }, ['id']) }, ({ id }) => {
    rmSync(carouselFile(id), { force: true })
  })
  // Exportar: a tela desenha cada slide com o texto e manda os bytes; aqui viram 01.jpg… numa pasta que a pessoa escolhe, com a
  // legenda num arquivo de texto ao lado.
  action(
    'frames:carousel-export',
    {
      name: 'carousel.export',
      description: 'Save the finished slides (with their text) and the caption to a folder the person picks.',
      risk: 'create',
      ui: true,
      args: ['...'],
      input: obj({ title: str(80), slides: list(bytes, MAX_SLIDES), caption: str(3000), ext: oneOf(['jpg', 'png']), zip: bool, videos: list(obj({ at: int(0, MAX_SLIDES - 1), file: str(300) }, ['at', 'file']), MAX_SLIDES) }, ['title', 'slides']),
    },
    async ({ title, slides, caption = '', ext = 'jpg', zip = false, videos = [] }) => {
      // A prova (verify:carousel) diz a pasta por FRAMES_TEST_EXPORT_DIR, sem a janela de escolher.
      const forced = process.env.FRAMES_TEST_EXPORT_DIR
      // A janela abre na pasta de resultados da pessoa, em Carrosséis (cada carrossel numa pasta com o título dele).
      const shelf = path.join(libraryRoot(), tr('Carousels'))
      if (!forced) mkdirSync(shelf, { recursive: true })
      const pick = forced ? { canceled: false, filePaths: [forced] } : await dialog.showOpenDialog(/** @type {import('electron').BrowserWindow} */ (getWin()), { title: tr('Choose where to save the carousel'), defaultPath: shelf, properties: ['openDirectory', 'createDirectory'] })
      if (pick.canceled || !pick.filePaths[0]) return null
      // Nome de pasta que o Windows aceita: sem caracteres proibidos, sem só pontos e sem os nomes reservados (CON, NUL…).
      const clean = String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim().slice(0, 60)
      const name = !clean || /^\.+$/.test(clean) ? tr('Carousel') : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `_${clean}` : clean
      const kind = ext === 'png' ? 'png' : 'jpg'
      // Cada JPEG sai com a marca de origem de IA (IPTC no XMP), que o Instagram lê para o rótulo: nunca sai sem ela.
      // Slide em vídeo: o MP4 do Histórico (já com o texto) no lugar da imagem parada, com o mesmo número.
      const known = new Map(readHistory().map(e => [e.file, e]))
      /** @type {Map<number, string>} */
      const clips = new Map()
      for (const v of videos) {
        const e = known.get(path.basename(String(v?.file)))
        if (!e || e.kind !== 'video' || !existsSync(outputFile(e.file))) throw new Error(tr('That video is no longer in the history.'))
        clips.set(Number(v.at), e.file)
      }
      const files = slides.map((/** @type {Uint8Array} */ b, /** @type {number} */ i) => {
        const n = String(i + 1).padStart(2, '0')
        const clip = clips.get(i)
        if (clip) return { name: `${n}${path.extname(clip).toLowerCase()}`, data: unload(outputFile(clip)) ?? new Uint8Array(readFileSync(outputFile(clip))) }
        return { name: `${n}.${kind}`, data: kind === 'jpg' ? withOrigin(new Uint8Array(b), 'composite') : new Uint8Array(b) }
      })
      if (caption) files.push({ name: `${tr('caption')}.txt`, data: new TextEncoder().encode(caption) })
      // Num arquivo só: o .zip com os slides e a legenda, para mandar ou subir de uma vez.
      if (zip) {
        let file = path.join(pick.filePaths[0], `${name}.zip`)
        for (let n = 2; existsSync(file); n++) file = path.join(pick.filePaths[0], `${name} (${n}).zip`)
        writeFileSync(file, zipStore(files))
        if (!forced) shell.showItemInFolder(file)
        return file
      }
      let dir = path.join(pick.filePaths[0], name)
      for (let n = 2; existsSync(dir); n++) dir = path.join(pick.filePaths[0], `${name} (${n})`)
      mkdirSync(dir, { recursive: true })
      for (const f of files) writeFileSync(path.join(dir, f.name), f.data)
      if (!forced) void shell.openPath(dir)
      return dir
    },
  )
}
