// A direção do filme, escolhida vendo: a câmera, a lente e a luz do filme inteiro (set.mjs), de onde a câmera olha em cada plano, o que
// cada personagem sente e quem filma: a placa deste PC ou um modelo pago, na conta da pessoa (cloud.mjs), com o preço à vista.
import { useEffect, useState, type CSSProperties } from 'react'
import { CameraIcon, CloudIcon, DesktopIcon } from '@phosphor-icons/react'
import { cloudSeconds, filmCameras, shotCost } from '../engine/director.mjs'
import { FX_KEYS } from '../engine/montage.mjs'
import { ANGLE_KEYS, FEEL_KEYS, readSet, SET, SET_PARTS } from '../engine/set.mjs'
import { msg, num, tr } from '../i18n.mjs'
import { usd } from './cloudkit'
import { CaptionStyles } from './StudioExport'
import { useNeeds } from './StudioExtras'
import { Chip, Picker, Thumb, Tile } from './StudioKit'
import type { Angle, CloudModel, Feel, FilmCut, FilmDoc, FilmFormat, FilmSet, FilmShot, FilmSoundWay, Fx, Tempo } from './frames.d.ts'

const files = (all: Record<string, unknown>, prefix: string) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1 + prefix.length, -4), String(v)])) as Record<string, string>
const setImgs = files(import.meta.glob('./assets/studio/set-*.jpg', { eager: true, import: 'default' }), 'set-')
const angleImgs = files(import.meta.glob('./assets/studio/angle-*.jpg', { eager: true, import: 'default' }), 'angle-')
/** A mesma cena sem nenhum ajuste: a comparação de todos. */
const PLAIN = 'none'

type Part = keyof typeof SET
const PART_NAMES: Record<Part, string> = { camera: msg('Camera body'), lens: msg('Lens'), light: msg('Light') }
const SET_NAMES: Record<string, string> = {
  super8: msg('Super 8'),
  mono: msg('Black and white film'),
  open: msg('Blurred background'),
  anamorphic: msg('Anamorphic'),
  vintage: msg('Vintage'),
  halation: msg('Red glow'),
  fisheye: msg('Fisheye'),
  contre: msg('Backlight'),
  hard: msg('Hard spotlight'),
  blinds: msg('Window blinds'),
  beams: msg('Light beams'),
}
export const ANGLE_NAMES: Record<Angle, string> = { eye: msg('Eye level'), low: msg('From below'), high: msg('From above'), dutch: msg('Tilted') }
const FEEL_NAMES: Record<Feel, string> = { joy: msg('Joy'), hope: msg('Hope'), surprise: msg('Surprise'), fear: msg('Fear'), sadness: msg('Sadness'), anger: msg('Anger') }
export const TEMPO_NAMES: Record<Tempo, string> = { calm: msg('Calm'), auto: msg('Auto'), fast: msg('Fast') }

/** O que muda na câmera, na lente e na luz, por extenso. */
export const setChanges = (was: FilmSet | undefined, next: FilmSet) => {
  const [a, b] = [readSet(was), readSet(next)]
  return SET_PARTS.filter(p => a[p] !== b[p]).map(p => `${tr(PART_NAMES[p])}: ${b[p] ? tr(SET_NAMES[b[p]]) : tr('Auto')}`)
}

