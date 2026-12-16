// GIF: o botão de um vídeo do histórico com a escolha do formato (GIF ou WebP animado) e do tamanho.
import { GifIcon } from '@phosphor-icons/react'
import { useState, type CSSProperties } from 'react'
import { LOOP_FORMATS, LOOP_SIZES, loopSize, type LoopFormat, type LoopSize } from '../engine/animation.mjs'
import { tr } from '../i18n.mjs'

const SIZES = Object.keys(LOOP_SIZES) as LoopSize[]
// Nome do formato: igual em todos os idiomas.
const FORMAT: Record<LoopFormat, string> = { gif: 'GIF', webp: 'WebP' }
const NAMES: Record<LoopSize, () => string> = { small: () => tr('Small'), medium: () => tr('Medium'), large: () => tr('Large') }

export function LoopButton({ width, height, onPick }: { width: number; height: number; onPick: (format: LoopFormat, size: LoopSize) => void }) {
  const [format, setFormat] = useState<LoopFormat>('gif')
  // Tamanhos que dão o mesmo resultado (vídeo menor que o tamanho) aparecem uma vez só.
  const sizes = SIZES.filter((s, i) => i === 0 || loopSize(width, height, s).width !== loopSize(width, height, SIZES[i - 1]).width)
  return (
    <>
      <button className="btn small" popoverTarget="loop" title={tr('Makes an animation from this video, without sound, to share anywhere')}>
        <GifIcon size={15} weight="duotone" aria-hidden="true" />
        {tr('Make GIF')}
      </button>
      <div className="menu loop" id="loop" popover="auto">
        <div className="tabs slide wide" role="group" aria-label={tr('Format')} style={{ '--i': format === 'gif' ? 0 : 1, '--n': 2 } as CSSProperties}>
          {LOOP_FORMATS.map(f => (
            <button key={f} aria-pressed={format === f} onClick={() => setFormat(f)}>
              {FORMAT[f]}
            </button>
          ))}
        </div>
        <p>{format === 'gif' ? tr('Opens anywhere. Larger file, up to 256 colors.') : tr('Smaller file with every color. Some places do not take it.')}</p>
        {sizes.map(s => {
          const out = loopSize(width, height, s)
          return (
            <button
              key={s}
              onClick={e => {
                ;(e.currentTarget.parentElement as HTMLElement).hidePopover()
                onPick(format, s)
              }}
            >
              <b>{NAMES[s]()}</b>
              {`${out.width}×${out.height}`}
            </button>
          )
        })}
      </div>
    </>
  )
}
