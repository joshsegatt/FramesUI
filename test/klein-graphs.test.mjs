import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { editPlan, editPrompt } from '../src/engine/edit.mjs'
import { expandPlan, expandPrompt } from '../src/engine/expand.mjs'
import { referencePrompt } from '../src/engine/reference.mjs'
import { relightPrompt } from '../src/engine/relight.mjs'

// O pedido de cada ferramenta do FLUX.2 Klein, gravado antes de a montagem virar uma só (kleinBase/kleinSample em edit.mjs):
// a mudança de organização não pode mudar nada do que vai ao motor. O do Expandir foi regravado em 2026-12-26 (borda espelhada).
const enc = 'qwen_3_4b_fp8_mixed.safetensors'
const W = 1344
const H = 768
const data = new Uint8Array(W * H)
for (let y = 200; y < 290; y++) data.fill(255, y * W + 300, y * W + 420)
const paint = { data, width: W, height: H }

export const KLEIN_CASES = {
  editWhole: () => editPrompt({ image: 'a.png', mask: null, room: null, encoder: enc, text: 'make the cup red', seed: 7, plan: editPlan(W, H, null) }),
  editPainted: () => editPrompt({ image: 'a.png', mask: 'm.png', room: 'r.png', encoder: enc, text: 'remove the bike', seed: 8, plan: editPlan(W, H, paint) }),
  expand: () => expandPrompt({ image: 'a.png', encoder: enc, text: 'a wider beach', seed: 9, plan: expandPlan(1024, 1024, '16:9') }),
  reference: () =>
    referencePrompt({ refs: [{ image: 'p.png', kind: 'character', width: 800, height: 1000 }, { image: 's.png', kind: 'style', width: 1024, height: 1024 }], encoder: enc, text: 'at the beach', seed: 10, width: 1024, height: 1280 }),
  relight: () => relightPrompt({ image: 'a.png', encoder: enc, light: 'studio', text: '', seed: 11, width: W, height: H }),
}

const golden = JSON.parse(readFileSync(new URL('./fixtures/klein-graphs.json', import.meta.url), 'utf8'))

for (const [name, make] of Object.entries(KLEIN_CASES)) {
  test(`pedido do Klein igual ao de antes: ${name}`, () => assert.deepEqual(JSON.parse(JSON.stringify(make())), golden[name]))
}