/** O set inteiro numa ficha: abre as três fileiras (câmera, lente e luz). warn: trocar refaz o que já foi feito. */
export function SetChip({ value, onPick, disabled, warn }: { value: FilmSet | undefined; onPick: (s: FilmSet) => void; disabled?: boolean; warn?: string }) {
  const [open, setOpen] = useState(false)
  // As escolhas ficam na janela até "Usar": cada troca refaz os quadros, e são três fileiras.
  const [draft, setDraft] = useState<FilmSet>({})
  const now = readSet(value)
  const names = (Object.values(now) as string[]).map(k => tr(SET_NAMES[k]))
  const first = Object.entries(now)[0]
  const same = SET_PARTS.every(p => draft[p] === now[p])
  return (
    <>
      <Chip
        thumb={first ? <Thumb src={setImgs[`${first[0]}-${first[1]}`]} /> : <CameraIcon size={18} weight="bold" />}
        label={tr('Camera and light')}
        value={names.length ? names.join(' · ') : tr('Auto')}
        onClick={() => (setDraft(now), setOpen(true))}
        disabled={disabled}
      />
      <Picker open={open} onClose={() => setOpen(false)} title={tr('Camera and light')} about={tr('The gear of the whole film. Every picture here is the same scene, made by the same model that makes your storyboard.')} className="studio-picker-wide studio-set">
        <div className="studio-set-rows">
          {SET_PARTS.map(p => (
            <section key={p} aria-label={tr(PART_NAMES[p])} data-set={p}>
              <h3>{tr(PART_NAMES[p])}</h3>
              <ul className="studio-tiles">
                <Tile on={!draft[p]} onPick={() => setDraft(d => ({ ...d, [p]: undefined }))} name={tr('Auto')}>
                  {setImgs[PLAIN] ? <img src={setImgs[PLAIN]} alt="" loading="lazy" /> : null}
                </Tile>
                {Object.keys(SET[p]).map(k => (
                  <Tile key={k} on={draft[p] === k} onPick={() => setDraft(d => ({ ...d, [p]: k }))} name={tr(SET_NAMES[k])}>
                    {setImgs[`${p}-${k}`] ? <img src={setImgs[`${p}-${k}`]} alt="" loading="lazy" /> : null}
                  </Tile>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="studio-picker-confirm" role={warn && !same ? 'alert' : undefined}>
          <span>{warn && !same ? warn : ''}</span>
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            {tr('Cancel')}
          </button>
          <button type="button" className="btn primary" disabled={disabled} onClick={() => (setOpen(false), !same && onPick(readSet(draft)))} data-set-use>
            {tr('Use')}
          </button>
        </div>
      </Picker>
    </>
  )
}

/** De onde a câmera olha no plano. */
export function AngleChip({ value, onPick, disabled }: { value: Angle; onPick: (a: Angle) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Chip thumb={<Thumb src={angleImgs[value]} />} label={tr('Angle')} value={tr(ANGLE_NAMES[value])} onClick={() => setOpen(true)} disabled={disabled} />
      <Picker open={open} onClose={() => setOpen(false)} title={tr('Angle')} about={tr('Where the camera looks from in this shot.')}>
        <ul className="studio-tiles">
          {ANGLE_KEYS.map(k => (
            <Tile key={k} on={value === k} onPick={() => (setOpen(false), k !== value && onPick(k))} name={tr(ANGLE_NAMES[k])}>
              {angleImgs[k] ? <img src={angleImgs[k]} alt="" loading="lazy" /> : null}
            </Tile>
          ))}
        </ul>
      </Picker>
    </>
  )
}

const FX_NAMES: Record<Fx, string> = { charge: msg('Charge'), strike: msg('Strike'), clash: msg('Exchange of blows'), aftermath: msg('Aftermath') }
const FX_ABOUT: Record<Fx, string> = {
  charge: msg('Power builds and the pose freezes for an instant.'),
  strike: msg('The blow lands: impact frame, a pause and a shake.'),
  clash: msg('Up to three blows in a row, each from a side.'),
  aftermath: msg('Slow and quiet, with the weight of the blow.'),
}
/** O tempo da luta que o plano é (Anime): muda só o corte do que já foi filmado. */
export function FightBeat({ value, onPick, disabled }: { value: Fx | undefined; onPick: (f: Fx | undefined) => void; disabled?: boolean }) {
  return (
    <label className="field desk-fx">
      <span>{tr('Moment of the fight')}</span>
      <select value={value ?? ''} disabled={disabled} onChange={e => onPick((e.target.value || undefined) as Fx | undefined)}>
        <option value="">{tr('None')}</option>
        {FX_KEYS.map(k => (
          <option key={k} value={k}>
            {tr(FX_NAMES[k])}
          </option>
        ))}
      </select>
      {value && <small>{tr(FX_ABOUT[value])}</small>}
    </label>
  )
}

/** Como o filme é montado: com os cortes do studio ou com os planos como saíram, e as opções de cada studio. */
export function CutPanel({ studio, value, onPick, disabled, uncut, picture, words, tall, song, made, onError }: { song: boolean; made: boolean; onError: (text: string) => void; tall: boolean; picture?: string; words: string; studio: 'anime' | 'drama'; value: FilmCut; onPick: (c: FilmCut) => void; disabled?: boolean; uncut?: boolean }) {
  return (
    <div className="field desk-cut">
      <span>{tr('How it is edited')}</span>
      <div className="tabs slide" role="group" aria-label={tr('How it is edited')} style={{ '--i': value.plain ? 1 : 0, '--n': 2 } as CSSProperties}>
        <button aria-pressed={!value.plain} disabled={disabled} onClick={() => onPick({ ...value, plain: false })}>
          {tr('With cuts')}
        </button>
        <button aria-pressed={!!value.plain} disabled={disabled} onClick={() => onPick({ ...value, plain: true })}>
          {tr('Whole shots')}
        </button>
      </div>
      <small>
        {value.plain
          ? tr('The shots are joined exactly as they were filmed.')
          : studio === 'anime'
            ? tr('Held drawings, impact frames and shake. The film gets shorter than its shots.')
            : tr('Cuts on the words, reactions over the voice and a hook at the end. The film gets shorter than its shots.')}
      </small>
      {!value.plain && uncut && <small className="desk-missing">{tr('This version of the engine cannot edit yet, so the shots were only joined.')}</small>}
      {!value.plain && studio === 'drama' && (
        <label className="desk-check">
          <input type="checkbox" checked={value.captions !== false} disabled={disabled} onChange={e => onPick({ ...value, captions: e.target.checked })} />
          <span>
            {tr('Captions')}
            <small>{tr('The exact words of the script, on screen while they are said.')}</small>
          </span>
        </label>
      )}
      {!value.plain && studio === 'drama' && value.captions !== false && <CaptionStyles value={value.captionStyle ?? 'outline'} onPick={captionStyle => onPick({ ...value, captionStyle })} disabled={disabled} picture={picture} words={words} tall={tall} />}
      {!value.plain && studio === 'anime' && (
        <label className="desk-check">
          <input type="checkbox" checked={!!value.calm} disabled={disabled} onChange={e => onPick({ ...value, calm: e.target.checked })} />
          <span>
            {tr('No flashes')}
            <small>{tr('The blows keep the pause and the shake, without the black and white flash.')}</small>
          </span>
        </label>
      )}
      {!value.plain && !uncut && studio === 'anime' && <SoundPick studio="anime" value={value} onPick={onPick} disabled={disabled} song={song} made={made} onError={onError} />}
    </div>
  )
}

const FAST: [FilmSoundWay, string, string] = ['fast', msg('Fast'), msg('The same idea in 8 steps: about 3 minutes for every 11 seconds of film, with less detail.')]
const SOUND_WAYS: Record<'anime' | 'cinema', [FilmSoundWay, string, string][]> = {
  anime: [
    ['best', msg('Detailed'), msg('A model watches the film and makes its sound: rain, steps, blows and voices of the fight. About 7 minutes for every 11 seconds of film.')],
    FAST,
    ['simple', msg('Simple'), msg('Short effects made by the app, with no model. Ready in seconds.')],
  ],
  cinema: [
    ['best', msg('Detailed'), msg('A model watches the film and makes its sound: wind, waves, engines and steps. About 7 minutes for every 11 seconds of film.')],
    FAST,
    ['simple', msg('None'), msg('No sound is made. Only a soundtrack you choose is heard, or the sound a paid shot or your own video already has.')],
  ],
}
/**
 * O som do filme de Anime ou de Cinema. No PC em que os modelos não cabem não há escolha a fazer, e nada aparece. heard: há plano com som próprio.
 */
export function SoundPick({ studio, heard, value, onPick, disabled, song, made, onError }: { studio: 'anime' | 'cinema'; heard?: boolean; value: FilmCut; onPick: (c: FilmCut) => void; disabled?: boolean; song: boolean; made: boolean; onError: (text: string) => void }) {
  const { info, button } = useNeeds(() => window.api.directorSound(), 'sound', onError)
  if (!info?.fits) return null
  const ready = !info.missing
  const way = ready ? (value.sound ?? (heard ? 'simple' : 'fast')) : 'simple'
  const ways = SOUND_WAYS[studio]
  const at = ways.findIndex(([k]) => k === way)
  return (
    <div className="field desk-sound" data-sound={way}>
      <span>{tr('Sound')}</span>
      <div className="tabs slide" role="group" aria-label={tr('Sound')} style={{ '--i': at, '--n': ways.length } as CSSProperties}>
        {ways.map(([k, name]) => (
          <button key={k} aria-pressed={k === way} disabled={disabled || (k !== 'simple' && !ready)} onClick={() => onPick({ ...value, sound: k })}>
            {tr(name)}
          </button>
        ))}
      </div>
      <small>{tr(ways[at][2])}</small>
      {heard && way !== 'simple' && <small className="desk-missing">{tr('This sound takes the place of the one the paid shots and your own videos have.')}</small>}
      {!ready && (
        <p className="studio-klein" data-needs={info.template}>
          {tr('Your computer can make real sound for this film, with models that are not on it yet ({0}).', `${num(Math.round(info.size / 1e8) / 10)} GB`)}
          {button}
        </p>
      )}
      {way !== 'simple' && !song && (
        <label className="desk-check">
          <input type="checkbox" checked={value.music !== false} disabled={disabled} onChange={e => onPick({ ...value, music: e.target.checked })} />
          <span>
            {tr('Music')}
            <small>{studio === 'anime' ? tr('Made for this film, turning on the biggest blow. A soundtrack you choose takes its place.') : tr('Made for this film. A soundtrack you choose takes its place.')}</small>
          </span>
        </label>
      )}
      {way !== 'simple' && made && (
        <button className="btn small desk-another" disabled={disabled} onClick={() => onPick({ ...value, take: (value.take ?? 0) + 1 })}>
          {tr('Try another sound')}
        </button>
      )}
    </div>
  )
}

/** O que cada personagem do plano sente. */
export function Feelings({ shot, cast, onPick, disabled }: { shot: FilmShot; cast: { id: string; name: string }[]; onPick: (f: Record<string, Feel>) => void; disabled?: boolean }) {
  const here = cast.filter(c => shot.cast.includes(c.id))
  return here.map(c => (
    <label key={c.id} className="field desk-feel">
      <span>{tr('What {0} feels', c.name)}</span>
      <select
        value={shot.feel?.[c.id] ?? ''}
        disabled={disabled}
        onChange={e => {
          const { [c.id]: _, ...rest } = shot.feel ?? {}
          onPick(e.target.value ? { ...rest, [c.id]: e.target.value as Feel } : rest)
        }}
      >
        <option value="">{tr('Nothing marked')}</option>
        {FEEL_KEYS.map(f => (
          <option key={f} value={f}>
            {tr(FEEL_NAMES[f])}
          </option>
        ))}
      </select>
    </label>
  ))
}

/** Os modelos pagos que filmam neste formato, com a conta ligada; null: sem conta. O Muse vem primeiro. */
export function useCrew(format: FilmFormat | undefined) {
  const [on, setOn] = useState(false)
  const [models, setModels] = useState<CloudModel[]>([])
  useEffect(() => {
    const read = (connected: boolean) => setOn(connected)
    window.api.cloudState().then(s => read(s.connected), () => {})
    return window.api.onCloud(ev => {
      if (!('error' in ev)) read(ev.connected)
    })
  }, [])
  useEffect(() => {
    if (!on || !format) return
    window.api.cloudModels().then(setModels, () => setModels([]))
  }, [on, !!format])
  if (!on) return null
  const muse = (m: CloudModel) => (m.id.startsWith('meta/muse') ? 0 : 1)
  return format ? filmCameras(models, format).sort((a, b) => muse(a) - muse(b) || a.name.localeCompare(b.name)) : []
}

/** Quem filma: a placa deste PC ou um dos modelos pagos, com o preço do plano (shots) antes da escolha. */
export function CrewChip({ value, crew, shots, doc, onPick, onConnect, disabled, all }: { value: string | null; crew: CloudModel[] | null; shots: FilmShot[]; doc: Pick<FilmDoc, 'sheets' | 'product'>; onPick: (id: string | null) => void; onConnect: () => void; disabled?: boolean; all?: boolean }) {
  const [open, setOpen] = useState(false)
  const picked = crew?.find(m => m.id === value)
  const choose = (id: string | null) => {
    setOpen(false)
    if (id !== value || all) onPick(id)
  }
  const cost = (m: CloudModel) => shots.reduce<number | null>((sum, s) => (sum === null ? null : ((c => (c === null ? null : sum + c))(shotCost(m, s, doc)))), 0)
  return (
    <>
      <Chip
        thumb={value ? <CloudIcon size={18} weight="bold" /> : <DesktopIcon size={18} weight="bold" />}
        label={tr('Filmed by')}
        value={value ? (picked?.name ?? value) : tr('This computer')}
        onClick={() => setOpen(true)}
        disabled={disabled}
      />
      <Picker open={open} onClose={() => setOpen(false)} title={tr('Filmed by')} about={all ? tr('Who films the shots that are not filmed yet. The storyboard stays the same.') : tr('Who films this shot. It starts from the same frame of the storyboard.')} className="studio-crew">
        <ul className="studio-crew-list">
          <li>
            <button type="button" aria-pressed={value === null} onClick={() => choose(null)} data-crew="here">
              <DesktopIcon size={18} aria-hidden="true" />
              <span>
                <strong>{tr('This computer')}</strong>
                <small>{tr('Free, and nothing leaves this computer.')}</small>
              </span>
            </button>
          </li>
          {crew?.map(m => {
            const price = cost(m)
            return (
              <li key={m.id}>
                <button type="button" aria-pressed={value === m.id} onClick={() => choose(m.id)} data-crew={m.id}>
                  <CloudIcon size={18} aria-hidden="true" />
                  <span>
                    <strong>{m.name}</strong>
                    <small>
                      {shots.length === 1 ? tr('Films {0} s', num(cloudSeconds(m, shots[0].seconds))) : tr('{0} s in all', num(shots.reduce((s, x) => s + cloudSeconds(m, x.seconds), 0)))}
                      {m.audio && ` · ${tr('with sound')}`}
                    </small>
                  </span>
                  <b>{price === null ? '' : usd(price)}</b>
                </button>
              </li>
            )
          })}
        </ul>
        {crew === null ? (
          <div className="studio-crew-note">
            <p>{tr('The models of Meta, Google, ByteDance and others can film your shots too, paid on your own OpenRouter account.')}</p>
            <button type="button" className="btn" onClick={() => (setOpen(false), onConnect())}>
              {tr('Connect an account')}
            </button>
          </div>
        ) : (
          <p className="studio-crew-note">{tr('You pay OpenRouter for each video. The frame, the sheets of the cast and the text of the shot go to OpenRouter and to the company of the model.')}</p>
        )}
      </Picker>
    </>
  )
}
