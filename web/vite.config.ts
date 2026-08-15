import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const proxy = { '/api': { target: 'http://127.0.0.1:8787', xfwd: true } }

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['refugeestatus.exe.xyz'],
    // xfwd: pass the real client IP through, so the API's per-IP
    // registration rate limit doesn't treat everyone as 127.0.0.1
    proxy,
  },
  // production: `npm run build && npm run preview` serves dist/ with the same proxy
  preview: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['refugeestatus.exe.xyz'],
    proxy,
  },
})
