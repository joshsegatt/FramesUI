<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { withBase } from 'vitepress'

const DOWNLOAD = 'https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI-Setup.exe'
const SCENES = ['deserto', 'seda', 'baleia', 'chuva']
const now = ref(0)
const still = ref(true)
onMounted(() => (still.value = matchMedia('(prefers-reduced-motion: reduce)').matches))
const film = ref<HTMLVideoElement>()
const paused = ref(false)
const toggle = () => (film.value?.paused ? film.value.play() : film.value?.pause())
const next = () => (now.value = (now.value + 1) % SCENES.length)

const PATHS = [
  ['Install', 'install', 'What you need, and what happens the first time it opens'],
  ['Your first image', 'first-image', 'From an empty field to a picture'],
  ['Edit', 'edit', 'Say what to change, with or without painting the place'],
  ['What runs on your card', 'your-card', 'How to read the labels, and what to do with 6 to 12 GB'],
  ['Open a ComfyUI workflow', 'comfyui-workflows', 'Bring the .json or the .png you already have'],
  ['Troubleshooting', 'troubleshooting', 'Each message the app can show, and the way out'],
]
</script>

<template>
  <main class="home">
    <section class="opening">
      <Transition name="cut">
        <video v-if="!still" :key="now" ref="film" :src="withBase(`/media/${SCENES[now]}.mp4`)" :poster="withBase(`/media/${SCENES[now]}.jpg`)" autoplay muted playsinline aria-hidden="true" @ended="next" @play="paused = false" @pause="paused = !film?.ended" />
        <img v-else :src="withBase('/media/deserto.jpg')" alt="" />
      </Transition>
      <div class="opening-text">
        <h1>AI images and video, on&nbsp;your own computer.</h1>
        <p>No cloud, no subscription, no server queue. Your graphics card does the work, and what you make never leaves the PC.</p>
        <div class="actions">
          <a class="go" :href="DOWNLOAD">Download for Windows</a>
          <a class="more" :href="withBase('/guide/install')">Read the docs</a>
        </div>
      </div>
      <p class="opening-note">
        <span>Every scene here was made in FramesUI, with Z-Image and LTX 2.3.</span>
        <button v-if="!still" type="button" @click="toggle">{{ paused ? 'Play' : 'Pause' }}</button>
      </p>
    </section>

    <section class="show">
      <div>
        <h2>Write it. Watch it appear.</h2>
        <p>Describe the picture, in your own language if you like, and click Generate. The stages on screen come from the engine: you always know what it is doing.</p>
        <a :href="withBase('/guide/first-image')">Make your first image</a>
      </div>
      <Clip src="/media/en/generate.mp4" poster="/media/en/result.jpg" label="Recorded in the app, in real time, on an RTX 5070 Ti." />
    </section>

    <section class="show flip">
      <div>
        <h2>Change one thing. Keep the rest.</h2>
        <p>Paint a place, or just say it: remove the bicycle, make the jacket red, write something on the sign. Outside the change, the pixels are the ones you had.</p>
        <a :href="withBase('/guide/edit')">How Edit works</a>
      </div>
      <Clip src="/media/en/edit.mp4" poster="/media/en/edited.jpg" label="Recorded in the app, in real time, on an RTX 5070 Ti." />
    </section>

    <section class="card">
      <h2>Made for the card you have</h2>
      <dl>
        <div><dt>Cards</dt><dd>NVIDIA GeForce RTX or GTX, and AMD Radeon RX 7000 or 9000</dd></div>
        <div><dt>System</dt><dd>Windows 10 or 11, 64-bit</dd></div>
        <div><dt>Disk</dt><dd>About 25 GB free to start: the engine and one model</dd></div>
        <div><dt>Tested on</dt><dd>AMD Radeon RX 9070 and NVIDIA GeForce RTX 5070 Ti, both with 16 GB</dd></div>
        <div><dt>Price</dt><dd>Free and open source, GPL-3.0</dd></div>
      </dl>
    </section>

    <section class="paths">
      <h2>Where to go next</h2>
      <ul>
        <li v-for="[title, link, text] in PATHS" :key="link">
          <a :href="withBase(`/guide/${link}`)"><b>{{ title }}</b><span>{{ text }}</span></a>
        </li>
      </ul>
    </section>
  </main>
</template>
