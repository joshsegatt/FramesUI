// Os estilos da aba Imagem.
import analogico from './assets/styles/analogico.jpg'
import anime from './assets/styles/anime.jpg'
import cinema from './assets/styles/cinema.jpg'
import editorial from './assets/styles/editorial.jpg'
import mono from './assets/styles/mono.jpg'
import produto from './assets/styles/produto.jpg'
import { msg } from '../i18n.mjs'

// key fica como nasceu, em português: está guardada no histórico de cada resultado.
// Atalhos de estilo: acrescentam termos ao prompt na hora de gerar. As imagens foram geradas pelo motor (assets/styles/origem.json).
export const STYLES = [
  { key: 'Editorial', label: msg('Editorial'), hint: msg('Soft directional light, medium format'), img: editorial, add: 'editorial fashion photography, soft directional light, medium format, natural skin texture', example: 'portrait of a woman with short platinum hair and freckles against an olive green wall' },
  { key: 'Cinema', label: msg('Cinema'), hint: msg('Anamorphic lens, film grain'), img: cinema, add: 'cinematic film still, anamorphic lens, dramatic lighting, shallow depth of field, film grain', example: 'a vintage silver coupe on a winding coastal road at sunset' },
  { key: 'Produto de estúdio', label: msg('Product'), hint: msg('Studio light, sharp focus'), img: produto, add: 'high-end product photography, studio lighting, clean background, sharp focus', example: 'an amber perfume bottle with a gold cap on a travertine ledge in hard sunlight' },
  { key: 'Analógico', label: msg('Analog'), hint: msg('35 mm film, grain and halation'), img: analogico, add: 'shot on 35mm analog film, Kodak Portra, film grain, halation, natural colors', example: 'a man in a long coat walking down a rainy Tokyo street at night' },
  { key: 'Anime', label: msg('Anime'), hint: msg('Hand-painted, cel shading'), img: anime, add: 'anime film still, hand-painted background, cel shading, vibrant colors', example: 'a girl with an orange scarf in the wind under a blue summer sky' },
  { key: 'Monocromático', label: msg('Monochrome'), hint: msg('Black and white, high contrast'), img: mono, add: 'black and white photography, high contrast, dramatic side light, fine grain', example: 'close portrait of an old fisherman with a white beard on a boat at sea' },
]

// Estilos de antes do desenho de 2026-12-16: guardados no histórico de resultados antigos (key). Não aparecem para escolher; o nome é a própria key.
export const OLD_STYLES = [
  { key: 'Foto realista', add: 'photorealistic, natural light, 50mm photo, high detail' },
  { key: 'Cinemático', add: 'cinematic still, dramatic lighting, shallow depth of field, film grain' },
  { key: 'Produto', add: 'studio product photo, clean background, softbox lighting, sharp focus' },
  { key: 'Retrato', add: 'portrait photo, 85mm lens, soft light, detailed skin' },
  { key: 'Arquitetura', add: 'architectural photography, wide angle, golden hour' },
  { key: 'Ilustração', add: 'digital illustration, clean lines, vibrant colors' },
].map(s => ({ ...s, label: s.key, hint: '', img: '', example: '' }))
