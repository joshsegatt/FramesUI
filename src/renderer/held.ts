// Os arquivos de partida que a tela ainda usa e que não estão em documento nenhum: as abas do Fluxo, o que foi escolhido nas páginas e os
// filmes que ainda não chegaram ao disco. Apagar um resultado não pode levá-los.
import { usedIn } from '../engine/inputs.mjs'
import { shelf, workNow } from './film'
import { keptValues } from './kept'
import { soundWork } from './Sound'

/** more: o que está no estado do App (a foto da aba Imagem, da Vídeo, das Referências...). */
export const heldInputs = (more: unknown) => [...new Set([...usedIn(Object.values(localStorage)), ...usedIn([keptValues(), [...shelf.values()], workNow().doc, soundWork(), more])])]
