<script setup lang="ts">
// Vídeo curto gravado no app: toca sozinho quando aparece na tela, sem som; com movimento reduzido, espera o clique.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'

const props = defineProps<{ src: string; label: string; poster?: string }>()
const video = ref<HTMLVideoElement>()
let seen: IntersectionObserver | undefined
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  seen = new IntersectionObserver(([e]) => (e.isIntersecting ? video.value?.play().catch(() => {}) : video.value?.pause()), { threshold: 0.35 })
  seen.observe(video.value!)
})
onBeforeUnmount(() => seen?.disconnect())
</script>

<template>
  <figure class="clip">
    <video ref="video" :src="withBase(props.src)" :poster="props.poster && withBase(props.poster)" :aria-label="label" muted loop playsinline controls preload="metadata" />
    <figcaption>{{ label }}</figcaption>
  </figure>
</template>
