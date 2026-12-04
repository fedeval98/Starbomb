import './styles/grimorio.css'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { installOnDemandWowheadTooltips } from './lib/wowheadLoader'
import { installWebMcpTools } from './lib/webmcp'

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
installOnDemandWowheadTooltips()
installWebMcpTools(router)
