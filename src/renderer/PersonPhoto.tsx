// A foto de uma pessoa num personagem do Studio: escolher, confirmar a autorização e usar. Antes do sim, a foto não sai desta tela.
import { useEffect, useState } from 'react'
import { UserFocusIcon } from '@phosphor-icons/react'
import { withoutPhoto, withPhoto } from '../engine/person.mjs'
import { tr } from '../i18n.mjs'
import { Consent } from './Consent'
import { FileButton } from './FileButton'
import { mk, setMaking } from './film'
import type { FilmMember } from './frames.d.ts'
import { inputSrc } from './Gallery'
import { message } from './message'

interface Props {
  film: string
  member: FilmMember
  disabled: boolean
  /** O que a foto trouxe, ou photo: undefined ao tirar. */
  onChange: (change: Partial<FilmMember>) => void
  onError: (text: string) => void
}

export function PersonPhoto({ film, member, disabled, onChange, onError }: Props) {
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked])
  const pick = (file: File | undefined) => {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return onError(tr('Use a PNG, JPG or WEBP image.'))
    onError('')
    setConsent(false)
    setPicked({ file, url: URL.createObjectURL(file) })
  }
  async function use() {
    if (!picked || busy) return
    onError('')
    setBusy(true)
    // O filme inteiro espera: uma folha pedida agora sairia do personagem de antes e ficaria no lugar da nova.
    const reading = [mk(film, `photo:${member.id}`)]
    setMaking(reading, true)
    try {
      const read = await window.api.directorPerson({ bytes: new Uint8Array(await picked.file.arrayBuffer()), member: { look: member.look }, consent })
      onChange(withPhoto(member, read))
      setPicked(null)
    } catch (err) {
      onError(message(err))
    } finally {
      setMaking(reading, false)
      setBusy(false)
    }
  }
  const url = picked?.url ?? (member.photo ? inputSrc(member.photo) : null)
  return (
    <div className="desk-person" data-person>
      {url && <img src={url} alt={tr('Photo of {0}', member.name)} />}
      <div>
        {picked ? (
          <>
            <Consent checked={consent} onChange={setConsent} disabled={busy}>
              {tr('The person in this photo agreed to appear in the film.')}
            </Consent>
            <div className="desk-actions">
              <button className="btn small primary" onClick={() => void use()} disabled={!consent || busy || disabled} aria-busy={busy}>
                {busy ? tr('Reading the photo…') : tr('Use this photo')}
              </button>
              <button className="btn small" onClick={() => setPicked(null)} disabled={busy}>
                {tr('Cancel')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{member.photo ? tr('The sheet is drawn from this photo. The photo stays on this computer; a shot filmed by a paid model sends the drawings made from it and a written description of the person.') : tr('A photo makes this character look like a real person. The clothes stay the ones in the script.')}</p>
            <div className="desk-actions" inert={disabled || undefined}>
              <FileButton className="btn small" onFile={pick}>
                <UserFocusIcon size={14} />
                {member.photo ? tr('Change photo') : tr('Use a photo')}
              </FileButton>
              {member.photo && (
                <button className="btn small" onClick={() => onChange(withoutPhoto(member))} disabled={disabled}>
                  {tr('Remove the photo')}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
