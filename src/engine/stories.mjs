// @ts-check
// Histórias prontas do Drama curto (2026-12-27): dez, escritas para o FramesUI, sem copiar obra nem catálogo de ninguém. Escolher uma
// só preenche o campo da ideia, no idioma da pessoa, com quem está em cena e os quatro momentos com os segundos de cada um; dali em
// diante é texto dela, para mudar como quiser. O roteiro lê os momentos em directorPrompt (director.mjs, MOMENTS), que vale para
// qualquer ideia escrita assim.
// História nova: no máximo 3 pessoas, 1 ou 2 lugares, duas pessoas por plano, e nada que precise ser lido na tela (carta, mensagem,
// crachá): os modelos entortam letra. Quem aparece não ganha nome, para o roteiro dar um do idioma da pessoa.
import { msg, num, tr } from '../i18n.mjs'
import { fitShots } from './studios.mjs'

/** @typedef {{ key: string, beats: number[], name: string, text: string }} Story */

/** Os quatro momentos, na ordem. */
export const BEATS = [msg('Hook'), msg('Rise'), msg('Turn'), msg('Ending')]
/** beats: os segundos de cada momento (a soma é a duração sugerida). text: uma linha com quem está em cena e uma por momento. @type {Story[]} */
export const STORIES = [
  {
    key: 'mop',
    beats: [5, 5, 5, 5],
    name: msg('The Wet Floor'),
    text: msg(
      'A cleaner and the arrogant new director of a luxury hotel, in the lobby at night.\nThe director pours his coffee on the floor she has just mopped and tells her to clean it again.\nShe kneels without a word, and he says people like her are easy to replace.\nThe old owner of the hotel stops behind him and calls the cleaner his daughter.\nShe stands up, puts the mop in the hands of the director and tells him to start with the coffee.',
    ),
  },
  {
    key: 'dress',
    beats: [5, 5, 5, 5],
    name: msg('The Same Dress'),
    text: msg(
      'A bride, her groom and a stranger, at the altar of a small stone chapel.\nThe bride freezes: a woman in the front row is wearing the very same wedding dress.\nThe groom begs her to go on and swears he has never seen that woman.\nThe stranger raises her hand and shows the same ring the bride has on.\nThe bride drops her bouquet and asks the groom which of the two he is married to.',
    ),
  },
  {
    key: 'wall',
    beats: [6, 8, 8, 8],
    name: msg('Behind the Wall'),
    text: msg(
      'A sister and a brother, in the kitchen of the family house, the night before it is sold.\nShe finds him breaking the kitchen wall with a hammer.\nHe says their father hid something there, and accuses her of only wanting the money.\nBehind the bricks there is just a small wooden horse, the toy she lost as a little girl.\nHe sits down on the floor and admits it was never about the money: he does not want to lose the house.',
    ),
  },
  {
    key: 'table',
    beats: [4, 4, 4, 3],
    name: msg('Table for Two'),
    text: msg(
      'A young waiter and an elderly woman who has dinner alone every night, in a quiet restaurant.\nThe waiter reaches for the second plate, and the woman holds his wrist.\nShe says her husband is only late, he always comes at nine.\nThe waiter knows he died years ago, and sits down in the empty chair.\nShe smiles, calls him by the name of her husband, and he answers.',
    ),
  },
  {
    key: 'interview',
    beats: [4, 5, 6, 5],
    name: msg('Ten Minutes Late'),
    text: msg(
      'A job candidate soaked by the rain and a cold interviewer, in an office on a high floor.\nHe arrives out of breath, and she tells him the interview is over.\nHe says he stopped to help an old man who fell in the street, and she does not believe a word.\nHer phone rings: her father fell in the street, and a stranger saved his life.\nShe looks at the mud on the hands of the candidate and asks him what color the coat of that man was.',
    ),
  },
  {
    key: 'cake',
    beats: [6, 8, 8, 8],
    name: msg('The Cake Nobody Orders'),
    text: msg(
      'The owner of a small bakery and a young man, at closing time.\nHe asks for a cake that has not been made there for twenty years.\nShe asks who told him about that cake, and he looks away.\nHe puts half of a silver medal on the counter, and she takes the other half from the chain on her neck.\nShe reaches for his face, he steps back and asks why she left him.',
    ),
  },
  {
    key: 'soup',
    beats: [4, 4, 4, 3],
    name: msg('The Secret Ingredient'),
    text: msg(
      'Two rival chefs, a woman and a man who were once partners, in the kitchen of a famous restaurant after closing.\nShe tastes his new soup and drops the spoon: it is the recipe of her grandmother.\nHe laughs and swears he created it alone.\nShe says out loud the ingredient that only her family knows, and his smile disappears.\nHe lowers his voice and tells her that her grandmother is alive.',
    ),
  },
  {
    key: 'elevator',
    beats: [5, 5, 5, 5],
    name: msg('Between Floors'),
    text: msg(
      'A woman and a stranger, alone in the elevator of an office building, late at night.\nThe elevator stops with a jolt, the light flickers, and she grabs the rail.\nHe tells her to stay calm, and calls her by her name.\nShe never told him her name, and sees that he is holding her house keys.\nHe whispers that he took them from the man who is waiting for her downstairs.',
    ),
  },
  {
    key: 'toast',
    beats: [5, 5, 5, 5],
    name: msg('A Toast to You'),
    text: msg(
      'Two best friends who work together, in an empty meeting room after a party.\nOne celebrates her promotion with a glass in her hand, and the other does not raise hers.\nThe friend says that the project that won the promotion was hers.\nThe promoted one smiles and admits she knew it from the first day.\nThe friend puts her glass down and shows the phone in her pocket: it has recorded everything.',
    ),
  },
  {
    key: 'fog',
    beats: [6, 8, 8, 8],
    name: msg('Back from the Fog'),
    text: msg(
      'A fisherman, his wife and his brother, on the wooden pier in front of their house, at dawn.\nThe fisherman walks out of the fog, five years after his boat was lost.\nHis wife does not hug him: she steps back and asks where he was.\nHis brother comes out of the house and puts a hand on her shoulder, and the fisherman understands.\nThe fisherman looks at his brother and says that the boat did not sink by accident.',
    ),
  },
]

/** A duração sugerida. @param {Story} s */
export const storySeconds = s => s.beats.reduce((a, b) => a + b, 0)
/** Quem está em cena, na primeira linha, e os momentos, nas outras. @param {Story} s */
export const storyLines = s => tr(s.text).split('\n')
/** A história como vai para o campo da ideia, com os momentos somando a duração do filme. @param {Story} s @param {number} seconds */
export function storyText(s, seconds) {
  const [who, ...lines] = storyLines(s)
  let at = 0
  return [who, ...fitShots(s.beats.map(b => ({ seconds: b })), seconds, 2, seconds).map((b, i) => tr('{0}–{1} s · {2}: {3}', num(at), num((at += b.seconds)), tr(BEATS[i]), lines[i]))].join('\n')
}
