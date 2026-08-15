import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['refugeestatus.exe.xyz'],
    // xfwd: pass the real client IP through, so the API's per-IP
    // registration rate limit doesn't treat everyone as 127.0.0.1
    proxy: { '/api': { target: 'http://127.0.0.1:8787', xfwd: true } },
  },
})
