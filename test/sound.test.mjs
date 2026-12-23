import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { heardShare, lipScore, loudness, mouths } from '../src/engine/lips.mjs'
import { audioType, lyricsText, musicPrompt, tempoOf } from '../src/engine/music.mjs'
import { SPEAK_DELAY, SPEAK_SECONDS, SPEAK_SIZES, speakPrompt, speakText } from '../src/engine/speak.mjs'
import { filterEntries } from '../src/renderer/search.ts'
import { kindOf, rangeOf } from '../src/engine/library.mjs'

const read = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'))
const info = read('sound-catalog.json')
const [ia2v, ace] = [read('comfy/video_ltx2_3_ia2v.json'), read('comfy/audio_ace_step_1_5_split.json')]
const byType = (prompt, t) => Object.entries(prompt).filter(([, n]) => n.class_type === t)
const whole = prompt => {
  for (const [id, n] of Object.entries(prompt)) for (const v of Object.values(n.inputs)) if (Array.isArray(v) && typeof v[1] === 'number' && typeof v[0] === 'string') assert.ok(prompt[v[0]], `${id} lê ${v[0]}`)
}
const talk = (p = {}) => speakPrompt(structuredClone(ia2v), info, { prompt: 'x', image: 'a.png', audio: 'b.mp3', seconds: 5, seed: 7, ...p })

test('fala: o pedido usa a foto, o áudio e o trecho da pessoa, sem o modelo que reescreve', () => {
  const { prompt, seconds } = talk({ start: 12.5, seconds: 5, prompt: 'She says it' })
  whole(prompt)
  assert.equal(byType(prompt, 'LoadImage')[0][1].inputs.image, 'a.png')
  assert.equal(byType(prompt, 'LoadAudio')[0][1].inputs.audio, 'b.mp3')
  assert.equal(byType(prompt, 'TextGenerateLTX2Prompt').length, 0)
  assert.equal(seconds, 5)
  const cut = byType(prompt, 'TrimAudioDuration').find(([id]) => id !== 'speak_cut')
  assert.equal(cut[1].inputs.start_index, 12.5)
  // O texto que chega ao modelo é o da pessoa.
  const texts = byType(prompt, 'CLIPTextEncode').map(([, n]) => (Array.isArray(n.inputs.text) ? prompt[n.inputs.text[0]].inputs.value : n.inputs.text))
  assert.ok(texts.includes('She says it'))
  for (const [, n] of byType(prompt, 'RandomNoise')) assert.equal(n.inputs.noise_seed, 7)
})
test('fala: o vídeo sai com o áudio original no lugar, e só o do modelo atrasa', () => {
  const { prompt } = talk()
  const [cutId] = byType(prompt, 'TrimAudioDuration').find(([id]) => id !== 'speak_cut')
  assert.deepEqual(byType(prompt, 'CreateVideo')[0][1].inputs.audio, [cutId, 0])
  assert.deepEqual(byType(prompt, 'LTXVAudioVAEEncode')[0][1].inputs.audio, ['speak_cut', 0])
  assert.equal(prompt.speak_quiet.inputs.duration, SPEAK_DELAY)
  assert.equal(prompt.speak_late.inputs.direction, 'before')
  const none = talk({ delay: 0 }).prompt
  assert.equal(none.speak_cut, undefined)
  assert.deepEqual(byType(none, 'LTXVAudioVAEEncode')[0][1].inputs.audio, [byType(none, 'TrimAudioDuration')[0][0], 0])
})
test('fala: tamanhos múltiplos de 64 e quadros de 8 em 8 (mais 1), dentro do teto', () => {
  for (const f of Object.values(SPEAK_SIZES)) for (const [w, h] of Object.values(f)) assert.ok(w % 64 === 0 && h % 64 === 0)
  for (const seconds of [0.2, 1, 2.5, 3.3, 9.99, 400]) {
    const got = talk({ seconds })
    const length = byType(got.prompt, 'EmptyLTXVLatentVideo')[0][1].inputs.length
    assert.equal((length - 1) % 8, 0)
    assert.equal(got.seconds, (length - 1) / 24)
    assert.ok(got.seconds >= 1 && got.seconds <= SPEAK_SECONDS)
  }
  const wide = talk({ format: '16:9', quality: 'draft' })
  assert.deepEqual([wide.width, wide.height], SPEAK_SIZES['16:9'].draft)
  assert.deepEqual([talk({ format: 'x' }).width], [1280], 'formato desconhecido não quebra')
})
test('fala: fluxo sem um nó é recusado com o nome dele', () => {
  const broken = JSON.parse(JSON.stringify(ia2v).replaceAll('"TrimAudioDuration"', '"AudioConcat"'))
  assert.throws(() => speakPrompt(broken, info, { prompt: 'x', image: 'a', audio: 'b', seconds: 3, seed: 1 }))
})
test('fala: a cena da pessoa vem antes, com ponto', () => {
  assert.match(speakText('a small stage'), /^a small stage\. The person speaks/)
  assert.match(speakText(''), /^The person speaks/)
})

