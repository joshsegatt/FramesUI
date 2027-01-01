// @ts-check
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { keepNumbers, nextName } from '../src/engine/names.mjs'

test('o número de um resultado apagado não volta: o filme que ainda o cita não mostra a imagem de outro', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'frames-names-'))
  const make = (/** @type {string} */ f) => writeFileSync(path.join(dir, f), 'x')
  const bin = (/** @type {string[]} */ ...files) => {
    keepNumbers(dir, files)
    for (const f of files) rmSync(path.join(dir, f))
  }
  try {
    assert.equal(nextName(dir, 'Frames_director', 'png'), 'Frames_director_00001_.png')
    for (const f of ['Frames_director_00001_.png', 'Frames_director_00002_.png', 'Frames_director_00003_.png', 'Frames_00009_.png', 'Frames_loop_00001.gif']) make(f)
    bin('Frames_director_00002_.png')
    // O 3 era de passagem (o app o apaga sem passar por aqui): o 2 apagado continua sem voltar.
    rmSync(path.join(dir, 'Frames_director_00003_.png'))
    assert.equal(nextName(dir, 'Frames_director', 'png'), 'Frames_director_00003_.png')
    make('Frames_director_00003_.png')
    bin('Frames_director_00003_.png', 'Frames_director_00001_.png', 'Frames_loop_00001.gif')
    assert.equal(nextName(dir, 'Frames_director', 'png'), 'Frames_director_00004_.png')
    assert.equal(nextName(dir, 'Frames_loop', 'gif'), 'Frames_loop_00002_.gif')
    assert.equal(nextName(dir, 'Frames', 'png'), 'Frames_00010_.png')
    make('Frames_director_00004_.png')
    bin('Frames_director_00004_.png')
    assert.deepEqual(readdirSync(dir).filter(f => f.startsWith('Frames_director')), ['Frames_director_00004_.last'], 'um por prefixo')
    keepNumbers(dir, ['minha foto.png', 'time_1.avif'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
