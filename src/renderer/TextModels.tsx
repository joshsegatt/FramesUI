// Ajustes > Desempenho > Modelos de texto: quem escreve (Agente, Carrossel, Studio) e quem melhora o pedido de imagem, por nível de PC.
// A lista, os tamanhos, o que está no PC e o que está em uso vêm do processo principal (src/engine/textmodels.mjs). Modelo que falta
// tem o botão de baixar no lugar do rádio; baixar não troca a escolha: no automático, ele passa a valer se for o melhor para a placa.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { downloadText } from '../engine/speed.mjs'
import { msg, num, tr } from '../i18n.mjs'
import type { Downloading, TextModelRow, TextModels as Info } from './frames.d.ts'
import { gbs } from './fit'
import { message } from './message'

/** O que cada um faz, pelo id de TEXT_MODELS e PROMPT_MODELS. */
export const TEXT_MODEL_TEXT: Record<string, string> = {
  'gemma-e2b': msg('The lightest. Writes the Carousel texts; the Agent and Studio keep their own model, because this one plans less well.'),
  'qwen3vl-4b': msg('Light. Writes for the Agent, the Carousel and Studio, and comes with Krea-2.'),
  'gemma-e4b': msg('The best writer in our tests, for the Agent and the Carousel. Studio keeps its own model, because this one gets more scripts wrong.'),
  'qwen38-27b': msg('Writes the scripts of Studio and of the films made in the Agent: the stories hold together to the end and have more action in our tests. Heavy: it was tested on a 16 GB card with 32 GB of memory.'),
  'gemma-12b': msg('Finds twice as many extra people, hands and weapons as Qwen3-VL 8B in our tests, so fewer bad frames are left in the film. It does not write texts.'),
  'flux3-upsampler': msg('Follows the prompt best in our tests, and takes a few seconds more. Prompts with text in quotes stay with the translation model, which gets letters right more often.'),
}

/** O texto que a busca de Ajustes procura em cada linha. */
export const TEXT_MODEL_ROWS = [
  { id: 'text-models', text: () => [tr('Text models'), tr('Who writes the texts'), 'Gemma', 'Qwen', ...['gemma-e2b', 'qwen3vl-4b', 'gemma-e4b', 'qwen38-27b'].map(id => tr(TEXT_MODEL_TEXT[id]))] },
  { id: 'eye-models', text: () => [tr('Text models'), tr('Who checks the Studio frames'), 'Gemma', tr(TEXT_MODEL_TEXT['gemma-12b'])] },
  { id: 'prompt-models', text: () => [tr('Text models'), tr('Who improves the image prompt'), 'FLUX', tr(TEXT_MODEL_TEXT['flux3-upsampler'])] },
]


/** A lista, os downloads em andamento e a escolha: o mesmo estado para Ajustes e para o menu do Agente. */
export function useTextModels(setError: (text: string) => void) {
  const [info, setInfo] = useState<Info | null>(null)
  const [dl, setDl] = useState<Record<string, Downloading | null>>({})
  // Download que parou (ou foi cancelado): o motivo na linha do modelo, porque o aviso do topo da página pode estar fora da vista.
  const [stopped, setStopped] = useState<Record<string, string>>({})
  const load = () => window.api.textModels().then(setInfo, err => setError(message(err)))
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    void load()
    const off = window.api.onDownload(ev => {
      if ('received' in ev) {
        if (ev.template.startsWith('text:')) setDl(d => ({ ...d, [ev.template]: { ...ev, pct: ev.total ? Math.floor((ev.received / ev.total) * 100) : 0 } }))
        return
      }
      setDl(({ [ev.template]: _, ...rest }) => rest)
      if (ev.template.startsWith('text:') && 'error' in ev) setStopped(s => ({ ...s, [ev.template]: ev.error }))
      void load() // qualquer download pode trazer um destes arquivos
    })
    return () => ((mounted.current = false), off())
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (set: (id: string) => Promise<void>, id: string) => {
    setError('')
    return set(id).then(load, err => setError(message(err)))
  }
  const download = (name: string) => {
    setStopped(({ [name]: _, ...rest }) => rest)
    setDl(d => ({ ...d, [name]: null }))
    window.api.download(name, false).catch(err => {
      if (!mounted.current) return
      setDl(({ [name]: _, ...rest }) => rest)
      setStopped(s => ({ ...s, [name]: message(err) }))
    })
  }
  return { info, dl, stopped, choose, download }
}