test('música: estilo, letra, duração e língua chegam ao modelo e ao latente', () => {
  const { prompt, seconds } = musicPrompt(structuredClone(ace), info, { style: 'samba', lyrics: 'Oi\r\nmundo', seconds: 45, bpm: 999, key: 'A minor', language: 'pt', seed: 9 })
  whole(prompt)
  const text = byType(prompt, 'TextEncodeAceStepAudio1.5')[0][1].inputs
  assert.deepEqual([text.tags, text.lyrics, text.duration, text.bpm, text.keyscale, text.language, text.seed], ['samba', '[Verse]\nOi\nmundo', 45, 220, 'A minor', 'pt', 9])
  assert.equal(byType(prompt, 'EmptyAceStep1.5LatentAudio')[0][1].inputs.seconds, 45)
  assert.equal(seconds, 45)
})
test('música: sem letra é instrumental; tom e língua inválidos não passam', () => {
  const { prompt } = musicPrompt(structuredClone(ace), info, { style: 'x', seconds: 5000, key: 'Z major; drop', language: 'klingon', seed: 1 })
  const text = byType(prompt, 'TextEncodeAceStepAudio1.5')[0][1].inputs
  assert.equal(text.lyrics, '[Instrumental]')
  assert.equal(text.language, 'unknown')
  assert.ok(info['TextEncodeAceStepAudio1.5'].input.required.keyscale[1]?.options?.includes(text.keyscale) ?? true)
  assert.equal(text.keyscale, 'G major')
  assert.equal(text.duration, 240)
})
test('andamento: o escrito, o do gênero ou o do meio', () => {
  assert.deepEqual(['calm bossa nova', 'house, 118 BPM', 'something else', 'sad piano ballad', 'techno'].map(tempoOf), [74, 118, 104, 74, 126])
})
test('letra com seções fica como foi escrita', () => assert.equal(lyricsText('[Chorus]\nLa la'), '[Chorus]\nLa la'))
test('áudio é reconhecido pelo começo do arquivo, não pelo nome', () => {
  const b = (s, at = 0) => Uint8Array.from([...Array(at).fill(0), ...Buffer.from(s, 'latin1'), 0, 0, 0, 0])
  assert.equal(audioType(b('RIFF\0\0\0\0WAVE')), 'wav')
  assert.equal(audioType(b('ID3')), 'mp3')
  assert.equal(audioType(Uint8Array.from([0xff, 0xfb, 0x90, 0])), 'mp3')
  assert.equal(audioType(b('fLaC')), 'flac')
  assert.equal(audioType(b('OggS')), 'ogg')
  assert.equal(audioType(b('ftypM4A ', 4)), 'm4a')
  for (const x of [b('RIFF\0\0\0\0WEBP'), Uint8Array.from([0xff, 0xd8, 0xff]), b('MZ'), new Uint8Array(0)]) assert.equal(audioType(x), null)
})

