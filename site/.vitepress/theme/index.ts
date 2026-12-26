import DefaultTheme from 'vitepress/theme-without-fonts'
import type { Theme } from 'vitepress'
import Clip from './Clip.vue'
import Home from './Home.vue'
import OpenLink from './OpenLink.vue'
import './style.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('Clip', Clip)
    app.component('Home', Home)
    app.component('OpenLink', OpenLink)
  },
} satisfies Theme
