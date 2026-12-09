import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In dev the API runs separately (docker compose maps it to :8001); nginx does this in prod.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api': process.env.VITE_API_PROXY ?? 'http://localhost:8001' },
  },
})
