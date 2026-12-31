import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { shShim } from '../src/cli/args.mjs'
import { diskOf, linuxGpus, torchArgs, uvPackage } from '../src/engine/install.mjs'
import { pipeName } from '../src/mcp/link.mjs'
import { sitePackages, torchIsCpu } from '../src/engine/run.mjs'

test('Linux: placas pelo nvidia-smi, pelo rocminfo (só Radeon) e pelo lspci, sem repetir', () => {
  assert.deepEqual(linuxGpus('NVIDIA GeForce RTX 5070 Ti\n', '', ''), ['NVIDIA GeForce RTX 5070 Ti'])
  const rocm = '  Marketing Name:          AMD Ryzen 9 7950X 16-Core Processor\n  Marketing Name:          AMD Radeon RX 9070\n'
  assert.deepEqual(linuxGpus('', rocm, ''), ['AMD Radeon RX 9070'])
  const lspci = [
    '00:02.0 "VGA compatible controller" "Intel Corporation" "Raptor Lake-S GT1 [UHD Graphics 770]" -r04 "" ""',
    '03:00.0 "VGA compatible controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 48 [Radeon RX 9070/9070 XT/9070 GRE]" -rc0 "" ""',
    '03:00.1 "Audio device" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 48 HDMI/DP Audio Controller" "" ""',
  ].join('\n')
  const got = linuxGpus('', '', lspci)
  assert.equal(got.length, 2, 'só as placas de vídeo, sem o áudio HDMI')
  assert.match(got[1], /Radeon RX 9070/)
  // O nome do lspci casa com a tabela da AMD: a mesma placa que o Windows chama de "AMD Radeon RX 9070".
  assert.ok(torchArgs(got, 'linux').includes('https://download.pytorch.org/whl/rocm7.2'))
  assert.deepEqual(linuxGpus('', '', ''), [])
})

const TORCH = torchArgs([], 'win32')
test('PyTorch por sistema: AMD no Linux usa o ROCm oficial; Windows e NVIDIA como antes', () => {
  assert.deepEqual(torchArgs(['AMD Radeon RX 9070'], 'linux'), [...TORCH, '--index-url', 'https://download.pytorch.org/whl/rocm7.2'])
  assert.ok(torchArgs(['AMD Radeon RX 9070'], 'win32').some(a => a.includes('rocm10')))
  assert.ok(torchArgs(['NVIDIA GeForce RTX 5070 Ti'], 'linux').includes('https://download.pytorch.org/whl/cu130'))
  assert.deepEqual(torchArgs(['NVIDIA GeForce RTX 5070 Ti'], 'linux'), torchArgs(['NVIDIA GeForce RTX 5070 Ti'], 'win32'))
  // Sem placa: o PyTorch do processador (no Linux o padrão do PyPI é o da NVIDIA, que nem liga sem o driver).
  assert.deepEqual(torchArgs(['Microsoft Corporation Basic Render Driver'], 'linux'), [...TORCH, '--index-url', 'https://download.pytorch.org/whl/cpu'])
})

test('espaço livre: a raiz do disco no Windows; no Linux, a pasta mais perto que já existe', () => {
  assert.equal(diskOf('D:\\Frames', 'win32'), path.parse(path.resolve('D:\\Frames')).root)
  const base = mkdtempSync(path.join(os.tmpdir(), 'frames-disk-'))
  try {
    assert.equal(diskOf(path.join(base, 'Frames', 'ainda', 'nao'), 'linux'), base)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('uv e socket por sistema', () => {
  assert.match(uvPackage('win32').url, /uv-x86_64-pc-windows-msvc\.zip$/)
  assert.match(uvPackage('linux').url, /uv-x86_64-unknown-linux-gnu\.tar\.gz$/)
  assert.match(uvPackage('win32').sha256, /^[0-9a-f]{64}$/)
  assert.match(uvPackage('linux').sha256, /^[0-9a-f]{64}$/)
  assert.match(pipeName('C:/x/frames', 'win32'), /^\\\\\.\\pipe\\framesui-mcp-[0-9a-f]{16}$/)
  assert.match(pipeName('/home/x/.config/frames', 'linux'), /framesui-mcp-[0-9a-f]{16}\.sock$/)
  assert.notEqual(pipeName('/home/a/.config/frames', 'linux'), pipeName('/home/b/.config/frames', 'linux'), 'um socket por perfil')
})

test('comando framesui do Linux: script do sh com as aspas certas', () => {
  const sh = shShim({ exe: '/opt/FramesUI/framesui', script: "/home/jo'se/cli/main.mjs", dir: '/home/x/.config/frames', appPath: '/src/app' })
  assert.ok(sh.startsWith('#!/bin/sh\n'))
  assert.match(sh, /ELECTRON_RUN_AS_NODE=1 FRAMES_MCP_DIR='\/home\/x\/\.config\/frames' FRAMES_MCP_APP='\/src\/app' exec '\/opt\/FramesUI\/framesui' '\/home\/jo'\\''se\/cli\/main\.mjs' "\$@"/)
})

test('PyTorch do processador liga o motor com --cpu; com CUDA ou ROCm, não', () => {
  const cpu = "cuda: Optional[str] = None\nhip: Optional[str] = None\nxpu: Optional[str] = None\n"
  assert.equal(torchIsCpu(cpu), true)
  assert.equal(torchIsCpu("cuda: Optional[str] = '13.0'\nhip: Optional[str] = None\nxpu: Optional[str] = None\n"), false)
  assert.equal(torchIsCpu("cuda: Optional[str] = None\nhip: Optional[str] = '7.15.26333'\nxpu: Optional[str] = None\n"), false)
})

test('bibliotecas do motor: lib/python3.x no Linux e Lib no Windows; vazio antes de instalar', () => {
  const engine = mkdtempSync(path.join(os.tmpdir(), 'frames-site-'))
  try {
    assert.deepEqual(sitePackages(engine, 'linux'), [])
    assert.deepEqual(sitePackages(engine, 'win32'), [])
    const linux = path.join(engine, '.venv', 'lib', 'python3.13', 'site-packages')
    mkdirSync(linux, { recursive: true })
    assert.deepEqual(sitePackages(engine, 'linux'), [linux])
    const win = path.join(engine, '.venv', 'Lib', 'site-packages')
    mkdirSync(win, { recursive: true })
    assert.deepEqual(sitePackages(engine, 'win32'), [win])
  } finally {
    rmSync(engine, { recursive: true, force: true })
  }
})
