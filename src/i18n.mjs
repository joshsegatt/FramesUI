// @ts-check
// App languages. The English text in the code is the key; src/locales/<language>.json holds the translations.
// Used by the main process and by the interface; each side calls setLang once at start and when the user changes it.
import de from './locales/de.json' with { type: 'json' }
import es from './locales/es.json' with { type: 'json' }
import fr from './locales/fr.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import ptBR from './locales/pt-BR.json' with { type: 'json' }
import ru from './locales/ru.json' with { type: 'json' }
import zhCN from './locales/zh-CN.json' with { type: 'json' }

/** Languages in the menu, each in its own name. @type {Record<string, string>} */
export const LANGS = { en: 'English', 'pt-BR': 'Português (Brasil)', es: 'Español', fr: 'Français', de: 'Deutsch', ru: 'Русский', 'zh-CN': '简体中文', ja: '日本語' }

/** A plural is one text per form of the language (one, few, many, other). @typedef {Record<string, string | Record<string, string>>} Dict */
/** @type {Record<string, Dict>} */
export const DICTS = { 'pt-BR': ptBR, es, fr, de, ru, 'zh-CN': zhCN, ja }

let lang = 'en'
export const getLang = () => lang
/** @param {string} next */
export const setLang = next => {
  lang = next in LANGS ? next : 'en'
}

/** The system's preferred languages (en-GB, pt-PT...) to one the app has; English when there is none. @param {string[]} preferred */
export const matchLang = preferred => {
  for (const p of preferred) {
    const found = Object.keys(LANGS).find(l => l.split('-')[0] === p.toLowerCase().split('-')[0])
    if (found) return found
  }
  return 'en'
}

/** @param {string} text @param {unknown[]} args */
const fill = (text, args) => text.replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ''))

/** Marks a text that is translated later, where it is shown (constants outside functions). @param {string} text */
export const msg = text => text

/** Recent translations and their English, so that the log can be read by whoever gives support. @type {Map<string, string>} */
const sources = new Map()
/** The English of a text tr() returned; anything else stays as it is. @param {string} text */
export const inEnglish = text => sources.get(text) ?? text

/** Translates; {0}, {1}... take the extra values. @param {string} text @param {unknown[]} args */
export const tr = (text, ...args) => {
  const found = DICTS[lang]?.[text]
  if (typeof found !== 'string') return fill(text, args)
  const out = fill(found, args)
  if (sources.size > 500) sources.clear()
  sources.set(out, fill(text, args))
  return out
}

/** Translates with a count, which is always {0}. The translations are filed under the plural text. @param {number} n @param {string} one @param {string} other @param {unknown[]} args */
export const trn = (n, one, other, ...args) => {
  const found = DICTS[lang]?.[other]
  const forms = found && typeof found === 'object' ? found : /** @type {Record<string, string>} */ ({ one, other })
  // CLDR counts zero as singular in Portuguese; Brazilians write "0 imagens".
  const form = lang === 'pt-BR' && n === 0 ? 'other' : new Intl.PluralRules(lang).select(n)
  return fill(forms[form] ?? forms.other, [num(n), ...args])
}

/** Number the way the language writes it. @param {number} n @param {number} [digits] decimal places */
export const num = (n, digits = 0) => n.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits })
