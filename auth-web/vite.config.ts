import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  base: '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: { target: ['es2018'], sourcemap: true, outDir: 'dist' },
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/api': { target: 'http://localhost:5801', changeOrigin: true },
      '/uploads': { target: 'http://localhost:5801', changeOrigin: true },
    },
  },
})
