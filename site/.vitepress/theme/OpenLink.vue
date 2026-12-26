<script setup lang="ts">
// A receita vem depois do # (src/engine/recipe.mjs no app): fica no navegador, nunca vai ao servidor desta página.
import { onMounted, onUnmounted, ref } from 'vue'

const DOWNLOAD = 'https://github.com/joshsegatt/FramesUI/releases/latest/download/FramesUI-Setup.exe'
const recipe = ref('')
const prompt = ref('')
const read = () => {
  const q = new URLSearchParams(location.hash.slice(1))
  prompt.value = q.get('p') ?? ''
  recipe.value = prompt.value && q.get('t') ? q.toString() : ''
}
onMounted(() => {
  read()
  addEventListener('hashchange', read)
})
onUnmounted(() => removeEventListener('hashchange', read))
</script>

<template>
  <section class="open-link vp-doc">
    <template v-if="recipe">
      <h1>Make this image yourself</h1>
      <p>Someone shared the settings of an image made in FramesUI.</p>
      <blockquote>{{ prompt }}</blockquote>
      <p><a class="go" :href="`framesui://open?${recipe}`">Open in FramesUI</a></p>
      <p>FramesUI shows the settings and asks before using them. Nothing is generated until you ask.</p>
      <p>Nothing happened? You need FramesUI installed, in a version that opens links. <a :href="DOWNLOAD">Download for Windows</a>, then open this page again.</p>
    </template>
    <template v-else>
      <h1>Open in FramesUI</h1>
      <p>This page opens the settings of an image shared from FramesUI, but this link has none. Ask for the whole link and try again.</p>
      <p><a href="./guide/prompts#share-the-settings-with-a-link">How links work</a></p>
    </template>
  </section>
</template>

<style scoped>
.open-link {
  max-width: 640px;
  margin: 0 auto;
  padding: 72px 24px;
}
h1 {
  margin-bottom: 16px;
}
.go {
  display: inline-block;
  padding: 10px 22px;
  border-radius: 999px;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  font-weight: 600;
  text-decoration: none;
}
.go:hover {
  color: var(--vp-button-brand-text);
  opacity: 0.88;
}
blockquote {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
