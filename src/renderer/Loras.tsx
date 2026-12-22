// LoRAs do modelo escolhido (abas Imagem e Vídeo e Modo App): várias ao mesmo tempo, cada uma com a sua força. A lista e se cada
// uma foi feita para este modelo vêm do processo principal (src/engine/loras.mjs), que confere a forma das camadas no arquivo.
// LoRA de outro modelo não é barrada, mas a linha avisa: o motor a ignora sem dar erro.
import { useEffect, useState, type CSSProperties } from 'react'
import { FolderOpenIcon, XIcon } from '@phosphor-icons/react'
import { num, tr } from '../i18n.mjs'
import type { LoraInfo, LoraPick } from './frames.d.ts'
import { modelName } from './fit'

export function Loras({ template, model, files, value, onChange, prompt, onTrigger }: {
  template: string | null
  model: string
  /** Os arquivos da pasta: mudou (arquivo novo), a lista é lida de novo. */
  files: string[]
  value: LoraPick[]
  onChange: (next: LoraPick[]) => void
  prompt: string
  onTrigger: (words: string) => void
}) {
  const [info, setInfo] = useState<LoraInfo | null>(null)
  const seen = files.join('\n')
  useEffect(() => {
    if (!template && !model) return setInfo(null)
    let live = true
    setInfo(null)
    window.api
      .loras({ template, ...(template ? {} : { model }) })
      .then(i => live && setInfo(i))
      .catch(() => {}) // o motivo aparece ao gerar; aqui a lista só não abre
    return () => {
      live = false
    }
  }, [template, model, seen])

  const of = (name: string) => info?.loras.find(l => l.name === name)
  const left = info?.loras.filter(l => !value.some(v => v.name === l.name)) ?? []
  const groups = [
    { label: tr('For this model'), items: left.filter(l => l.fits === 'fits') },
    { label: tr('Could not check'), items: left.filter(l => l.fits === 'unknown') },
    { label: tr('For another model'), items: left.filter(l => l.fits === 'other') },
  ].filter(g => g.items.length)
  const patch = (name: string, strength: number) => onChange(value.map(v => (v.name === name ? { name, strength } : v)))
  const full = !!info && value.length >= info.max

  return (
    <div className="field loras" data-loras>
      <span>
        LoRA
        <button className="btn small icon-only" onClick={() => window.api.openModelsFolder('loras')} title={tr('Open folder')} aria-label={tr('Open folder')}>
          <FolderOpenIcon size={15} aria-hidden="true" />
        </button>
      </span>
      {value.map(v => {
        const l = of(v.name)
        const name = modelName(v.name)
        const missing = !!info && info.supported && !l
        return (
          <div key={v.name} className="lora" data-lora={v.name}>
            <div className="lora-head">
              <b title={v.name}>{name}</b>
              <output>{num(v.strength, 2)}</output>
              <button className="btn small icon-only" onClick={() => onChange(value.filter(x => x.name !== v.name))} title={tr('Remove')} aria-label={tr('Remove {0}', name)}>
                <XIcon size={14} aria-hidden="true" />
              </button>
            </div>
            <input type="range" min={0} max={2} step={0.05} value={v.strength} onChange={e => patch(v.name, Number(e.target.value))} style={{ '--fill': `${(v.strength / 2) * 100}%` } as CSSProperties} aria-label={tr('Strength of {0}', name)} />
            {missing && <small className="warn">{tr('This file is no longer in the folder. Remove it to generate.')}</small>}
            {l?.fits === 'other' && <small className="warn">{tr('Made for another model: it will probably change nothing here.')}</small>}
            {l?.trigger && !prompt.toLowerCase().includes(l.trigger.toLowerCase()) && (
              <button className="lora-words" onClick={() => onTrigger(l.trigger)} title={tr('Add to the prompt')}>
                {tr('Add its activation words: {0}', l.trigger)}
              </button>
            )}
          </div>
        )
      })}
      {info && !info.supported ? (
        <small>{tr('This model does not take LoRAs in simple mode. Open its workflow in the Workflow tab.')}</small>
      ) : info && !info.loras.length ? (
        <small>{tr('No LoRA on this computer. Put the files in the folder and they show up here.')}</small>
      ) : full ? (
        <small>{tr('Up to {0} LoRAs at a time.', num(info!.max))}</small>
      ) : (
        !!left.length && (
          <select value="" onChange={e => e.target.value && onChange([...value, { name: e.target.value, strength: 1 }])} aria-label={tr('Add LoRA')}>
            <option value="">{tr('Add LoRA')}</option>
            {groups.map(g => (
              <optgroup key={g.label} label={g.label}>
                {g.items.map(l => (
                  <option key={l.name} value={l.name}>{modelName(l.name)}</option>
                ))}
              </optgroup>
            ))}
          </select>
        )
      )}
    </div>
  )
}
