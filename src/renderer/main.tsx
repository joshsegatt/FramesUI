import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Crash } from './Crash'
import { setLang } from '../i18n.mjs'
import './styles.css'
import './image.css'
import './shell.css'
import './home.css'
import './agent.css'
import './agent-film.css'
import './templates.css'
import './models.css'
import './settings.css'
import './director.css'
import './carousel.css'
import './batch.css'
import './sound.css'
import './cloud.css'
import './guide.css'
import './confirm.css'
import './pages.css'
import './loading.css'
import './install.css'

setLang(window.api.lang.lang)
document.documentElement.lang = window.api.lang.lang

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
      <App />
    </Crash>
  </StrictMode>,
)
