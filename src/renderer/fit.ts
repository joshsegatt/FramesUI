// Cabe na placa? Download inteiro (modelo, texto e VAE) contra a memória da placa e do PC, os dois lidos do motor e do sistema.
// Usado no seletor de modelo, na galeria de fluxos prontos, no Modo App e na página Modelos.

import { num, tr } from '../i18n.mjs'

export type Fit = { level: 'ok' | 'slow' | 'no'; short: string; text: string }

export const gbs = (bytes: number) => tr('{0} GB', num(bytes / 2 ** 30, 1))
/** Tamanho de arquivo: MB abaixo de 1 GB (um VAE de 300 MB não vira "0,3 GB" nem um arquivo pequeno "0,0 GB"). */
export const size = (bytes: number) => (bytes < 2 ** 30 ? tr('{0} MB', Math.max(1, Math.round(bytes / 2 ** 20))) : gbs(bytes))

/** Segundos na tela, sempre do mesmo jeito: "3 s", "2,5 s". */
export const secs = (n: number) => tr('{0} s', num(n, Math.round(n * 10) % 10 ? 1 : 0))

/** Nome de arquivo de modelo para gente: sem extensão, sem sublinhados, cada palavra com maiúscula e sigla inteira em maiúsculas. O mesmo na legenda, no painel e em Modelos.
 * A subpasta fica ("SDXL/Base"): dois arquivos de mesmo nome em pastas diferentes não podem virar o mesmo nome. */
export const modelName = (file: string) =>
  file
    .replace(/\.(safetensors|ckpt|gguf|pth?|bin)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/(^|\s)(\S)/g, (_, sp: string, c: string) => sp + c.toUpperCase())
    .replace(/\b(sd|sdxl|xl|vae|lora|bf16|(?:fp|int)\d+)\b/gi, s => s.toUpperCase())

/**
 * O motor carrega uma parte por vez (texto, modelo, montagem) e passa o modelo em pedaços pela placa, então o download pode
 * ser maior que ela. Medido com a RX 9070 limitada a 8 GB: Z-Image (11,3 GB) e Wan 2.2 5B (16,9 GB, 2,1 vezes a placa)
 * amostram quase na velocidade dos 16 GB. O que pesa é caber na memória do PC: acima de 3/4 dela, sobra pouco para o Windows.
 * Enquanto placa e PC somados dão conta, roda devagar: LTX 2.3 (44 GB) em 16 + 32 GB faz 3 s de vídeo em 80 s.
 */
export function fitOf(bytes: number, vramGb: number, ramGb: number): Fit | null {
  if (!vramGb || !bytes) return null
  const need = bytes / 2 ** 30
  if (need <= vramGb) return { level: 'ok', short: tr('Fits on the card'), text: tr('Fits on the {0} GB card', vramGb) }
  if (need <= vramGb * 2.2 && need <= ramGb * 0.75) return { level: 'ok', short: tr('Fits on the card'), text: tr('Fits on the {0} GB card: the engine loads one part at a time', vramGb) }
  if (need <= vramGb + ramGb) return { level: 'slow', short: tr('Will be slow'), text: tr("Will be slow: large for the {0} GB card and the PC's {1} GB", vramGb, ramGb) }
  return { level: 'no', short: tr('Does not fit'), text: tr('Does not fit: it needs {0}, the card has {1} GB and the PC {2} GB', gbs(bytes), vramGb, ramGb) }
}

// Por onde começar quem não tem nenhum modelo: boa qualidade, uso livre e o menor download que roda bem na maioria das placas.
const STARTERS = ['image_z_image_turbo_int8', 'image_z_image_turbo']
// Placa de até 8 GB: o FLUX.2 Klein 4B primeiro. São os arquivos do Editar (cerca de 9,4 GB, menor que o Z-Image), então o mesmo
// download já serve a Imagem, Editar, Expandir, Trocar a luz, o modo Texto e o Carrossel, e cabe com folga.
const SMALL_STARTERS = ['image_flux2_klein_text_to_image', ...STARTERS]
export const SMALL_CARD = 8
// Licença que limita o uso comercial (LICENSE_NOTES em image.mjs; o teste confere que as duas listas andam juntas):
// o app nunca indica um destes como o primeiro modelo de alguém.
export const RESTRICTED = ['image_anima_base_v1', 'image_anima_preview', 'image_qwen_image_2_1_turbo_t2i', 'image_krea2_turbo_t2i_int8', 'flux1_krea_dev']
/** O modelo indicado para a primeira imagem: o primeiro da ordem acima que cabe bem; se nenhum couber, o menor de uso livre. */
export function starterOf<T extends { name: string; size: number }>(list: T[], vramGb: number, ramGb: number): T | undefined {
  const free = list.filter(m => !RESTRICTED.includes(m.name))
  return (vramGb && vramGb <= SMALL_CARD ? SMALL_STARTERS : STARTERS).map(n => free.find(m => m.name === n)).find(m => m && fitOf(m.size, vramGb, ramGb)?.level === 'ok') ?? [...free].sort((a, b) => a.size - b.size)[0]
}
