// Modo virtual, passo 2: a interface de verdade no navegador, com o que scripts/virtual-record.mjs gravou, mudando ao vivo a cada
// arquivo salvo. Só lê: gerar, apagar, baixar e mudar ajuste respondem que não valem aqui. Nada disto vai no app.
// Uso: node scripts/virtual-record.mjs (uma vez) e npx vite --config scripts/virtual.config.mjs
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = path.resolve('.verify', 'virtual')
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav' }

/** A ponte window.api, com as respostas gravadas. */
const bridge = `
const state = await (await fetch('/__frames/state.json')).json()
// Pelo endereço da rede particular (http) o navegador não oferece randomUUID.
crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))
const only = 'Modo virtual: aqui é só para ver o design. Isto funciona no app de verdade.'
window.api = new Proxy({ lang: state.lang }, {
  get(own, name) {
    if (name in own) return own[name]
    if (typeof name !== 'string' || name === 'then') return undefined
    if (/^on[A-Z]/.test(name)) return () => () => {}
    return async (...args) => {
      const got = state.calls[name + ':' + JSON.stringify(args[0])] ?? state.calls[name]
      if (!got) { console.info('[virtual]', name); throw new Error(only) }
      if (got.error) throw new Error(got.error)
      return structuredClone(got.value)
    }
  },
})
`

export default defineConfig({
  root: 'src/renderer',
  // Fora do código da interface nada é servido: o endereço pode ser aberto de outro PC da pessoa (tailscale serve), e o projeto tem
  // documentos privados. O endereço continua só neste PC; quem o leva à rede particular é o Tailscale.
  server: { port: 5199, strictPort: true, host: '127.0.0.1', allowedHosts: ['.ts.net'], fs: { strict: true, allow: ['src', 'node_modules', '.verify/rascunho'].map(d => path.resolve(d)) } },
  plugins: [
    {
      name: 'frames-virtual',
      enforce: 'pre',
      // frames:// só existe no Electron.
      transform: (code, id) => (id.includes('node_modules') || !code.includes('frames://') ? null : code.replaceAll('frames://', '/__frames/')),
      transformIndexHtml: {
        order: 'pre',
        handler: html =>
          html
            .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
            .replace('<script type="module" src="./main.tsx"></script>', `<script type="module">${bridge}\nawait import('/main.tsx')</script>`),
      },
      configureServer(server) {
        // /rascunho: um desenho novo numa página à parte (.verify/rascunho, só neste PC), para olhar antes de mexer no app. Cada desenho
        // tem a sua pasta: /rascunho/quadro é .verify/rascunho/quadro.
        const drafts = path.resolve('.verify', 'rascunho')
        server.middlewares.use('/rascunho', async (req, res, next) => {
          const draft = path.join(drafts, /^\/([\w-]+)\/?(?:\?|$)/.exec(req.url ?? '')?.[1] ?? '')
          if (!existsSync(path.join(draft, 'index.html'))) return next()
          const html = readFileSync(path.join(draft, 'index.html'), 'utf8').replace('__DIR__', draft.replaceAll('\\', '/'))
          res.writeHead(200, { 'content-type': 'text/html' }).end(await server.transformIndexHtml('/rascunho', html))
        })
        server.middlewares.use('/__frames', (req, res) => {
          const file = path.resolve(root, `.${decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)}`)
          if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end()
          if (file.endsWith('state.json')) return void res.writeHead(200, { 'content-type': 'application/json' }).end(readFileSync(file, 'utf8').replaceAll('frames://', '/__frames/'))
          const size = statSync(file).size
          const part = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '')
          const start = part ? Number(part[1]) : 0
          const end = part?.[2] ? Math.min(Number(part[2]), size - 1) : size - 1
          res.writeHead(part ? 206 : 200, { 'content-type': TYPES[/** @type {keyof typeof TYPES} */ (path.extname(file).toLowerCase())] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': end - start + 1, ...(part ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}) })
          createReadStream(file, { start, end }).pipe(res)
        })
      },
    },
    react(),
  ],
})
