/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  // the dev server would pre-bundle the encoder away from its .wasm file
  optimizeDeps: {
    exclude: ['@jsquash/webp'],
  },
  build: {
    outDir: '../api/internal/web/dist',
    emptyOutDir: true,
  },
  server: {
    proxy: { '/api': 'http://localhost:8080', '/auth': 'http://localhost:8080' },
  },
  test: {
    environment: 'node',
    // radii.test.ts reads the stylesheets, which Vitest otherwise hands out empty.
    css: { include: /\.css/ },
  },
})
