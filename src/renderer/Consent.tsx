/** A autorização de quem aparece na foto. Quem confere de verdade é o processo principal. */
export function Consent({ checked, onChange, disabled, children }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: string }) {
  return (
    <label className="carousel-check" data-consent>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} disabled={disabled} />
      {children}
    </label>
  )
}
