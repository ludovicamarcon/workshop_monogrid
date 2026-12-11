import { networkInterfaces } from 'node:os'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { cloudflare } from '@cloudflare/vite-plugin'

// Indirizzo del Mac sulla rete locale (per il QR). Il totem si apre su localhost, che il browser considera
// "sicuro" (serve per WebGPU, cioe' per lo splat); il dispositivo invece entra dall'indirizzo di rete.
const PORT = 5173
const lan = Object.values(networkInterfaces()).flat()
  .find(i => i && i.family === 'IPv4' && !i.internal)
const LAN_ORIGIN = lan ? `http://${lan.address}:${PORT}` : ''

export default defineConfig({
  plugins: [vue(), cloudflare()],
  define: { __LAN_ORIGIN__: JSON.stringify(LAN_ORIGIN) },
  server: { host: '0.0.0.0', port: PORT, strictPort: true },
})