/** Um .wav de 16 bits com volume alto onde on(t). */
const wav = (seconds, on, rate = 8000) => {
  const n = seconds * rate
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0, 'latin1'), b.writeUInt32LE(36 + n * 2, 4), b.write('WAVEfmt ', 8, 'latin1')
  b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22), b.writeUInt32LE(rate, 24), b.writeUInt32LE(rate * 2, 28), b.writeUInt16LE(2, 32), b.writeUInt16LE(16, 34)
  b.write('data', 36, 'latin1'), b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(on(i / rate) ? Math.round(12000 * Math.sin(i)) : 0, 44 + i * 2)
  return b
}
const face = open => {
  const k = Array(70 * 3).fill(0)
  const put = (i, x, y) => ((k[i * 3] = x), (k[i * 3 + 1] = y), (k[i * 3 + 2] = 1))
  put(27, 50, 0), put(8, 50, 100), put(62, 50, 70), put(66, 50, 70 + open)
  return { people: [{ face_keypoints_2d: k }] }
}
test('sincronia: a boca que segue o som passa, a parada e a de outra fala não', () => {
  // Sílabas e pausas irregulares: fala que se repete casaria também fora do lugar.
  const parts = [[0.3, 0.7], [0.9, 1.6], [2.3, 2.5], [2.9, 3.8], [4.1, 4.3], [5.2, 5.5], [5.7, 6.7], [7.4, 7.6]]
  const talkAt = t => parts.some(([a, b]) => t >= a && t < b)
  const loud = loudness(wav(8, talkAt), 24)
  assert.equal(loud.length, 192)
  const good = lipScore(loud.map((_, i) => face(talkAt(i / 24) ? 12 : 1)), loud)
  assert.ok(good.match > 0.6 && Math.abs(good.lag) <= 1 && good.match > good.shifted + 0.4, JSON.stringify(good))
  assert.ok(good.talking > good.silent)
  const late = lipScore(loud.map((_, i) => face(talkAt((i - 5) / 24) ? 12 : 1)), loud)
  assert.ok(Math.abs(late.lag - 5) <= 1, `atraso ${late.lag}`)
  assert.equal(lipScore(loud.map(() => face(3)), loud).match, 0)
  assert.deepEqual(mouths([{ people: [] }, {}, face(10)]), [null, null, 0.1])
})
test('histórico: áudio tem filtro e pasta próprios, e não entra como imagem', () => {
  const list = [{ at: Date.now() }, { at: Date.now(), kind: 'video', tool: 'speak' }, { at: Date.now(), kind: 'audio' }]
  assert.deepEqual(filterEntries(list, 'audio', 'all'), [list[2]])
  assert.deepEqual(filterEntries(list, 'image', 'all'), [list[0]])
  assert.deepEqual(filterEntries(list, 'edited', 'all'), [])
  assert.equal(kindOf({ file: 'a.mp3', kind: 'audio' }), 'audio')
})
test('pedaço de arquivo: começo, fim, meio e pedidos que não servem', () => {
  assert.deepEqual(rangeOf('bytes=0-', 100), { start: 0, end: 99 })
  assert.deepEqual(rangeOf('bytes=10-19', 100), { start: 10, end: 19 })
  assert.deepEqual(rangeOf('bytes=-5', 100), { start: 95, end: 99 })
  assert.deepEqual(rangeOf('bytes=90-500', 100), { start: 90, end: 99 })
  for (const h of [null, '', 'bytes=-', 'bytes=100-', 'bytes=9-3', 'bytes=0-1,5-6', 'x']) assert.equal(rangeOf(h, 100), null)
  assert.equal(rangeOf('bytes=0-', 0), null)
})

test('a letra ouvida conta só o que aparece na ordem, sem acento nem seção', () => {
  assert.equal(heardShare('[Verse]\nO café esfria', 'o cafe esfria na mesa'), 1)
  assert.equal(heardShare('um dois três quatro', 'quatro três dois um'), 0.25)
  assert.equal(heardShare('[Verse]\num dois', 'NONE'), 0)
  assert.equal(heardShare('', 'qualquer coisa'), 0)
  assert.equal(heardShare('夜の街', '夜の街を歩いて'), 1)
})
