import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    modulePreload: false,
  },
  optimizeDeps: {
    force: true, // Wymuszenie restartu i przeładowania paczek przez Vite
  },
  server: {
    proxy: {
      '/api/baza': {
        target: 'http://localhost:5003',
        changeOrigin: true
      },
      '/api/warranty': {
        target: 'http://localhost:5002',
        changeOrigin: true
      },
      '/api/rcp': {
        target: 'http://localhost:5001',
        changeOrigin: true
      },
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        timeout: 600000,
        proxyTimeout: 600000
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true
      }
    }
  }
})
