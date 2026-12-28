// O que cada plano precisa mostrar (sense.mjs), dito à pessoa no idioma dela. As frases do filme são em inglês, para o modelo de imagem;
// aqui elas são ditas de novo com as palavras do app, sem outro modelo no meio.
import { getLang, msg, tr } from '../i18n.mjs'
import { readNeed } from '../engine/sense.mjs'

const WEAR = {
  water: msg('{0} with a diving mask'),
  space: msg('{0} with a closed space helmet'),
  smoke: msg('{0} with a breathing mask'),
  helmet: msg('{0} with a helmet'),
  welding: msg('{0} with a welding mask'),
  harness: msg('{0} with a safety harness and a rope'),
  surgery: msg('{0} with surgical gloves and a mask'),
  bees: msg('{0} with a beekeeper veil and gloves'),
  parachute: msg('{0} with a parachute'),
  gear: msg('{0} with safety gear'),
}
const say = (need: string, names: string[]) => {
  const { what, who } = readNeed(need, names)
  if (what === 'driver') return who.length ? tr('{0} driving', who[0]) : tr('someone driving')
  return tr(WEAR[what], new Intl.ListFormat(getLang()).format(who))
}
/** "Precisa aparecer: Ana com um capacete", ou '' quando o plano não precisa de nada. */
export const needsLine = (needs: string[] | undefined, cast: { name: string }[]) => (needs?.length ? tr('Must show: {0}', needs.map(n => say(n, cast.map(c => c.name))).join('; ')) : '')
