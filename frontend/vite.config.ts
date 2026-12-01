import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'node:url'

const frontendDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@noble/hashes': '@noble/hashes',
      path: path.resolve(frontendDir, '../node_modules/path-browserify/index.js'),
      events: path.resolve(frontendDir, '../node_modules/events/events.js')
    },
    dedupe: ['react', 'react-dom']
  },
  server: {
    port: 3000,
    // The desktop launcher opens the frontend once its services are ready.
    // Letting Vite open it too creates a second tab and duplicate local players.
    open: false,
    host: true,
    proxy: {
      '/api/identity': {
        target: 'http://localhost:3003',
        changeOrigin: true
      },
      '/api/wallet/backup': {
        target: 'http://localhost:3003',
        changeOrigin: true
      },
      '/api/status': {
        target: 'http://localhost:3003',
        changeOrigin: true
      },
      '/api': {
        target: 'http://localhost:3003',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    minify: 'terser'
  }
})
