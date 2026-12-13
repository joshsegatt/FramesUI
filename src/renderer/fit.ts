// Cabe na placa? Download inteiro (modelo, texto e VAE) contra a memória da placa e do PC, os dois lidos do motor e do sistema.
// Usado no seletor de modelo, na galeria de fluxos prontos, no Modo App e na página Modelos.

export type Fit = { level: 'ok' | 'slow' | 'no'; short: string; text: string }

export const gbs = (bytes: number) => `${(bytes / 2 ** 30).toFixed(1).replace('.', ',')} GB`
/** Tamanho de arquivo: MB abaixo de 1 GB (um VAE de 300 MB não vira "0,3 GB" nem um arquivo pequeno "0,0 GB"). */
export const size = (bytes: number) => (bytes < 2 ** 30 ? `${Math.max(1, Math.round(bytes / 2 ** 20))} MB` : gbs(bytes))

/** Nome de arquivo de modelo para gente: sem extensão, sem sublinhados, cada palavra com maiúscula. O mesmo na legenda, no painel e em Modelos.
 * A subpasta fica ("SDXL/Base"): dois arquivos de mesmo nome em pastas diferentes não podem virar o mesmo nome. */
export const modelName = (file: string) =>
  file
    .replace(/\.(safetensors|ckpt|gguf|pth?|bin)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/(^|\s)(\S)/g, (_, sp: string, c: string) => sp + c.toUpperCase())

/**
 * O motor carrega uma parte por vez (texto, modelo, montagem) e passa o modelo em pedaços pela placa, então o download pode
 * ser maior que ela. Medido com a RX 9070 limitada a 8 GB: Z-Image (11,3 GB) e Wan 2.2 5B (16,9 GB, 2,1 vezes a placa)
 * amostram quase na velocidade dos 16 GB. O que pesa é caber na memória do PC: acima de 3/4 dela, sobra pouco para o Windows.
 * Enquanto placa e PC somados dão conta, roda devagar: LTX 2.3 (44 GB) em 16 + 32 GB faz 3 s de vídeo em 80 s.
 */
export function fitOf(bytes: number, vramGb: number, ramGb: number): Fit | null {
  if (!vramGb || !bytes) return null
  const need = bytes / 2 ** 30
  if (need <= vramGb) return { level: 'ok', short: 'Cabe na placa', text: `Cabe na placa de ${vramGb} GB` }
  if (need <= vramGb * 2.2 && need <= ramGb * 0.75) return { level: 'ok', short: 'Cabe na placa', text: `Cabe na placa de ${vramGb} GB: o motor carrega uma parte por vez` }
  if (need <= vramGb + ramGb) return { level: 'slow', short: 'Fica lento', text: `Fica lento: grande para a placa de ${vramGb} GB e os ${ramGb} GB do PC` }
  return { level: 'no', short: 'Não cabe', text: `Não cabe: pede ${gbs(bytes)}, a placa tem ${vramGb} GB e o PC ${ramGb} GB` }
}