/** Baixar no lugar do rádio: o andamento, o motivo de ter parado e o botão. `children`: o que o botão diz onde nada em volta explica o que baixa. */
export function GetModel({ name, label, models: { dl, stopped, download }, className = 'btn small', children }: { name: string; label: string; models: ReturnType<typeof useTextModels>; className?: string; children?: ReactNode }) {
  const going = name in dl
  return (
      <span className="set-get" data-get={name}>
        {going && <small role="status">{dl[name] ? downloadText(dl[name]!) : tr('Starting the download…')}</small>}
        {!going && stopped[name] && <small role="alert">{stopped[name]}</small>}
        {going ? (
          <button className="btn small" onClick={() => void window.api.cancelDownload(name)}>
            {tr('Cancel')}
          </button>
        ) : (
          <button className={className} onClick={() => download(name)} aria-label={children ? undefined : tr('Download {0}', label)}>
            {children ?? tr('Download')}
          </button>
        )}
      </span>
  )
}

export function TextModels({ showText, showEyes, showPrompt, setError }: { showText: boolean; showEyes: boolean; showPrompt: boolean; setError: (text: string) => void }) {
  const models = useTextModels(setError)
  const { info, choose } = models
  if (!info) return null
  const heavy = (m: TextModelRow) => info.vram > 0 && info.vram < m.minVram

  const words = (label: string, text: string, m?: TextModelRow) => (
      <span className="set-text">
        <b>
          {label}
          {m && <small>{gbs(m.size)}</small>}
        </b>
        <span className="set-desc">{text}</span>
        {m && heavy(m) && <span className="set-desc set-heavy">{tr('Made for cards with {0} GB or more: on yours it runs slower.', num(m.minVram))}</span>}
      </span>
  )

  const option = (group: string, id: string, label: string, text: string, now: string, set: (id: string) => Promise<void>, m?: TextModelRow) => {
    if (m && !m.installed && m.download) {
      return (
        <div key={id} className="set-row" data-model={id}>
          {words(label, text, m)}
          <GetModel name={m.download} label={label} models={models} />
        </div>
      )
    }
    return (
      <button key={id} className="set-row" role="radio" data-model={id} data-group={group} aria-checked={now === id} onClick={() => void choose(set, id)}>
        {words(label, text, m)}
        <i className="set-radio" aria-hidden="true" />
      </button>
    )
  }

  const { inUse } = info
  const same = inUse.agent === inUse.carousel && inUse.agent === inUse.director
  return (
    <>
      <div className="set-card" hidden={!showText}>
        <h3 className="set-sub">{tr('Who writes the texts')}</h3>
        <div className="modes" role="radiogroup" aria-label={tr('Who writes the texts')}>
          {option('text', 'auto', tr('Automatic'), tr('The best model on this computer for your card.'), info.text, window.api.setTextModel)}
          {info.texts.map(m => option('text', m.id, m.label, tr(TEXT_MODEL_TEXT[m.id]), info.text, window.api.setTextModel, m))}
        </div>
        <p className="set-status" role="status">
          {!inUse.agent && !inUse.carousel && !inUse.director
            ? tr('No local text model yet')
            : same
              ? tr('In use now: {0}.', inUse.agent)
              : tr('In use now: {0} in the Agent, {1} in the Carousel, {2} in Studio.', inUse.agent ?? tr('None'), inUse.carousel ?? tr('None'), inUse.director ?? tr('None'))}
        </p>
      </div>
      <div className="set-card" hidden={!showEyes}>
        <h3 className="set-sub">{tr('Who checks the Studio frames')}</h3>
        <div className="modes">
          {info.eyes.map(m => (
            <div key={m.id} className="set-row" data-model={m.id}>
              {words(m.label, tr(TEXT_MODEL_TEXT[m.id]), m)}
              {m.installed ? <small>{tr('On this computer')}</small> : m.download && <GetModel name={m.download} label={m.label} models={models} />}
            </div>
          ))}
        </div>
        <p className="set-status" role="status">
          {inUse.eyes ? tr('In use now: {0}.', inUse.eyes) : tr('No model on this computer can do this yet.')}
        </p>
      </div>
      {info.prompts.length > 0 && (
        <div className="set-card" hidden={!showPrompt}>
          <h3 className="set-sub">{tr('Who improves the image prompt')}</h3>
          <div className="modes" role="radiogroup" aria-label={tr('Who improves the image prompt')}>
            {option('prompt', 'auto', tr('Automatic'), tr('The best model on this computer for your card.'), info.prompt, window.api.setPromptModel)}
            {option('prompt', 'text', tr('The translation model'), tr('Light and fast: the one that already translates your prompts.'), info.prompt, window.api.setPromptModel)}
            {info.prompts.map(m => option('prompt', m.id, m.label, tr(TEXT_MODEL_TEXT[m.id]), info.prompt, window.api.setPromptModel, m))}
          </div>
          <p className="set-status" role="status">
            {inUse.prompt ? tr('In use when Improve prompt is on: {0}.', inUse.prompt) : tr('No model on this computer can do this yet.')}
          </p>
        </div>
      )}
    </>
  )
}
