import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // ★ 纯前端部署（Vercel）：不需要本地 proxy
  // server: { ... }
})
